const { prisma } = require("../config/db");
const { Template } = require("@syllabus-system/shared");
const fs = require("fs");
const path = require("path");
const { TemplateHandler } = require("easy-template-x");
const { processRichTextFields } = require("../utils/html-to-ooxml.util");
const { AppError } = require("../utils/app-error.utils");
const {
  validateTemplateData,
  extractTemplateStructure,
} = require("../utils/template.utils");

async function listTemplates() {
  const templates = await prisma.template.findMany({
    select: {
      id: true,
      name: true,
      description: true,
      version: true,
      createdAt: true,
      updatedAt: true,
      status: true,
    },
  });

  return templates;
}

async function findTemplateById(id) {
  const template = await prisma.template.findUnique({ where: { id } });
  if (!template) {
    throw new AppError(`Template not found: ${id}`, 404);
  }
  return template;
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
        "[template.service] Extracted structure:",
        JSON.stringify(structure),
      );
    } catch (err) {
      console.error(
        "[template.service] Failed to extract structure (non-fatal):",
        err.message,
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
    throw new AppError("Existing template not found", 404);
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
        console.error("Error deleting old template file:", err);
      }
    });
  }

  return template;
}

async function deleteTemplate(id) {
  const isExisiting = await prisma.template.findFirst({ where: { id } });
  if (!isExisiting) {
    throw new AppError("Template not found", 404);
  }

  const template = await prisma.template.delete({
    where: { id },
  });

  template.path &&
    fs.unlink(template.path, (err) => {
      if (err) {
        console.error("Error deleting template file:", err);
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
    throw new AppError("Template has no associated file path", 400);
  }

  validateTemplateData(template.structure, data);

  // Locked fields from DB always win — merged on top of user-provided data
  // Locked fields from DB always win — merged on top of user-provided data
  const mergedData = { ...data };
  const lockedFields = template.lockedFields ?? {};

  for (const [key, lockedValue] of Object.entries(lockedFields)) {
    if (Array.isArray(lockedValue) && Array.isArray(mergedData[key])) {
      const maxLength = Math.max(mergedData[key].length, lockedValue.length);
      const newArr = [];
      for (let i = 0; i < maxLength; i++) {
        const dItem = mergedData[key][i] || {};
        const lItem = lockedValue[i] || {};
        if (
          typeof dItem === "object" &&
          typeof lItem === "object" &&
          dItem !== null &&
          lItem !== null
        ) {
          newArr.push({ ...dItem, ...lItem });
        } else {
          newArr.push(lItem !== undefined ? lItem : dItem);
        }
      }
      mergedData[key] = newArr;
    } else {
      mergedData[key] = lockedValue;
    }
  }

  console.log("merged: ", mergedData);

  const processedData = processRichTextFields(mergedData);

  const absolutePath = path.resolve(template.path);
  const fileContent = fs.readFileSync(absolutePath);

  const handler = new TemplateHandler();
  const buffer = await handler.process(fileContent, processedData);

  return { buffer, template };
}

async function findLockedFields(id) {
  const template = await prisma.template.findUnique({
    where: { id },
    select: { lockedFields: true },
  });
  if (!template) throw new AppError(`Template not found: ${id}`, 404);

  return template;
}

async function findStructureAndLockedFields(id) {
  const template = await prisma.template.findUnique({
    where: { id },
    select: { structure: true, lockedFields: true },
  });
  if (!template) throw new AppError(`Template not found: ${id}`, 404);

  return template;
}

// Sets the locked/unlocked config for each field and saves initial locked values.
// Called once after upload when admin decides which fields are system-managed.
async function configureStructure(id, { structure, lockedFields }) {
  const template = await prisma.template.findUnique({ where: { id } });
  if (!template) throw new AppError(`Template not found: ${id}`, 404);

  return prisma.template.update({
    where: { id },
    data: { structure, lockedFields },
  });
}

// Updates only the stored values for locked fields — no structure change.
// Admin uses this to edit locked content (e.g. update institution name) anytime.
async function updateLockedFields(id, lockedFields) {
  const template = await prisma.template.findUnique({ where: { id } });
  if (!template) throw new AppError(`Template not found: ${id}`, 404);

  return prisma.template.update({
    where: { id },
    data: { lockedFields },
  });
}

module.exports = {
  listTemplates,
  findTemplateById,
  createTemplate,
  updateTemplate,
  deleteTemplate,
  generateTemplateDocument,
  findLockedFields,
  findStructureAndLockedFields,
  configureStructure,
  updateLockedFields,
};
