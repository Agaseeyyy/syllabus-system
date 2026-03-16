const repositoryService = require("../service/repository.service");

async function list(req, res, next) {
  const repository = await repositoryService.listRepository();
  res.json(repository);
}

module.exports = {
  list,
};
