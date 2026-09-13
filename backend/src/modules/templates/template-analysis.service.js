"use strict";

// Template analysis pipeline: extract the semantic structure of an uploaded
// DOCX, classify it with the LLM, and preserve user state (AI toggles, lock
// flags, saved lockedFields values) across re-analysis. Compile-side writes
// live in template-compile.service.js.

const { prisma } = require("../../shared/lib/db");
const { AppError } = require("../../shared/utils/AppError");
const { analyzeTemplateStructure } = require("./analysis/structure-classifier");
const { spotClassifyBlock } = require("./analysis/spot-classify");
const { extractSemanticStructure } = require("./docx/semantic-extractor");
const { getTemplateSourcePath } = require("./utils/template-paths");
const { compareStructures } = require("./utils/structure-diff");

async function analyzeTemplate(filePath) {
  if (!filePath) {
    throw new AppError("No file provided for analysis.", 400);
  }

  const semanticStructure = await extractSemanticStructure(filePath, {
    includeFullText: true,
  });
  const classification = await analyzeTemplateStructure(semanticStructure);

  return {
    semanticStructure,
    classification,
  };
}

async function findTemplateById(id) {
  const template = await prisma.template.findUnique({ where: { id } });
  if (!template) {
    throw new AppError(`Template not found: ${id}.`, 404);
  }
  return template;
}

async function analyzeTemplateById(id) {
  const template = await findTemplateById(id);
  const sourcePath = getTemplateSourcePath(template);
  if (!sourcePath) {
    throw new AppError("Template has no associated file path.", 400);
  }

  const result = await analyzeTemplate(sourcePath);

  // Re-analyze replaces the whole classification, which would wipe the user's
  // AI-generation toggles/prompt hints. Carry aiConfig over from the existing
  // structure by stable position keys (blockId+cell / table+row), with name as
  // a secondary match for stable names.
  if (template.structure) {
    carryOverAiConfig(result.classification, template.structure);
    // Carry locked flags + saved lockedFields values for matched anchors so
    // re-analysis doesn't wipe manually locked content.
    try {
      const diff = compareStructures(template.structure, {
        variables: result.classification.variables ?? [],
        loops: result.classification.loops ?? [],
      });
      console.log("[structure-diff]", JSON.stringify(diff));
      result.diff = diff;
      carryOverLocksAndSavedValues(
        result.classification,
        template.structure,
        template.lockedFields,
      );
    } catch (e) {
      // Non-fatal: keep analysis even if diff fails
      console.warn("[analyzeTemplateById] lock retention diff failed:", e?.message);
    }
    // Example rows/content describe the same DOCX, so the previous analysis's
    // copy is valid for a fresh structure whose own hydration came up empty.
    carryOverExampleContent(result.classification, template.structure);
  }
  return result;
}

// Re-analysis hydrates examples from the fresh classification; a run whose
// table/cell assignments mismatch leaves them empty. Carry the previous
// structure's examples for matched entries instead of losing them.
function carryOverExampleContent(fresh, previous) {
  const prevVarsByName = new Map(
    (previous.variables ?? []).map((v) => [v.name, v]),
  );
  const prevLoopsByName = new Map(
    (previous.loops ?? []).map((l) => [l.name, l]),
  );
  const loopKey = (l) =>
    [l.source?.tableBlockId, l.source?.templateRowIndex].join(":");

  for (const v of fresh.variables ?? []) {
    if (v.exampleContent) continue;
    const prev = prevVarsByName.get(v.name);
    if (prev?.exampleContent) v.exampleContent = prev.exampleContent;
  }
  for (const l of fresh.loops ?? []) {
    if ((l.exampleRows ?? []).length > 0) continue;
    const prev =
      (previous.loops ?? []).find(
        (p) => loopKey(p) === loopKey(l) && (p.exampleRows ?? []).length > 0,
      ) ?? prevLoopsByName.get(l.name);
    if ((prev?.exampleRows ?? []).length > 0) l.exampleRows = prev.exampleRows;
  }
}

function carryOverAiConfig(fresh, previous) {
  const varKey = (v) =>
    [v.source?.blockId, v.source?.rowIndex, v.source?.cellIndex].join(":");
  const loopKey = (l) =>
    [l.source?.tableBlockId, l.source?.templateRowIndex].join(":");
  const prevVarsByName = new Map(
    (previous.variables ?? []).map((v) => [v.name, v]),
  );
  const prevLoopsByName = new Map(
    (previous.loops ?? []).map((l) => [l.name, l]),
  );

  // The user's saved toggles win over the fresh LLM guess: the classifier
  // emits aiConfig defaults (enabled) that must not silently re-enable
  // entries the instructor turned off.
  for (const v of fresh.variables ?? []) {
    const prev =
      (previous.variables ?? []).find(
        (p) => varKey(p) === varKey(v) && p.aiConfig,
      ) ?? prevVarsByName.get(v.name);
    if (prev?.aiConfig) v.aiConfig = prev.aiConfig;
  }
  for (const l of fresh.loops ?? []) {
    const prev =
      (previous.loops ?? []).find(
        (p) => loopKey(p) === loopKey(l) && p.aiConfig,
      ) ?? prevLoopsByName.get(l.name);
    if (prev?.aiConfig) l.aiConfig = prev.aiConfig;
  }
}

function carryOverLocksAndSavedValues(freshClassification, previousStructure, previousLockedFields) {
  if (!freshClassification || !previousStructure) return;
  const prevLockedMap =
    previousLockedFields && typeof previousLockedFields === "object" && !Array.isArray(previousLockedFields)
      ? previousLockedFields
      : {};

  const diff = compareStructures(previousStructure, {
    variables: freshClassification.variables ?? [],
    loops: freshClassification.loops ?? [],
  });

  const prevVarByName = new Map((previousStructure.variables ?? []).map((v) => [v.name, v]));
  const prevLoopByName = new Map((previousStructure.loops ?? []).map((l) => [l.name, l]));
  const freshVarByName = new Map((freshClassification.variables ?? []).map((v) => [v.name, v]));
  const freshLoopByName = new Map((freshClassification.loops ?? []).map((l) => [l.name, l]));

  // Ensure lockedFields array exists for mutation
  if (!Array.isArray(freshClassification.lockedFields)) {
    freshClassification.lockedFields = [];
  }
  const freshLockedByName = new Map(
    freshClassification.lockedFields.filter((f) => f?.name).map((f) => [f.name, f]),
  );

  for (const m of diff.matched) {
    if (m.kind === "variable") {
      const prevVar = prevVarByName.get(m.prevName);
      const nextVar = freshVarByName.get(m.nextName);
      if (prevVar?.locked && nextVar) {
        nextVar.locked = true;
        if (nextVar.binding === undefined) nextVar.binding = "locked_value";
      }
      // Carry saved lockedFields value: prevName -> nextName
      const prevValue = prevLockedMap[m.prevName];
      if (prevValue !== undefined && !freshLockedByName.has(m.nextName)) {
        const entry = { name: m.nextName, value: prevValue };
        freshClassification.lockedFields.push(entry);
        freshLockedByName.set(m.nextName, entry);
        if (nextVar && nextVar.value === undefined) nextVar.value = prevValue;
      }
      // Also carry per-field locked state inside variable value already handled above
    } else if (m.kind === "loop") {
      const prevLoop = prevLoopByName.get(m.prevName);
      const nextLoop = freshLoopByName.get(m.nextName);
      if (!prevLoop || !nextLoop) continue;

      // Field-level retention: match fields by cellIndex, fallback to name
      const prevFieldsByCell = new Map(
        (prevLoop.fields ?? []).filter((f) => f && Number.isInteger(f.cellIndex)).map((f) => [f.cellIndex, f]),
      );
      const prevFieldsByName = new Map((prevLoop.fields ?? []).map((f) => [f.name, f]));
      const usedPrevFieldNames = new Set();

      for (const nf of nextLoop.fields ?? []) {
        let pf = null;
        if (Number.isInteger(nf.cellIndex) && prevFieldsByCell.has(nf.cellIndex)) {
          pf = prevFieldsByCell.get(nf.cellIndex);
        }
        if (!pf || usedPrevFieldNames.has(pf.name)) {
          const byName = prevFieldsByName.get(nf.name);
          if (byName && !usedPrevFieldNames.has(byName.name)) pf = byName;
          else if (pf && usedPrevFieldNames.has(pf.name)) pf = null;
        }
        if (pf && !usedPrevFieldNames.has(pf.name)) {
          usedPrevFieldNames.add(pf.name);
          if (pf.locked) nf.locked = true;
          const prevFieldValue = prevLockedMap[pf.name];
          // Loop fields use same flat map fallback when locked value stored per field name
          if (prevFieldValue !== undefined && !freshLockedByName.has(nf.name)) {
            const entry = { name: nf.name, value: prevFieldValue };
            freshClassification.lockedFields.push(entry);
            freshLockedByName.set(nf.name, entry);
          }
        }
      }
    }
  }
}


async function spotClassifyTemplateBlock(id, { blockId, tableData, semanticStructure: clientStructure } = {}) {
  let semanticStructure = clientStructure || null;
  if (!semanticStructure && id) {
    const template = await findTemplateById(id);
    const sourcePath = getTemplateSourcePath(template);
    if (sourcePath) {
      semanticStructure = await extractSemanticStructure(sourcePath, { includeFullText: true });
    }
  }
  return spotClassifyBlock({ blockId, tableData, semanticStructure });
}

module.exports = {
  analyzeTemplate,
  analyzeTemplateById,
  findTemplateById,
  spotClassifyTemplateBlock,
  carryOverExampleContent,
};
