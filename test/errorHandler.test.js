const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const logger = require('../src/config/logger.config');

const app = require('../src/index');

let server;
let base;
let problemId;

async function call(method, path, { body, headers = {} } = {}) {
    const res = await fetch(base + path, { method, body, headers });
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch { json = undefined; }
    return { status: res.status, contentType: res.headers.get('content-type'), text, json };
}

const jsonHeaders = { 'content-type': 'application/json' };

before(async () => {
    await mongoose.connect(process.env.MONGODB_URI);
    await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
    base = `http://127.0.0.1:${server.address().port}`;
    const created = await call('POST', '/api/v1/problems', {
        headers: jsonHeaders,
        body: JSON.stringify({ title: 'Two sum', description: 'Find two numbers' }),
    });
    assert.equal(created.status, 201);
    problemId = created.json.data._id;
});

after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
    // The MongoDB log transport keeps its own connection open.
    logger.close();
});

test('malformed JSON returns 400 without echoing the body', async () => {
    const res = await call('POST', '/api/v1/problems', { headers: jsonHeaders, body: '{"title": "BODYMARK", ' });
    assert.equal(res.status, 400);
    assert.match(res.contentType, /application\/json/);
    assert.equal(res.json.success, false);
    assert.equal(res.json.message, 'Request body is not valid JSON');
    assert.doesNotMatch(res.text, /BODYMARK|entity\.parse\.failed/);
});

test('a JSON body of null returns 400', async () => {
    const res = await call('POST', '/api/v1/problems', { headers: jsonHeaders, body: 'null' });
    assert.equal(res.status, 400);
});

test('a body over the parser limit returns 413', async () => {
    const res = await call('POST', '/api/v1/problems', {
        headers: jsonHeaders,
        body: JSON.stringify({ title: 'x'.repeat(200000), description: 'd' }),
    });
    assert.equal(res.status, 413);
    assert.equal(res.json.message, 'Request body is too large');
});

test('an unsupported charset returns 415', async () => {
    const res = await call('POST', '/api/v1/problems', {
        headers: { 'content-type': 'application/json; charset=iso-8859-99' },
        body: '{}',
    });
    assert.equal(res.status, 415);
});

test('a malformed URL escape returns 400', async () => {
    const res = await call('GET', '/api/v1/problems/%E0%A4%A');
    assert.equal(res.status, 400);
    assert.equal(res.json.success, false);
});

for (const method of ['GET', 'PUT', 'DELETE']) {
    test(`${method} with an invalid problem id returns 400`, async () => {
        const res = await call(method, '/api/v1/problems/not-an-id', {
            headers: jsonHeaders,
            body: method === 'PUT' ? JSON.stringify({ title: 'x' }) : undefined,
        });
        assert.equal(res.status, 400);
        assert.equal(res.json.message, 'Invalid problem id');
        assert.doesNotMatch(res.text, /CastError|Cast to ObjectId/);
    });
}

test('a missing problem with a valid id still returns 404', async () => {
    const res = await call('GET', '/api/v1/problems/aaaaaaaaaaaaaaaaaaaaaaaa');
    assert.equal(res.status, 404);
    assert.equal(res.json.success, false);
});

test('a create without a title returns 400 with the validation message', async () => {
    const res = await call('POST', '/api/v1/problems', {
        headers: jsonHeaders,
        body: JSON.stringify({ description: 'no title' }),
    });
    assert.equal(res.status, 400);
    assert.equal(res.json.message, 'Validation failed');
    assert.equal(res.json.error.title, 'Title cannot be empty');
});

test('an invalid difficulty on create or update returns 400', async () => {
    const create = await call('POST', '/api/v1/problems', {
        headers: jsonHeaders,
        body: JSON.stringify({ title: 'ok', description: 'd', difficulty: 'insane' }),
    });
    assert.equal(create.status, 400);
    assert.match(create.json.error.difficulty, /not a valid enum value/);

    const update = await call('PUT', `/api/v1/problems/${problemId}`, {
        headers: jsonHeaders,
        body: JSON.stringify({ title: 'ok', description: 'd', difficulty: 'insane' }),
    });
    assert.equal(update.status, 400);
});

test('a create without a usable description or body returns 400', async () => {
    const cases = [
        { headers: jsonHeaders, body: JSON.stringify({ title: 'no description' }) },
        { headers: jsonHeaders, body: JSON.stringify({ title: 'number', description: 5 }) },
        { headers: jsonHeaders, body: JSON.stringify([1, 2]) },
        { headers: { 'content-type': 'text/plain' }, body: 'hello' },
        {},
    ];
    for (const c of cases) {
        const res = await call('POST', '/api/v1/problems', c);
        assert.equal(res.status, 400, JSON.stringify(c));
        assert.match(res.json.message, /^Invalid structure for (description|request body) provided$/);
    }
});

test('an update without a body or with a non-string description returns 400', async () => {
    const noBody = await call('PUT', `/api/v1/problems/${problemId}`);
    assert.equal(noBody.status, 400);
    const badDescription = await call('PUT', `/api/v1/problems/${problemId}`, {
        headers: jsonHeaders,
        body: JSON.stringify({ description: 5 }),
    });
    assert.equal(badDescription.status, 400);
});

test('valid reads and updates still succeed', async () => {
    const get = await call('GET', `/api/v1/problems/${problemId}`);
    assert.equal(get.status, 200);
    assert.equal(get.json.data.title, 'Two sum');

    const update = await call('PUT', `/api/v1/problems/${problemId}`, {
        headers: jsonHeaders,
        body: JSON.stringify({ title: 'Two sum updated', description: 'Updated' }),
    });
    assert.equal(update.status, 200);
    assert.equal(update.json.data.title, 'Two sum updated');

    const list = await call('GET', '/api/v1/problems');
    assert.equal(list.status, 200);
});
