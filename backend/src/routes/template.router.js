const { Router } = require('express');
const upload = require('../middlewares/file-uploads.middleware');
const templateController = require('../controllers/template.controller');
const uploadSingleTemplate = require('../middlewares/file-uploads.middleware');

const router = Router();

router
	.route('/')
	.get(templateController.list)
	.post(uploadSingleTemplate, templateController.store);

router
	.route('/:id')
	.put(uploadSingleTemplate, templateController.store)
	.delete(templateController.destroy);

module.exports = router;
