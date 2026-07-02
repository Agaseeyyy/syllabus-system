/**
 * test.controller.js
 *
 * Isolated test endpoints for verifying template export functionality.
 * These routes are for development/testing only and can be removed once
 * the export logic is integrated into the syllabus workflow.
 *
 * Mounted at: /api/v1/test
 */

const { Router } = require('express');
const templateService = require('../templates/template.service');
const { CONTENT_TYPE_HEADER, DOCX_MIME_TYPE } = require('../../constants/http');

const router = Router();

/**
 * GET /api/v1/test/templates/:id/structure
 *
 * Returns the parsed structure of a template so you know which fields
 * to send when constructing testData for the export endpoint.
 *
 * Response example:
 * {
 *   "id": "clxxx...",
 *   "name": "Syllabus Template v1",
 *   "structure": {
 *     "variables": ["courseName", "instructor"],
 *     "loops": [{ "name": "topics", "fields": ["title", "hours"] }]
 *   }
 * }
 */
router.get('/templates/:id/structure', async (req, res, next) => {
  try {
    const { id } = req.params;

    const template = await templateService
      .listTemplates()
      .then((list) => list.find((t) => t.id === id));

    if (!template) {
      return res.status(404).json({ error: `Template not found: ${id}` });
    }

    res.json({
      id: template.id,
      name: template.name,
      description: template.description,
      version: template.version,
      structure: template.structure ?? null,
      hint: template.structure
        ? 'Use the structure above to construct testData for POST /api/v1/test/templates/:id/export'
        : 'No structure extracted yet. Re-upload the template to trigger auto-extraction.',
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/v1/test/templates/:id/export
 *
 * Generates a DOCX document from the template using the provided test data
 * and returns it as a downloadable file.
 *
 * Body:
 * {
 *   "testData": {
 *     "courseName": "CS101",
 *     "instructor": "Dr. Smith",
 *     "topics": [
 *       { "title": "Intro to CS", "hours": "2" },
 *       { "title": "Data Structures", "hours": "3" }
 *     ]
 *   }
 * }
 *
 * Returns: application/vnd.openxmlformats-officedocument.wordprocessingml.document
 */
router.post('/templates/:id/export', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { testData } = req.body;

    if (!testData || typeof testData !== 'object') {
      return res.status(400).json({
        error: 'Request body must include a "testData" object.',
        hint: 'Call GET /api/v1/test/templates/:id/structure first to see which fields are required.',
      });
    }

    console.log(testData);

    const { buffer, template } = await templateService.generateTemplateDocument(
      id,
      testData
    );

    const filename = `test-export-${template.name.replace(/\s+/g, '_')}-${Date.now()}.docx`;

    res.setHeader(
      CONTENT_TYPE_HEADER,
      DOCX_MIME_TYPE
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.end(Buffer.from(buffer));
  } catch (err) {
    // Distinguish validation errors (400) from server errors (500)
    const isValidationError =
      err.message.startsWith('Missing required variable:') ||
      err.message.includes('should be an array for loop processing') ||
      err.message.startsWith('Template not found') ||
      err.message === 'Template has no associated file path';

    const statusCode = isValidationError ? 400 : 500;

    console.error(
      `[test.controller] Export failed (${statusCode}):`,
      err.message
    );

    res.status(statusCode).json({
      error: err.message,
      hint: isValidationError
        ? 'Check GET /api/v1/test/templates/:id/structure to see the required fields.'
        : 'Unexpected server error. Check server logs for details.',
    });
  }
});

module.exports = router;
