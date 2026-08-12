const fs = require("fs");
const PizZip = require("pizzip");
const { extractText } = require("../docx/semantic-extractor");

async function extractTemplateStructure(filePath) {
  const content = fs.readFileSync(filePath, "binary");
  const zip = new PizZip(content);
  const xmlContent = zip.files["word/document.xml"].asText();
  const fullText = extractText(xmlContent);

  const loopSpans = extractLoopSpans(fullText);
  const topLevelLoops = loopSpans.filter((loop) => !loop.parentName);

  const loops = [];
  for (const loop of topLevelLoops) {
    const fields = new Set();

    for (const nested of loopSpans) {
      if (nested.parentName === loop.name) {
        fields.add(nested.name);
      }
    }

    const innerContent = fullText.slice(loop.startTagEnd, loop.endTagStart);
    const fieldRegex = /\{([\w]+)\}/g;
    let fieldMatch;
    while ((fieldMatch = fieldRegex.exec(innerContent)) !== null) {
      fields.add(fieldMatch[1]);
    }

    loops.push({ name: loop.name, fields: Array.from(fields) });
  }

  const allTagRegex = /\{([\w]+)\}/g;
  const allTags = new Set();
  let tagMatch;
  while ((tagMatch = allTagRegex.exec(fullText)) !== null) {
    allTags.add(tagMatch[1]);
  }

  const loopNames = new Set(loopSpans.map((loop) => loop.name));
  const loopFieldNames = new Set(loops.flatMap((l) => l.fields));
  const variableNames = Array.from(allTags).filter(
    (tag) => !loopNames.has(tag) && !loopFieldNames.has(tag),
  );

  return {
    variables: variableNames.map((name) => ({ name, locked: false })),
    loops: loops.map((loop) => ({
      name: loop.name,
      fields: loop.fields.map((name) => ({ name, locked: false })),
    })),
  };
}

function extractLoopSpans(text) {
  // The loop name may carry easy-template-x tag options, e.g.
  // {#loopName[loopOver:"row"]}. Match up to an optional [..] option block
  // and the closing brace so tagged loops are detected regardless of options.
  const tagRegex = /\{([#/])([\w]+)(?:\[[^\]]*\])?\}/g;
  const stack = [];
  const spans = [];
  let match;

  while ((match = tagRegex.exec(text)) !== null) {
    const [, marker, name] = match;

    if (marker === "#") {
      stack.push({
        name,
        parentName: stack.at(-1)?.name,
        startTagStart: match.index,
        startTagEnd: tagRegex.lastIndex,
      });
      continue;
    }

    const openIndex = stack.findLastIndex((item) => item.name === name);
    if (openIndex === -1) continue;

    const [open] = stack.splice(openIndex, 1);
    spans.push({
      ...open,
      endTagStart: match.index,
      endTagEnd: tagRegex.lastIndex,
    });
  }

  return spans.sort((a, b) => a.startTagStart - b.startTagStart);
}

module.exports = {
  extractTemplateStructure,
};
