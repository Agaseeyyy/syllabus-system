const { prisma } = require('../config/db');
const { Template } = require('@syllabus-system/shared');
const fs = require('fs');
const path = require('path');
const PizZip = require('pizzip');
const Docxtemplater = require('docxtemplater');
const { TemplateHandler } = require('easy-template-x');
const { processRichTextFields } = require('../utils/html-to-ooxml.util');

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
      console.log('[template.service] Extracted structure:', JSON.stringify(structure));
    } catch (err) {
      console.error('[template.service] Failed to extract structure (non-fatal):', err.message);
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

// ---------------------------------------------------------------------------
// Structure extraction
// ---------------------------------------------------------------------------

/**
 * Extracts {variables} and {#loops} from a DOCX file.
 * Returns: { variables: string[], loops: { name: string, fields: string[] }[] }
 */
async function extractTemplateStructure(filePath) {
  const absolutePath = path.resolve(filePath);
  const content = fs.readFileSync(absolutePath, 'binary');
  const zip = new PizZip(content);

  const doc = new Docxtemplater(zip, {
    paragraphLoop: true,
    linebreaks: true,
    // Collect tags only — do not render
    delimiters: { start: '{', end: '}' },
  });

  const fullText = doc.getFullText();
  // Re-read raw XML to extract tags reliably
  const xmlContent = zip.files['word/document.xml'].asText();

  // Extract loop names: {#loopName} ... {/loopName}
  const loopNames = new Set();
  const loopStartRegex = /\{#([\w]+)\}/g;
  let match;
  while ((match = loopStartRegex.exec(xmlContent)) !== null) {
    loopNames.add(match[1]);
  }

  // Extract fields inside loops: {loopName.field} or inner tags between {#loop} {/loop}
  const loops = [];
  for (const loopName of loopNames) {
    // Match content between loop delimiters (greedy across newlines)
    const innerRegex = new RegExp(
      `\\{#${loopName}\\}([\\s\\S]*?)\\{\/${loopName}\\}`,
      'g'
    );
    const fields = new Set();
    let innerMatch;
    while ((innerMatch = innerRegex.exec(xmlContent)) !== null) {
      const innerContent = innerMatch[1];
      // Find simple {fieldName} tags (not loop tags)
      const fieldRegex = /\{([\w]+)\}/g;
      let fieldMatch;
      while ((fieldMatch = fieldRegex.exec(innerContent)) !== null) {
        fields.add(fieldMatch[1]);
      }
    }
    loops.push({ name: loopName, fields: Array.from(fields) });
  }

  // Extract top-level variables (exclude loop tags)
  const allTagRegex = /\{([\w]+)\}/g;
  const allTags = new Set();
  let tagMatch;
  while ((tagMatch = allTagRegex.exec(xmlContent)) !== null) {
    allTags.add(tagMatch[1]);
  }

  const loopFieldNames = new Set(loops.flatMap((l) => l.fields));
  const variables = Array.from(allTags).filter(
    (tag) => !loopNames.has(tag) && !loopFieldNames.has(tag)
  );

  return { variables, loops };
}

/**
 * Validates that user-provided data matches the template structure.
 * Throws a descriptive Error on the first validation failure.
 */
function validateTemplateData(structure, data) {
  if (!structure) {
    // No structure extracted — issue a warning but allow through
    console.warn('[template.service] Template has no extracted structure; skipping validation.');
    return;
  }

  for (const variable of structure.variables ?? []) {
    if (data[variable] === undefined || data[variable] === null) {
      throw new Error(`Missing required variable: ${variable}`);
    }
  }

  for (const loop of structure.loops ?? []) {
    if (!Array.isArray(data[loop.name])) {
      throw new Error(
        `Field '${loop.name}' should be an array for loop processing`
      );
    }
  }
}

/**
 * Generates a DOCX buffer from a template + data.
 * Returns { buffer: Buffer, template: TemplateRecord }
 */
async function generateTemplateDocument(id, data) {
  const template = await prisma.template.findUnique({ where: { id } });
  if (!template) {
    throw new Error(`Template not found: ${id}`);
  }
  if (!template.path) {
    throw new Error('Template has no associated file path');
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
  extractTemplateStructure,
  validateTemplateData,
  generateTemplateDocument,
};
