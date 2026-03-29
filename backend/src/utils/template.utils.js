const fs = require('fs');
const PizZip = require('pizzip');
const Docxtemplater = require('docxtemplater');
const { AppError } = require('./app-error.utils');

/**
 * Initializes syllabus content with empty values based on the template structure.
 *  Returns an object with keys for each variable and loop field, all set to empty strings or empty arrays.
 */
function initializeSyllabusContent(template) {
  // build syllabus content json ready to be export based on easy-template-x can understand
  let buildContent = {};

  const variables = template.variables || [];
  const loops = template.loops || [];

  variables.forEach((variable) => {
    buildContent[variable] = '';
  });

  loops.forEach((loop) => {
    const emptyItem = {};
    const fields = loop.fields || [];
    fields.forEach((field) => {
      emptyItem[field] = '';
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
    console.warn(
      '[template.service] Template has no extracted structure; skipping validation.'
    );
    return;
  }

  for (const variable of structure.variables ?? []) {
    if (data[variable] === undefined || data[variable] === null) {
      throw new AppError(`Missing required variable: ${variable}`, 400);
    }
  }

  for (const loop of structure.loops ?? []) {
    if (!Array.isArray(data[loop.name])) {
      throw new AppError(
        `Field '${loop.name}' should be an array for loop processing`,
        400
      );
    }
  }
}

module.exports = {
  initializeSyllabusContent,
  extractTemplateStructure,
  validateTemplateData,
};
