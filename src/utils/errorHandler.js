const { StatusCodes } = require("http-status-codes");
const BaseError = require("../errors/base.error");
const logger = require("../config/logger.config");

// Errors raised by body-parser and Express before a route runs. They carry the
// right status already, but they are not BaseError instances.
const REQUEST_ERRORS = {
    "entity.parse.failed": [StatusCodes.BAD_REQUEST, "Request body is not valid JSON"],
    "entity.too.large": [StatusCodes.REQUEST_TOO_LONG, "Request body is too large"],
    "charset.unsupported": [StatusCodes.UNSUPPORTED_MEDIA_TYPE, "Unsupported charset"],
    "encoding.unsupported": [StatusCodes.UNSUPPORTED_MEDIA_TYPE, "Unsupported content encoding"],
};

function clientError(err) {
    if (!err || typeof err !== "object") return null;

    if (typeof err.type === "string" && REQUEST_ERRORS[err.type]) {
        const [statusCode, message] = REQUEST_ERRORS[err.type];
        return { statusCode, message, details: {} };
    }
    // A malformed compressed body (bad gzip or deflate data) has no type.
    if (err.expose === true && err.status === StatusCodes.BAD_REQUEST && !err.type) {
        return { statusCode: StatusCodes.BAD_REQUEST, message: "Request body could not be decoded", details: {} };
    }
    if (err instanceof URIError && err.status === StatusCodes.BAD_REQUEST) {
        return { statusCode: StatusCodes.BAD_REQUEST, message: "Malformed URL", details: {} };
    }
    if (err.name === "CastError") {
        if (err.path === "_id") {
            return {
                statusCode: StatusCodes.BAD_REQUEST,
                message: "Invalid problem id",
                details: { id: err.value }
            };
        }
        return {
            statusCode: StatusCodes.BAD_REQUEST,
            message: `Invalid value for ${err.path}`,
            details: { path: err.path }
        };
    }
    if (err.name === "ValidationError" && err.errors) {
        const details = {};
        for (const [path, error] of Object.entries(err.errors)) {
            details[path] = error.message;
        }
        return { statusCode: StatusCodes.BAD_REQUEST, message: "Validation failed", details };
    }
    return null;
}

function errorHandler(err , req ,res ,next){
    if(err instanceof BaseError){
        logger.error(err.message);
        return res.status(err.statusCode).json({
            success: false,
            message: err.message,
            error: err.details,
            data: {}
        });
    }

    const known = clientError(err);
    if (known) {
        logger.error(known.message);
        return res.status(known.statusCode).json({
            success: false,
            message: known.message,
            error: known.details,
            data: {}
        });
    }

    logger.error(`Something went wrong!!!! ${err && err.stack ? err.stack : err}`);
    return res.status(StatusCodes.INTERNAL_SERVER_ERROR).json({
            success: false,
            message: "Something Went Wrong!!!",
            error: {},
            data: {}
        });
}

module.exports = errorHandler;
