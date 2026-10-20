"use strict";

// Creation anchors: pin AI-generated loop row counts to the instructor's
// Program Outcome selection (and existing content row counts). Extracted
// verbatim from ai.service.js — the functions keep their logic and imports.

const {
  isAlignmentStructuralLoop,
  isOutcomeBearingLoop,
  isAnchorBasedLoop: isStructuralAnchorBasedLoop,
  findAnchorField: findStructuralAnchorField,
  poAnchorText,
} = require("../../templates");

function isEmptyRow(row) {
  if (!row || typeof row !== "object" || Array.isArray(row)) return true;
  return Object.entries(row).filter(([key]) => !key.startsWith("_")).every(([, v]) => v == null || (typeof v === "string" && v.trim() === ""));
}

function resolveAnchoredPoCount(structure, contents, selectedPOs) {
  if (selectedPOs.length > 0) return selectedPOs.length;
  const poText = typeof contents?.program_outcomes === "string" ? contents.program_outcomes : "";
  const lines = poText.split("\n").map((line) => line.trim()).filter(Boolean);
  if (lines.length > 0) return lines.length;
  for (const loop of structure?.loops ?? []) {
    if (!isStructuralAnchorBasedLoop(loop)) continue;
    const anchorField = findStructuralAnchorField(loop);
    if (!anchorField) continue;
    const rows = Array.isArray(contents?.[loop.name]) ? contents[loop.name] : [];
    const filled = rows.filter((row) => typeof row?.[anchorField.name] === "string" && row[anchorField.name].trim()).length;
    if (filled > 0) return filled;
  }
  return 0;
}

// Pin loop row counts to the instructor PO selection.
// Anchors resolved from syllabus contents take precedence over static template snapshots.
function deriveCreationAnchors(structure, lockedFields, contents, selectedProgramOutcomes = []) {
  const resolvedLockedFields = { ...(lockedFields ?? {}) };
  const expectedLoopRowCounts = {};
  const selectedPOs = Array.isArray(selectedProgramOutcomes) ? selectedProgramOutcomes.filter(Boolean) : [];
  const anchoredPOCount = resolveAnchoredPoCount(structure, contents, selectedPOs);
  let pinnedAny = false;
  for (const loop of structure?.loops ?? []) {
    if (loop.semantic?.confirmed && loop.semantic.role === "course_outcomes" && anchoredPOCount > 0) {
      expectedLoopRowCounts[loop.name] = anchoredPOCount;
      pinnedAny = true;
      continue;
    }
    // Structural detection: alignment loops pin to PO count via
    // outcome+indicator/assessment fields, not name regex.
    if (isAlignmentStructuralLoop(loop) || isOutcomeBearingLoop(loop)) {
      if (anchoredPOCount > 0) {
        expectedLoopRowCounts[loop.name] = anchoredPOCount;
        pinnedAny = true;
      }
      continue;
    }
    if (!isStructuralAnchorBasedLoop(loop)) {
      const rows = Array.isArray(contents?.[loop.name]) ? contents[loop.name] : [];
      // Non-anchor loops (e.g., learning_plan) should be driven by template
      // rowSpan, not current row count. Only pin when there are multiple
      // rows of actual user content.
      if (rows.length <= 1) continue;
      const nonEmptyRows = rows.filter((r) => !isEmptyRow(r));
      if (nonEmptyRows.length <= 1) continue;
      expectedLoopRowCounts[loop.name] = rows.length;
      pinnedAny = true;
      continue;
    }
    const anchorField = findStructuralAnchorField(loop) || (loop.fields ?? []).find((f) => f?.name);
    if (!anchorField) continue;
    if (anchoredPOCount > 0) {
      resolvedLockedFields[loop.name] = selectedPOs.map((po, index) => ({ [anchorField.name]: poAnchorText(po, index) }));
      expectedLoopRowCounts[loop.name] = anchoredPOCount;
      pinnedAny = true;
      continue;
    }
    const rows = Array.isArray(contents?.[loop.name]) ? contents[loop.name] : [];
    if (rows.length === 0) continue;
    if (rows.length === 1 && isEmptyRow(rows[0])) continue;
    const usableRows = rows.filter((r) => typeof r?.[anchorField.name] === "string" && r[anchorField.name].trim());
    if (usableRows.length > 0) {
      expectedLoopRowCounts[loop.name] = usableRows.length;
      pinnedAny = true;
    } else {
      const hasAnyContent = rows.some((r) => !isEmptyRow(r));
      if (!hasAnyContent) continue;
      expectedLoopRowCounts[loop.name] = rows.length;
      pinnedAny = true;
    }
  }
  return pinnedAny ? { resolvedLockedFields, expectedLoopRowCounts } : null;
}

module.exports = {
  deriveCreationAnchors,
};
