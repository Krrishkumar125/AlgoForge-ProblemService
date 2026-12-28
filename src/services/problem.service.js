const { ProblemRepository } = require('../repository');
const { sanitizeMarkdown } = require('../utils');
const BadRequest = require('../errors/badRequest.error');

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

class ProblemService {
  constructor(problemRepository) {
    this.problemRepository = problemRepository;
  }

  async createProblem(problemData) {
    if (!isPlainObject(problemData)) {
      throw new BadRequest("request body", {});
    }
    // marked throws on a missing or non-string description, which became a 500.
    if (typeof problemData.description !== 'string') {
      throw new BadRequest("description", {});
    }
    problemData.description = sanitizeMarkdown(problemData.description);

    const problem = await this.problemRepository.createProblem(problemData);

    return problem;
  }

  async getAllProblems() {
    const problems = await this.problemRepository.getAllProblems();
    return problems;
  }

  async getProblem(problemId) {
    const problem = await this.problemRepository.getProblem(problemId);
    return problem;
  }

  async deleteProblem(problemId) {
    const deletedProblem = await this.problemRepository.deleteProblem(
      problemId
    );
    return deletedProblem;
  }

  async updateProblem(problemId, problemData) {
    if (!isPlainObject(problemData)) {
      throw new BadRequest("request body", {});
    }
    if (problemData.description !== undefined && typeof problemData.description !== 'string') {
      throw new BadRequest("description", {});
    }
    if (problemData.description) {
      problemData.description = sanitizeMarkdown(problemData.description);
    }
    const updatedProblem = await this.problemRepository.updateProblem(
      problemId,
      problemData
    );
    return updatedProblem;
  }
}

module.exports = ProblemService;