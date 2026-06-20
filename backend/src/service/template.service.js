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
  reconcileExtractedStructureWithLockedFields,
  isTemplateControlField,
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

  const payload = { ...result.data };
  const newPath = payload.path;
  if (newPath && newPath !== existing.path) {
    try {
      payload.structure = await extractTemplateStructure(newPath);

      if (payload.structure) {
        const reconciled = reconcileExtractedStructureWithLockedFields(
          payload.structure,
          existing.lockedFields,
        );
        payload.structure = reconciled.structure;
        payload.lockedFields = reconciled.lockedFields;
      }
    } catch (err) {
      console.error(
        "[template.service] Failed to extract structure on replace (non-fatal):",
        err.message,
      );
    }
  }

  const template = await prisma.template.update({
    where: { id },
    data: {
      ...payload,
      version: { increment: 1 },
    },
  });

  if (newPath && existing.path && existing.path !== newPath) {
    fs.unlink(existing.path, (err) => {
      if (err) {
        console.error("Error deleting old template file:", err);
        throw new AppError("Failed to delete old template file", 500);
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
        throw new AppError("Failed to delete template file", 500);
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

  applyTemplateControlFields(template.structure, mergedData);

  const processedData = processRichTextFields(mergedData);

  const absolutePath = path.resolve(template.path);
  const fileContent = fs.readFileSync(absolutePath);

  const handler = new TemplateHandler();
  const buffer = await handler.process(fileContent, processedData);

  return { buffer, template };
}

function applyTemplateControlFields(structure, data) {
  for (const loop of structure?.loops ?? []) {
    const controlFields = (loop.fields ?? [])
      .map((field) => field.name)
      .filter(isTemplateControlField);

    if (controlFields.length === 0 || !Array.isArray(data[loop.name])) {
      continue;
    }

    data[loop.name] = data[loop.name].map((row) => {
      if (!row || typeof row !== "object" || Array.isArray(row)) return row;

      const rowType = String(row.row_type ?? "normal");
      const isCareWeek = rowType === "care_week";

      return {
        ...row,
        show_normal_week: !isCareWeek,
        show_care_week: isCareWeek,
      };
    });
  }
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

async function configureStructure(id, { structure, lockedFields }) {
  const template = await prisma.template.findUnique({ where: { id } });
  if (!template) throw new AppError(`Template not found: ${id}`, 404);

  return prisma.template.update({
    where: { id },
    data: { structure, lockedFields },
  });
}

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
