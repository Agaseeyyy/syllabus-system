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
const { normalizeValueSources } = require("./structure/value-sources");
const { collapsePreparedSignatoryFields } = require("./structure/field-helpers");

async function analyzeTemplate(filePath, { previousStructure } = {}) {
  if (!filePath) {
    throw new AppError("No file provided for analysis.", 400);
  }

  const semanticStructure = await extractSemanticStructure(filePath, {
    includeFullText: true,
  });
  const classification = await analyzeTemplateStructure(semanticStructure, {
    previousStructure,
  });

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

  const result = await analyzeTemplate(sourcePath, {
    previousStructure: template.structure,
  });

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
  result.classification = normalizeValueSources(
    collapsePreparedSignatoryFields(result.classification),
  );
  return result;
}

// Re-analysis hydrates examples from the fresh classification; a run whose
// table/cell assignments mismatch leaves them empty. Carry the previous
// structure's examples for matched entries instead of losing them.
function carryOverExampleContent(fresh, previous) {
  for (const field of fresh.variables ?? []) {
    const prev = findPreviousField(previous.variables ?? [], field, variableKey);
    if (field.binding === "grading_computation" && prev?.gradingTemplate) field.gradingTemplate = prev.gradingTemplate;
  }
  for (const loop of fresh.loops ?? []) {
    const prev = findPreviousField(previous.loops ?? [], loop, loopKey);
    if (prev && prev.templateRows?.length === loop.templateRows?.length && JSON.stringify(prev.templateRows) === JSON.stringify(loop.templateRows)) {
      for (const property of ["gradingRowBindings", "requirementRowBindings"]) {
        if (prev?.[property]) loop[property] = prev[property].map((binding, index) =>
          binding === "template" ? loop[property]?.[index] ?? binding : binding ?? loop[property]?.[index] ?? null);
      }
    }
  }
  for (const v of fresh.variables ?? []) {
    if (v.exampleContent) continue;
    const prev = findPreviousField(previous.variables ?? [], v, variableKey);
    if (prev?.exampleContent) v.exampleContent = prev.exampleContent;
  }
  for (const l of fresh.loops ?? []) {
    if ((l.exampleRows ?? []).length > 0) continue;
    const prev = findPreviousField(previous.loops ?? [], l, loopKey);
    if ((prev?.exampleRows ?? []).length > 0) l.exampleRows = prev.exampleRows;
  }
}

function identityToken(value) {
  return typeof value === "string"
    ? value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")
    : "";
}

function sameSemanticIdentity(previous, next) {
  const previousBinding = identityToken(previous?.binding);
  const nextBinding = identityToken(next?.binding);
  const sameName = Boolean(
    identityToken(previous?.name) && identityToken(previous?.name) === identityToken(next?.name),
  );
  const sameLabel = Boolean(
    identityToken(previous?.label) && identityToken(previous?.label) === identityToken(next?.label),
  );
  if (previousBinding && nextBinding && previousBinding !== nextBinding) return false;
  if (!previousBinding || !nextBinding) {
    const bothLabelsMissing = !identityToken(previous?.label) && !identityToken(next?.label);
    return sameName && (sameLabel || bothLabelsMissing);
  }
  return sameName || sameLabel;
}

function variableKey(field) {
  return [field.source?.blockId, field.source?.rowIndex, field.source?.cellIndex, field.source?.paragraphIndex].join(":");
}

function loopKey(loop) {
  return [loop.source?.tableBlockId, loop.source?.templateRowIndex].join(":");
}

function findPreviousField(candidates, next, anchorKey) {
  return candidates.find(
    (candidate) => anchorKey(candidate) === anchorKey(next) && sameSemanticIdentity(candidate, next),
  ) ?? candidates.find((candidate) => sameSemanticIdentity(candidate, next));
}

function carryOverAiConfig(fresh, previous) {
  // The user's saved toggles win over the fresh LLM guess: the classifier
  // emits aiConfig defaults (enabled) that must not silently re-enable
  // entries the instructor turned off. Other field behavior carries only
  // when the new analysis confirms the same semantic field.
  for (const v of fresh.variables ?? []) {
    const prev = findPreviousField(previous.variables ?? [], v, variableKey);
    if (!prev) continue;
    if (prev?.aiConfig) v.aiConfig = prev.aiConfig;
    for (const key of ["choiceCatalogKey", "choiceFallbackSource", "required", "defaultAlignment"]) {
      if (prev?.[key] !== undefined) v[key] = prev[key];
    }
    if (identityToken(prev.binding) === identityToken(v.binding) && prev.valueSource !== undefined) {
      v.valueSource = prev.valueSource;
    }
  }
  for (const l of fresh.loops ?? []) {
    const prev = findPreviousField(previous.loops ?? [], l, loopKey);
    if (!prev) continue;
    if (prev?.aiConfig) l.aiConfig = prev.aiConfig;
    for (const key of ["choiceCatalogKey", "choiceFallbackSource", "required"]) {
      if (prev?.[key] !== undefined) l[key] = prev[key];
    }
    if (identityToken(prev.binding) === identityToken(l.binding) && prev.valueSource !== undefined) {
      l.valueSource = prev.valueSource;
    }
    for (const field of l.fields ?? []) {
      const previousField = findPreviousField(prev.fields ?? [], field, (candidate) => String(candidate.cellIndex ?? ""));
      if (!previousField) continue;
      for (const key of ["choiceCatalogKey", "choiceFallbackSource", "required", "defaultAlignment"]) {
        if (previousField?.[key] !== undefined) field[key] = previousField[key];
      }
      if (identityToken(previousField.binding) === identityToken(field.binding) && previousField.valueSource !== undefined) {
        field.valueSource = previousField.valueSource;
      }
    }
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
      if (!prevVar || !nextVar || !sameSemanticIdentity(prevVar, nextVar)) continue;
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
      if (!prevLoop || !nextLoop || !sameSemanticIdentity(prevLoop, nextLoop)) continue;
      const usedPrevFieldNames = new Set();

      for (const nf of nextLoop.fields ?? []) {
        const pf = findPreviousField(prevLoop.fields ?? [], nf, (field) => String(field.cellIndex ?? ""));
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
