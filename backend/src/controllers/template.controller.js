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
				path: req.file?.path,
			});
		} else {
			template = await templateService.createTemplate({
				...req.body,
				path: req.file?.path,
			});
		}

		res.json({
			message: 'Template uploaded successfully',
			resource: template,
		});
	} catch (err) {
		setTimeout(() => {
			if (!req.file || !req.file.path) return;

			fs.unlink(req.file.path, (unlinkErr) => {
				if (unlinkErr) {
					console.error('Error deleting file:', unlinkErr);
				}
			});
		}, 200);

		next(err);
	}
}

async function destroy(req, res, next) {
	try {
		const template = await templateService.deleteTemplate(req.params.id);
		res.json({
			message: 'Template deleted successfully',
			resource: template,
		});
	} catch (err) {
		next(err);
	}
}

// PATCH /:id/structure
// Admin sets which fields are locked and provides initial values for locked ones.
async function configureStructure(req, res, next) {
	try {
		const { structure, lockedFields } = req.body;
		const template = await templateService.configureStructure(req.params.id, {
			structure,
			lockedFields: lockedFields ?? {},
		});
		res.json({ message: 'Structure configured', resource: template });
	} catch (err) {
		next(err);
	}
}

// PATCH /:id/locked-fields
// Admin updates the stored values for locked fields without touching the structure config.
async function updateLockedFields(req, res, next) {
	try {
		const template = await templateService.updateLockedFields(
			req.params.id,
			req.body
		);
		res.json({ message: 'Locked fields updated', resource: template });
	} catch (err) {
		next(err);
	}
}

module.exports = {
	list,
	store,
	destroy,
	configureStructure,
	updateLockedFields,
};
