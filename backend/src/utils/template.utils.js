const fs = require('fs');
const PizZip = require('pizzip');
const Docxtemplater = require('docxtemplater');
const { AppError } = require('./app-error.utils');

/**
 * Initializes syllabus content with empty values based on the template structure.
 *  Returns an object with keys for each variable and loop field, all set to empty strings or empty arrays.
 */
function initializeSyllabusContent(structure) {
  const buildContent = {};
  const variables = structure.variables || [];
  const loops = structure.loops || [];

  // Only initialize fields the instructor is supposed to fill in
  variables
    .filter((v) => !v.locked)
    .forEach((v) => {
      buildContent[v.name] = '';
    });

   loops.forEach((loop) => {
      const editableFields = (loop.fields || []).filter((f) => !f.locked);

      if (editableFields.length === 0) {
        buildContent[loop.name] = [];
        return;
      }

      const emptyItem = {};
      editableFields.forEach((field) => {
        emptyItem[field.name] = '';
      });

      buildContent[loop.name] = [emptyItem];
    });



  return buildContent;
}

/**
 * Extracts {variables} and {#loops} from a DOCX file.
 * Returns: { variables: string[], loops: { name: string, fields: string[] }[] }
 */
async function extractTemplateStructure(filePath) {
  const content = fs.readFileSync(filePath, 'binary');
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
  const variableNames = Array.from(allTags).filter(
    (tag) => !loopNames.has(tag) && !loopFieldNames.has(tag)
  );

  // Return enriched structure — all fields start as unlocked (admin configures later)
  return {
    variables: variableNames.map((name) => ({ name, locked: false })),
    loops: loops.map((loop) => ({
      name: loop.name,
      fields: loop.fields.map((name) => ({ name, locked: false })),
    })),
  };
}

/**
 * Validates that user-provided data matches the template structure.
 * Throws a descriptive Error on the first validation failure.
 */
function validateTemplateData(structure, data) {
  if (!structure) {
    console.warn('[template.utils] No structure on template — skipping validation.');
    return;
  }

  // Only validate fields the instructor is responsible for (unlocked ones)
  const editableVars = (structure.variables ?? []).filter((v) => !v.locked);
  for (const variable of editableVars) {
    if (data[variable.name] === undefined || data[variable.name] === null) {
      throw new AppError(`Missing required variable: ${variable.name}`, 400);
    }
  }

  for (const loop of structure.loops ?? []) {
      const editableFields = (loop.fields ?? []).filter((field) => !field.locked);

      // If every field in the loop is locked, the loop can come entirely from lockedFields.
      if (editableFields.length === 0) {
        continue;
      }

      if (!Array.isArray(data[loop.name])) {
        throw new AppError(
          `Field '${loop.name}' should be an array for loop processing`,
          400
        );
      }

      data[loop.name].forEach((item, index) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
          throw new AppError(
            `Loop '${loop.name}' item at index ${index} must be an object`,
            400
          );
        }

        for (const field of editableFields) {
          if (item[field.name] === undefined || item[field.name] === null) {
            throw new AppError(
              `Missing required field '${field.name}' in loop '${loop.name}' at index ${index}`,
              400
            );
          }
        }
      });
    }
  }


module.exports = {
  initializeSyllabusContent,
  extractTemplateStructure,
  validateTemplateData,
};
