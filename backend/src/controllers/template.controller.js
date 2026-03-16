const templateService = require('../service/template.service')

async function list(req, res, next) {
	const templates = await templateService.listTemplates()
	res.json(templates)
}

module.exports = {
	list,
}
