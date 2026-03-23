const { Router } = require('express');
const repositoryController = require('../controllers/repository.controller');

const router = Router();

router.get('/', repositoryController.list);

module.exports = router;
