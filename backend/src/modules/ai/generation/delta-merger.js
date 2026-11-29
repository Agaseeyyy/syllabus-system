"use strict";

const {
  appendHtmlBlock,
  refineHtmlText,
  appendRubricCriterion,
  addRubricLevel,
  appendReferences,
} = require("./html-adapters");
const { itemFingerprint, rowContentFingerprint } = require("./delta-validator");
const { learningPlanColumnRoles } = require("../../templates");
const { sectionRoleOf, findStructureEntry } = require("./intent-resolver");
const { applyRichtextEdits } = require("./richtext-edit");
const { applyRubricStructureEdit } = require("./rubric-structure-edit");
const { applyContentEdits, applyContentTableEdit, applyContentListAppend } = require("./content-edit");
const { normalizeEditedValue } = require("./learning-outcome-list");

/**
 * Keeps only true additions: rows whose exact content fingerprint is neither
 * in the baseline nor already emitted. A model echo of the full array (or a
 * duplicated new row) contributes nothing beyond its novel entries.
 */
function dedupeAdditions(existingRows, additions) {
  const seen = new Set(existingRows.map(rowContentFingerprint));
  const result = [];
  for (const item of additions) {
    const fp = rowContentFingerprint(item);
    if (seen.has(fp)) continue;
    seen.add(fp);
    result.push(item);
  }
  return result;
}

function isBlankReference(value) {
  return value === undefined || value === null || String(value).trim() === "";
}

// An index is an address, not an identity: a newly inserted row shifts every
// later row. Only reuse a same-index saved row when its mapped week (or topic,
// where there is no week column) still names the same row.
function sameIdentityCell(newValue, savedValue) {
  if (isBlankReference(newValue) || isBlankReference(savedValue)) return false;
  return String(newValue).trim() === String(savedValue).trim();
}

function parseWeekInfo(rawWeek) {
  if (!rawWeek) return { start: 1, end: 1 };
  const str = String(rawWeek).toLowerCase();
  const nums = str.match(/\d+\s*[-–]\s*\d+/)?.[0].match(/\d+/g) ?? str.match(/\d+/);
  if (!nums || nums.length === 0) return { start: 1, end: 1 };
  const parsed = nums.map((n) => parseInt(n, 10));
  return {
    start: parsed[0],
    end: parsed.length > 1 ? parsed[parsed.length - 1] : parsed[0],
  };
}

/**
 * Inserts new learning plan rows into existing rows maintaining chronological
 * sequence and keeping original rows as an intact ordered subsequence.
 */
function mergeLearningPlanRows(existingRows, newRows, weekField = "week") {
  if (!Array.isArray(existingRows) || existingRows.length === 0) {
    return [...newRows];
  }
  if (!Array.isArray(newRows) || newRows.length === 0) {
    return [...existingRows];
  }

  // Sort new rows amongst themselves by week
  const sortedNew = [...newRows].sort((a, b) => {
    const wA = parseWeekInfo(a[weekField] ?? a.weekNumber).start;
    const wB = parseWeekInfo(b[weekField] ?? b.weekNumber).start;
    return wA - wB;
  });

  const result = [];
  let newIdx = 0;

  for (let i = 0; i < existingRows.length; i++) {
    const currentRow = existingRows[i];
    const nextRow = i + 1 < existingRows.length ? existingRows[i + 1] : null;

    result.push(currentRow);

    // If there is a next row, insert all new rows that fall before the next row's start week
    if (nextRow) {
      const nextWeekStart = parseWeekInfo(nextRow[weekField] ?? nextRow.weekNumber).start;
      while (newIdx < sortedNew.length) {
        const candidateWeek = parseWeekInfo(sortedNew[newIdx][weekField] ?? sortedNew[newIdx].weekNumber).start;
        if (candidateWeek < nextWeekStart) {
          result.push(sortedNew[newIdx]);
          newIdx++;
        } else {
          break;
        }
      }
    } else {
      // Last row: append all remaining new rows
      while (newIdx < sortedNew.length) {
        result.push(sortedNew[newIdx]);
        newIdx++;
      }
    }
  }

  return result;
}

/**
 * Applies a single AI update group to syllabus contents.
 */
function applyGroupToContents({ contents, group, structure }) {
  const current = JSON.parse(JSON.stringify(contents ?? {}));
  const targetKey = group.targetSection;
  const operation = group.operation;
  const changes = group.changes;

  const diffSummary = {
    targetSection: targetKey,
    operation,
    addedCount: 0,
    modifiedCount: 0,
    deletedCount: 0,
  };

  const targetCurrentValue = current[targetKey];
  if (["replace_row", "delete_row"].includes(group.authorization?.mode) && group.authorization.expectedRow) {
    const index = group.authorization.rowIndex;
    if (group.targetRowIndex !== undefined && group.targetRowIndex !== index) throw new Error("The proposed row address differs from the authorized target.");
    if (itemFingerprint(targetCurrentValue?.[index]) !== itemFingerprint(group.authorization.expectedRow)) throw new Error("The selected row changed after authorization. Generate the edit again.");
  }

  if (group.authorization?.mode === "document_operations") {
    current[targetKey] = require("./operation-executor").applyOperationGroup(targetCurrentValue, group.authorization, changes, structure);
    diffSummary.modifiedCount = group.authorization.operations.length;
  } else if (group.authorization?.mode === "content_ranges") {
    current[targetKey] = applyContentEdits(targetCurrentValue, group.authorization, changes);
    diffSummary.modifiedCount = changes.edits.length;
  } else if (["content_table_rows", "content_table_columns"].includes(group.authorization?.mode)) {
    current[targetKey] = applyContentTableEdit(targetCurrentValue, group.authorization, changes);
    diffSummary.addedCount = (changes.criteria ?? changes.levels).length;
  } else if (operation === "APPEND" && group.authorization?.insertionNodeId) {
    current[targetKey] = applyContentListAppend(targetCurrentValue, group.authorization, changes);
    diffSummary.addedCount = changes.citations?.length ?? 1;
  } else if (operation === "APPEND") {
    if (Array.isArray(targetCurrentValue)) {
      const loop = structure?.loops?.find((entry) => entry.name === targetKey);
      const isLearningPlan = sectionRoleOf(targetKey, structure) === "learning_plan";

      const rawAdditions = Array.isArray(changes)
        ? changes
        : Array.isArray(changes?.newRows)
          ? changes.newRows
          : [changes];
      const additions = dedupeAdditions(targetCurrentValue, rawAdditions);

      if (isLearningPlan) {
        current[targetKey] = mergeLearningPlanRows(targetCurrentValue, additions, learningPlanColumnRoles(loop).weekField ?? "week");
      } else {
        current[targetKey] = [...targetCurrentValue, ...additions];
      }
      diffSummary.addedCount = additions.length;
    } else if (typeof targetCurrentValue === "string") {
      // HTML or rich text section
      if (["html_append_criteria", "html_append_levels"].includes(group.authorization?.mode)) {
        current[targetKey] = applyRubricStructureEdit(targetCurrentValue, group.authorization, changes);
        diffSummary.addedCount = (changes.criteria ?? changes.levels).length;
      } else if (Array.isArray(changes?.criteria)) {
        for (const criterion of changes.criteria) {
          current[targetKey] = appendRubricCriterion(current[targetKey], criterion.criterionName, criterion.descriptors);
        }
        diffSummary.addedCount = changes.criteria.length;
      } else if (Array.isArray(changes?.levels)) {
        for (const level of changes.levels) {
          current[targetKey] = addRubricLevel(current[targetKey], level.levelName, level.levelDescriptors);
        }
        diffSummary.addedCount = changes.levels.length;
      } else if (changes?.criterionName) {
        // Rubric criterion
        current[targetKey] = appendRubricCriterion(
          targetCurrentValue,
          changes.criterionName,
          changes.descriptors,
        );
        diffSummary.addedCount = 1;
      } else if (changes?.levelName) {
        // Rubric level
        current[targetKey] = addRubricLevel(
          targetCurrentValue,
          changes.levelName,
          changes.levelDescriptors,
        );
        diffSummary.modifiedCount = 1;
      } else if (changes?.citations || changes?.references) {
        // References list
        const list = changes.citations ?? changes.references;
        current[targetKey] = appendReferences(targetCurrentValue, list);
        diffSummary.addedCount = Array.isArray(list) ? list.length : 1;
      } else if (typeof changes === "string") {
        // General text block
        const isRef = group.authorization?.mode === "append_references";
        if (isRef) {
          current[targetKey] = appendReferences(targetCurrentValue, changes);
        } else {
          current[targetKey] = appendHtmlBlock(targetCurrentValue, changes);
        }
        diffSummary.addedCount = 1;
      } else if (Array.isArray(changes)) {
        // Array of citations/blocks appended to a text section
        const isRef = group.authorization?.mode === "append_references";
        if (isRef) {
          current[targetKey] = appendReferences(targetCurrentValue, changes);
        } else {
          current[targetKey] = appendHtmlBlock(targetCurrentValue, changes.join(""));
        }
        diffSummary.addedCount = changes.length;
      } else if (changes?.text) {
        current[targetKey] = appendHtmlBlock(targetCurrentValue, changes.text);
        diffSummary.addedCount = 1;
      }
    } else {
      // Field was undefined or null initially
      if (Array.isArray(changes)) {
        current[targetKey] = [...changes];
        diffSummary.addedCount = changes.length;
      } else if (typeof changes === "string") {
        current[targetKey] = changes;
        diffSummary.addedCount = 1;
      } else if (changes?.newRows && Array.isArray(changes.newRows)) {
        current[targetKey] = [...changes.newRows];
        diffSummary.addedCount = changes.newRows.length;
      }
    }
  } else if (operation === "REFINE") {
    if (Array.isArray(targetCurrentValue)) {
      const rowIndex = group.targetRowIndex ?? changes?.rowIndex;
      if (rowIndex !== undefined && targetCurrentValue[rowIndex]) {
        current[targetKey] = [...targetCurrentValue];
        current[targetKey][rowIndex] = {
          ...targetCurrentValue[rowIndex],
          ...(changes?.patch ?? changes),
        };
        diffSummary.modifiedCount = 1;
      } else if (changes && typeof changes === "object") {
        // Batch refine / cell updates
        current[targetKey] = targetCurrentValue.map((row, idx) => {
          if (changes[idx]) {
            diffSummary.modifiedCount++;
            return { ...row, ...changes[idx] };
          }
          return row;
        });
      }
    } else if (typeof targetCurrentValue === "string") {
      if (group.authorization?.mode === "html_text_ranges") {
        current[targetKey] = applyRichtextEdits(targetCurrentValue, group.authorization, changes);
        diffSummary.modifiedCount = changes.edits.length;
      } else if (changes?.findText && changes?.replaceText) {
        current[targetKey] = refineHtmlText(
          targetCurrentValue,
          changes.findText,
          changes.replaceText,
          { occurrenceIndex: changes.occurrenceIndex },
        );
        diffSummary.modifiedCount = 1;
      } else if (typeof changes === "string") {
        current[targetKey] = changes;
        diffSummary.modifiedCount = 1;
      }
    }
  } else if (operation === "REPLACE") {
    if (Array.isArray(targetCurrentValue)) {
      const rowIndex = group.targetRowIndex ?? changes?.rowIndex;
      const savedRow = rowIndex !== undefined ? targetCurrentValue[rowIndex] : undefined;
      if (savedRow !== undefined) {
        const merged = { ...savedRow, ...(changes?.replacement ?? changes) };
        // Whole-row replacement cannot edit citations: an authorization.fields
        // list cannot express a citation-specific grant, so any model-provided
        // value here is untrusted. A saved non-blank bibliography always wins.
        const loop = structure?.loops?.find((entry) => entry.name === targetKey);
        const referencesField = learningPlanColumnRoles(loop).referencesField;
        if (referencesField && !isBlankReference(savedRow[referencesField])) {
          merged[referencesField] = savedRow[referencesField];
        }
        current[targetKey] = [...targetCurrentValue];
        current[targetKey][rowIndex] = merged;
        diffSummary.modifiedCount = 1;
      }
    } else {
      current[targetKey] = changes?.replacement ?? changes;
      diffSummary.modifiedCount = 1;
    }
  } else if (operation === "DELETE") {
    if (Array.isArray(targetCurrentValue)) {
      const rowIndex = group.targetRowIndex ?? changes?.rowIndex;
      if (rowIndex !== undefined) {
        current[targetKey] = targetCurrentValue.filter((_, idx) => idx !== rowIndex);
        diffSummary.deletedCount = 1;
      }
    }
  } else if (operation === "REGENERATE") {
    if (Array.isArray(changes) && Array.isArray(targetCurrentValue)) {
      const loop = structure?.loops?.find((entry) => entry.name === targetKey);
      const columns = learningPlanColumnRoles(loop);
      const referencesField = columns.referencesField;
      const identityField = columns.weekField ?? columns.topicField;
      if (referencesField) {
        const savedByRowId = new Map();
        for (const row of targetCurrentValue) {
          const rowId = row?._rowId;
          if (rowId !== undefined && rowId !== null) savedByRowId.set(String(rowId), row);
        }
        // Clone the rows: a proposal's `changes` object is replayed by
        // validation and apply, so it must never be mutated in place.
        current[targetKey] = changes.map((row, index) => {
          if (!row || typeof row !== "object") return row;
          const next = { ...row };
          if (!isBlankReference(next[referencesField])) return next;
          const rowId = next._rowId;
          // A generated row that claims a saved identity is matched only by
          // that identity. Without an id, the same index is reused only when
          // its mapped week (or topic) still identifies the saved row — a new
          // row inserted above it must not inherit the old row's bibliography.
          const savedAtSameIndex = targetCurrentValue[index];
          const savedById = rowId !== undefined && rowId !== null
            ? savedByRowId.get(String(rowId))
            : null;
          const savedByIndex = identityField && savedAtSameIndex
            && sameIdentityCell(next[identityField], savedAtSameIndex[identityField])
            ? savedAtSameIndex
            : null;
          const saved = savedById ?? savedByIndex;
          if (saved && !isBlankReference(saved[referencesField])) {
            next[referencesField] = saved[referencesField];
          }
          return next;
        });
      } else {
        current[targetKey] = changes;
      }
    } else {
      current[targetKey] = changes;
    }
    diffSummary.modifiedCount = 1;
  }

  // §98 — shared post-edit normalization. This is the single merge choke point
  // invoked by proposal validation (candidate construction) AND by apply, so
  // the exact bytes normalized here are the ones persisted. It runs AFTER the
  // operation has produced the candidate cell (the operation value schema
  // still carries plain replacement text, never markup). Only cells that
  // changed in this edit are rebuilt into a canonical <ol>; untouched cells
  // remain byte-identical, and course_outcome/alignment roles are never
  // selected. New rows (append / new week) have no baseline counterpart and
  // are normalized in full.
  current[targetKey] = normalizeEditedValue({
    value: current[targetKey],
    baseline: targetCurrentValue,
    entry: findStructureEntry(structure, targetKey),
  });

  return {
    updatedContents: current,
    diffSummary,
  };
}

module.exports = {
  dedupeAdditions,
  mergeLearningPlanRows,
  applyGroupToContents,
};
