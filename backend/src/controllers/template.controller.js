const templateService = require('../service/template.service');
const fs = require('fs');

async function list(req, res, next) {
	const templates = await templateService.listTemplates();
	res.json(templates);
}

async function store(req, res, next) {
	let template;

	try {
		if (req.params.id || req.method === 'PUT') {
			template = await templateService.updateTemplate(req.params.id, {
				...req.body,
				path: req.file.path,
			});
		} else {
			template = await templateService.createTemplate({
				...req.body,
				path: req.file.path,
			});
		}

		res.status(201).json({
			message: 'Template uploaded successfully',
			resource: template,
		});
	} catch (err) {
		setTimeout(() => {
			fs.unlink(req.file.path, (unlinkErr) => {
				if (unlinkErr) {
					console.error('Error deleting file:', unlinkErr);
				}
			});
		}, 200);

		next(err);
	}
}

module.exports = {
	list,
	store,
};
