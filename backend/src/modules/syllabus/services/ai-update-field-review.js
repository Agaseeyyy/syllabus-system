"use strict";

const { AppError } = require("../../../shared/utils/AppError");
const { deltaMerger, contentNodes } = require("../../ai");
const { isAiEditableTemplateField, TOPIC_ROW_ID } = require("@syllabus-system/shared");

// Existing independent cells can apply immediately. Structural/dependent edits
// keep field choices in the proposal until the original atomic group is applied.
function reviewGroupFields({ group, contents, structure, decisions, stage = false }) {
  if (group.authorization?.mode === "document_operations") return require("../../ai").reviewDocumentOperations({ group, decisions, stage });
  const baseline = contents[group.targetSection] ?? [];
  if (typeof baseline === "string" || group.authorization?.mode === "section_text" ||
    group.operation === "REGENERATE" && !group.authorization && typeof group.changes === "string") return require("./ai-update-content-review").reviewContentFields({ group, contents, decisions, stage });
  const proposed = deltaMerger.applyGroupToContents({ contents, group, structure }).updatedContents[group.targetSection];
  if (!Array.isArray(baseline) || !Array.isArray(proposed) ||
    !["REFINE", "REGENERATE"].includes(group.operation) ||
    group.authorization && !["cells", "section_rows", "content_ranges"].includes(group.authorization.mode)) {
    throw new AppError("This suggestion changes table structure. Review and accept it as a section.", 400);
  }
  const reviewed = { ...group.metadata?.fieldReview };
  const beforeValues = { ...group.metadata?.fieldReviewBefore };
  const structural = baseline.length !== proposed.length ||
    baseline.some((row, index) => row[TOPIC_ROW_ID] !== proposed[index]?.[TOPIC_ROW_ID]);
  const staged = Boolean(group.metadata?.fieldReviewStaged || stage || structural);
  const loop = structure?.loops?.find(entry => entry.name === group.targetSection);
  const editableFields = new Set((loop?.fields ?? []).filter(field => isAiEditableTemplateField(field, loop)).map(field => field.name));
  const available = [];
  for (let rowIndex = 0; rowIndex < proposed.length; rowIndex++) {
    for (const field of new Set([...Object.keys(baseline[rowIndex] ?? {}), ...Object.keys(proposed[rowIndex] ?? {})])) {
      if (!editableFields.has(field)) continue;
      if (!Object.hasOwn(proposed[rowIndex], field)) continue;
      const key = JSON.stringify([rowIndex, field]);
      if (!reviewed[key] && JSON.stringify(baseline[rowIndex]?.[field]) !== JSON.stringify(proposed[rowIndex]?.[field])) {
        available.push({ rowIndex, field, key });
      }
    }
  }
  const selected = decisions ?? available.map(cell => ({ ...cell, decision: "accept" }));
  const patches = {};
  const seen = new Set();
  for (const decision of selected) {
    const key = JSON.stringify([decision.rowIndex, decision.field]);
    if (seen.has(key)) throw new AppError("A field decision was submitted more than once.", 400);
    seen.add(key);
    if (reviewed[key]) {
      if (reviewed[key] !== decision.decision) throw new AppError("This field has already been reviewed. Generate a new suggestion to change it.", 409);
      continue;
    }
    if (!available.some(cell => cell.key === key)) throw new AppError("This field is not a changed cell in the saved proposal.", 400);
    reviewed[key] = decision.decision;
    if (decision.decision === "reject") beforeValues[key] = baseline[decision.rowIndex]?.[decision.field] ?? "";
    if (decision.decision === "accept") {
      if (!Object.hasOwn(proposed[decision.rowIndex], decision.field)) {
        throw new AppError("Removing a field must be reviewed as a section.", 400);
      }
      patches[decision.rowIndex] ??= {};
      patches[decision.rowIndex][decision.field] = proposed[decision.rowIndex][decision.field];
    }
  }
  const storedGroup = { ...group, metadata: { ...group.metadata, fieldReview: reviewed,
    fieldReviewBefore: beforeValues, fieldReviewStaged: staged } };
  if (group.authorization?.mode === "content_ranges") {
    // Keep only still-pending ranges. Accepted text no longer matches the
    // original findText; replaying that range would make later cells fail.
    // Addresses come from parsed nodes, never from splitting generated IDs.
    const nodes = new Map(contentNodes(baseline).map(node => [node.id, node]));
    const pendingIndexes = group.authorization.ranges.flatMap((range, index) => {
      const node = nodes.get(range.nodeId);
      if (!node) throw new AppError("The reviewed content address no longer exists. Generate a new suggestion.", 409);
      const decision = reviewed[JSON.stringify([node.rowIndex, node.field])];
      return !decision || staged && decision === "accept" ? [index] : [];
    });
    storedGroup.authorization = { ...group.authorization,
      ranges: pendingIndexes.map(index => group.authorization.ranges[index]) };
    storedGroup.changes = { ...group.changes,
      edits: pendingIndexes.map(index => group.changes.edits[index]) };
  }
  if (staged && decisions) {
    return { group: { ...group, operation: "REFINE", targetRowIndex: undefined,
      changes: {}, authorizedCells: [], authorization: { mode: "cells", cells: [] } },
      storedGroup, complete: false, staged: true };
  }
  if (staged) {
    const selectedRows = structuredClone(proposed);
    for (const [key, decision] of Object.entries(reviewed)) {
      if (decision !== "reject") continue;
      const [rowIndex, field] = JSON.parse(key);
      if (selectedRows[rowIndex]) selectedRows[rowIndex][field] = beforeValues[key] ?? "";
    }
    if (group.operation === "REGENERATE") return {
      group: { ...group, changes: selectedRows }, storedGroup, complete: true,
    };
    for (let rowIndex = 0; rowIndex < selectedRows.length; rowIndex++) {
      for (const field of editableFields) {
        if (JSON.stringify(selectedRows[rowIndex]?.[field]) === JSON.stringify(baseline[rowIndex]?.[field])) continue;
        patches[rowIndex] ??= {};
        patches[rowIndex][field] = selectedRows[rowIndex][field];
      }
    }
  }
  const cells = Object.entries(patches).flatMap(([index, patch]) => Object.keys(patch).map(field => `${index}:${field}`));
  return {
    group: { ...group, operation: "REFINE", targetRowIndex: undefined,
      changes: patches, authorizedCells: cells, authorization: { mode: "cells", cells } },
    storedGroup,
    complete: staged || available.every(cell => reviewed[cell.key]),
  };
}

module.exports = { reviewGroupFields };
