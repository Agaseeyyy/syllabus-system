const { prisma } = require('../config/db');
const { Template } = require('@syllabus-system/shared');
const fs = require('fs');

async function listTemplates() {
  const templates = await prisma.template.findMany();

  return templates;
}

async function createTemplate(data) {
  const result = Template.safeParse(data);
  if (!result.success) {
    throw result.error;
  }

  const template = await prisma.template.create({
    data: {
      ...result.data,
      version: 1,
    },
  });

  return template;
}

async function updateTemplate(id, data) {
  const existing = await prisma.template.findUnique({ where: { id } });
  if (!existing) {
    throw new Error('Existing template not found');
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
    throw new Error('Template not found');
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

function extractTemplateContents(template) {
  fs.readFileSync(template.path);

  return;
}

module.exports = {
  listTemplates,
  createTemplate,
  updateTemplate,
  deleteTemplate,
};
