const { prisma } = require('../config/db');
const { Template } = require('@syllabus-system/shared');
const fs = require('fs');
const path = require('path');
const { TemplateHandler } = require('easy-template-x');
const { processRichTextFields } = require('../utils/html-to-ooxml.util');
const { AppError } = require('../utils/app-error.utils');
const {
  validateTemplateData,
  extractTemplateStructure,
} = require('../utils/template.utils');

async function listTemplates() {
  const templates = await prisma.template.findMany();

  return templates;
}

async function createTemplate(data) {
  const result = Template.safeParse(data);
  if (!result.success) {
    throw result.error;
  }

  // Auto-extract structure from uploaded DOCX
  let structure = null;
  if (data.path) {
    try {
      structure = await extractTemplateStructure(data.path);
      console.log(
        '[template.service] Extracted structure:',
        JSON.stringify(structure)
      );
    } catch (err) {
      console.error(
        '[template.service] Failed to extract structure (non-fatal):',
        err.message
      );
    }
  }

  const template = await prisma.template.create({
    data: {
      ...result.data,
      structure,
      version: 1,
    },
  });

  return template;
}

async function updateTemplate(id, data) {
  const existing = await prisma.template.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError('Existing template not found', 404);
  }

  const result = Template.partial().safeParse(data);
  if (!result.success) {
    throw result.error;
  }

  const template = await prisma.template.update({
    where: { id },
    data: {
      ...result.data,
      version: { increment: 1 },
    },
  });

  if (existing.path !== data.path) {
    fs.unlink(existing.path, (err) => {
      if (err) {
        console.error('Error deleting old template file:', err);
      }
    });
  }

  return template;
}

async function deleteTemplate(id) {
  const isExisiting = await prisma.template.findFirst({ where: { id } });
  if (!isExisiting) {
    throw new AppError('Template not found', 404);
  }

  const template = await prisma.template.delete({
    where: { id },
  });

  template.path &&
    fs.unlink(template.path, (err) => {
      if (err) {
        console.error('Error deleting template file:', err);
      }
    });

  return template;
}

async function generateTemplateDocument(id, data) {
  const template = await prisma.template.findUnique({ where: { id } });
  if (!template) {
    throw new AppError(`Template not found: ${id}`, 404);
  }
  if (!template.path) {
    throw new AppError('Template has no associated file path', 400);
  }

  validateTemplateData(template.structure, data);

  const processedData = processRichTextFields(data);

  const absolutePath = path.resolve(template.path);
  const fileContent = fs.readFileSync(absolutePath);

  const handler = new TemplateHandler();
  const buffer = await handler.process(fileContent, processedData);

  return { buffer, template };
}

module.exports = {
  listTemplates,
  createTemplate,
  updateTemplate,
  deleteTemplate,
  generateTemplateDocument,
};
