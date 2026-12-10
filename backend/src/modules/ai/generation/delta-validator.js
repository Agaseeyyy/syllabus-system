"use strict";

const crypto = require("crypto");
const { appendRubricCriterion, addRubricLevel, appendReferences } = require("./html-adapters");
const { applyRichtextEdits } = require("./richtext-edit");
const { applyRubricStructureEdit } = require("./rubric-structure-edit");
const { applyContentEdits, applyContentTableEdit, applyContentListAppend } = require("./content-edit");
const { normalizeEditedValue } = require("./learning-outcome-list");
const { findStructureEntry } = require("./intent-resolver");

/**
 * Canonical, deep serialization: sorted object keys, type-tagged leaves,
 * strings byte-exact (never trimmed or stringified via String(object), which
 * collapsed every nested object to "[object Object]").
 */
function canonicalSerialize(value) {
  if (value === null || value === undefined) return "null";
  const t = typeof value;
  if (t === "string") return JSON.stringify(value);
  if (t === "number") return Number.isFinite(value) ? `n:${value}` : "n:null";
  if (t === "boolean") return `b:${value}`;
  if (Array.isArray(value)) return `a:[${value.map((v) => canonicalSerialize(v)).join(",")}]`;
  if (t === "object") {
    const keys = Object.keys(value).sort();
    return `o:{${keys.map((k) => `${JSON.stringify(k)}:${canonicalSerialize(value[k])}`).join(",")}}`;
  }
  return `u:${String(value)}`;
}

function normalizeText(text) {
  if (typeof text !== "string") return "";
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * Stable content fingerprint. Exact bytes: two rows differing only in a
 * nested value or trailing whitespace must never share a fingerprint.
 */
function itemFingerprint(item) {
  return crypto.createHash("sha256").update(canonicalSerialize(item)).digest("hex").slice(0, 16);
}

// A server-issued identity or cached interpretation is not a new teaching row.
// Keep nonempty SDG selections meaningful while treating absent and [] equally.
function rowContentFingerprint(row) {
  return itemFingerprint(Object.fromEntries(Object.entries(row ?? {}).filter(([key, value]) =>
    !key.startsWith("_") || key === "_sdgIds" && value !== "[]")));
}

function deepEquals(a, b) {
  return canonicalSerialize(a) === canonicalSerialize(b);
}

// A section the model echoed back is not a proposed change. Fingerprints ignore
// server-issued identities, so rewriting rows with the same teaching content is
// still unchanged; any real edit (wording, order, count) breaks the match.
function sectionUnchanged(candidate, baseline) {
  if (Array.isArray(candidate) && Array.isArray(baseline)) {
    return candidate.length === baseline.length && candidate.every((row, index) =>
      rowContentFingerprint(row) === rowContentFingerprint(baseline[index]));
  }
  return deepEquals(candidate, baseline);
}

function hashValue(value) {
  if (value === undefined) return undefined;
  return crypto.createHash("sha256").update(canonicalSerialize(value)).digest("hex").slice(0, 16);
}

function weekNumberFrom(value) {
  if (value === undefined || value === null) return NaN;
  const match = String(value).match(/\d+/);
  return match ? parseInt(match[0], 10) : NaN;
}

// Institutional week formulas, single source for the syllabus prompt text and
// anchor week selection: the mid-term CARE week, the midterm exam one week
// before it, and the final exam in the last teaching week. No validity guard:
// callers that need one (termMilestoneInfo) apply their own.
function termWeekFormulas(termWeeks) {
  const weeks = Number(termWeeks);
  const midtermWeek = Math.max(2, Math.floor((weeks - 2) / 2) + 1) + 1;
  const midtermExamWeek = Math.max(1, midtermWeek - 1);
  const finalExamWeek = Math.max(midtermExamWeek + 1, weeks - 1);
  return { midtermWeek, midtermExamWeek, finalExamWeek };
}

// The marker labels the cell; a topic that merely mentions CARE week is not a
// CARE week. Template default rows write exactly "CARE Week" (optionally with a
// short suffix such as "- consultation"), and the schedule fit moves those rows.
const CARE_LABEL = /^care\s*week\b/i;

function rowDeclaresCare(row) {
  return Object.values(row ?? {}).some(value => {
    if (typeof value !== "string") return false;
    const text = value.replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").replace(/\s+/g, " ").trim();
    return CARE_LABEL.test(text) || text.toLowerCase() === "care_week";
  });
}

// Violations for the week cells a change actually rewrites. One rule for every
// caller: the operations executor throws it, proposal validation collects it.
function weekViolations({ candidate = [], originals = [], weekField, termWeeks, careWeeks = [] }) {
  if (!weekField || !Number.isInteger(termWeeks)) return [];
  const violations = [];
  const byRowId = new Map(originals.filter(row => row?._rowId).map(row => [row._rowId, row]));
  for (let index = 0; index < candidate.length; index += 1) {
    const row = candidate[index];
    if (!row || typeof row !== "object") continue;
    const original = (row._rowId && byRowId.get(row._rowId)) || originals[index];
    const before = original ? String(original[weekField] ?? "") : null;
    const after = String(row[weekField] ?? "");
    if (before !== null && before === after) continue;
    const span = weekSpanFrom(after);
    if (!span) continue;
    if (span.start < 1 || span.end > termWeeks) {
      violations.push({ reasonCode: "INVALID_GENERATION", message: `Generated week values must fall between 1 and ${termWeeks}.` });
    } else if (!(rowDeclaresCare(row) && (!original || rowDeclaresCare(original))) &&
      careWeeks.some(weekNumber => weekNumber >= span.start && weekNumber <= span.end)) {
      violations.push({ reasonCode: "CONSTRAINT_VIOLATION", message: "Instructional rows cannot be inserted into an institutional CARE week." });
    }
  }
  return violations;
}

// The week span a cell NAMES (Week 5, Weeks 2-3, bare 2-3), after stripping
// markup: rich-text cells carry inline CSS (margin-top:0pt) and contact-hour
// counts, none of which are week numbers.
function weekSpanFrom(value) {
  // DOCX imports split one visible phrase across inline runs, e.g.
  // "Week 1" + "1" + "-12" reads "Weeks 11-12". Replacing every tag with a
  // space invents phantom week numbers ("Week 1 1 -12" -> 1), which made
  // fragmented outline rows masquerade as Week 1. Only block boundaries are
  // whitespace; inline spans concatenate verbatim.
  const plain = String(value ?? "")
    .replace(/<\/(?:p|div|li|ul|ol|h[1-6]|tr|td|th)\b[^>]*>/gi, " ")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  const named = plain.match(/\bweeks?\s*(\d+)(?:\s*[-–]\s*(\d+))?/i);
  const bare = plain.trim().match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/);
  const match = named ?? bare;
  if (!match) return null;
  const start = Number(match[1]);
  const end = match[2] ? Number(match[2]) : start;
  return Number.isInteger(start) && Number.isInteger(end) ? { start, end } : null;
}

/**
 * Validates new Learning Plan rows against institutional invariants.
 * termWeeks/careWeeks are NOT defaulted: the caller must pass the authoritative
 * course/template context values; when absent the corresponding checks are
 * skipped rather than invented.
 * weekField/careWeekField are the column names the template DECLARES for those
 * meanings — never a guessed name, because writing into or reading from a
 * column the template does not have corrupts unrelated cells. Meanings the
 * template does not declare are reported as a gap, not validated against a
 * name that happens to exist.
 */
function validateLearningPlanDelta({
  newRows,
  existingRows = [],
  minimumAdditions,
  termWeeks,
  careWeeks,
  requiredFields = [],
  weekField = null,
  careWeekField = null,
}) {
  if (!Array.isArray(newRows)) {
    return { valid: false, errors: ["New rows must be an array."] };
  }

  const errors = [];
  if (weekField === null) {
    return {
      valid: false,
      errors: ["This template does not declare which column carries the week range, so new schedule rows cannot be validated. Confirm the column meanings in the template editor and retry."],
    };
  }
  const existingFingerprints = new Set(existingRows.map(rowContentFingerprint));
  const seenNewFingerprints = new Set();
  const qualifyingRows = [];

  for (let i = 0; i < newRows.length; i++) {
    const row = newRows[i];
    if (!row || typeof row !== "object") {
      errors.push(`Row ${i} is not a valid object.`);
      continue;
    }

    for (const field of requiredFields) {
      const val = row[field];
      if (val === undefined || val === null || String(val).trim() === "") {
        errors.push(`Row ${i} is missing required field "${field}".`);
      }
    }

    const rawWeek = row[weekField];
    const span = weekSpanFrom(rawWeek);
    const weekNum = span?.start ?? weekNumberFrom(rawWeek);
    const weekEnd = span?.end ?? weekNum;

    if (Number.isNaN(weekNum) || weekNum < 1) {
      errors.push(`Row ${i} has invalid week "${rawWeek}". Week must be a positive integer.`);
    } else if (!Number.isInteger(weekEnd) || weekEnd < weekNum) {
      errors.push(`Row ${i} has invalid week range "${rawWeek}".`);
    } else if (Number.isInteger(termWeeks) && weekEnd > termWeeks) {
      errors.push(`Row ${i} specifies Week ${weekNum}, which exceeds the term length of ${termWeeks} weeks.`);
    }

    if (Array.isArray(careWeeks) && careWeeks.length > 0) {
      const isCareWeek = careWeeks.some((week) => week >= weekNum && week <= weekEnd);
      if (isCareWeek) {
        if (careWeekField === null) {
          errors.push(`Week ${weekNum} is an institutional CARE week, but this template does not declare a CARE-week column, so the row cannot be verified. Confirm the column meanings in the template editor and retry.`);
          continue;
        }
        if (row[careWeekField] !== "care_week") {
          errors.push(
            `Week ${weekNum} is an institutional CARE week. Regular instructional activities cannot be scheduled during CARE week.`,
          );
        }
      }
    }

    const fp = rowContentFingerprint(row);
    if (existingFingerprints.has(fp) || seenNewFingerprints.has(fp)) {
      continue;
    }

    seenNewFingerprints.add(fp);
    qualifyingRows.push(row);
  }

  if (minimumAdditions && qualifyingRows.length < minimumAdditions) {
    errors.push(
      `Required at least ${minimumAdditions} qualifying additions, but only ${qualifyingRows.length} unique valid rows were provided.`,
    );
  }

  return { valid: errors.length === 0, errors, qualifyingRows };
}

function validateCourseOutcomesDelta({
  newOutcomes,
  existingOutcomes = [],
  minimumAdditions,
  codeField = null,
  descriptionField = null,
}) {
  if (!Array.isArray(newOutcomes)) {
    return { valid: false, errors: ["New outcomes must be an array."] };
  }
  // An outcome row is a row of the template's own table, so the statement
  // column has to be declared to be read. A code column is optional — plenty of
  // templates number outcomes in prose only — so its absence just drops the
  // uniqueness check instead of reading some other cell.
  if (descriptionField === null && newOutcomes.some(outcome => typeof outcome !== "string")) {
    return {
      valid: false,
      errors: ["This template does not declare which column carries the course outcome statement, so new outcomes cannot be validated. Confirm the column meanings in the template editor and retry."],
    };
  }

  const errors = [];
  const existingCodes = new Set();
  const existingTexts = new Set();

  for (const item of existingOutcomes) {
    const code = typeof item === "string" ? item.split(/[:\s]/)[0] : codeField === null ? undefined : item?.[codeField];
    if (code) existingCodes.add(code.toUpperCase());
    const text = typeof item === "string" ? item : item?.[descriptionField];
    if (text) existingTexts.add(normalizeText(text));
  }

  const seenCodes = new Set();
  const qualifying = [];

  for (let i = 0; i < newOutcomes.length; i++) {
    const outcome = newOutcomes[i];
    const code = typeof outcome === "string" ? outcome.split(/[:\s]/)[0] : codeField === null ? undefined : outcome?.[codeField];
    const text = typeof outcome === "string" ? outcome : outcome?.[descriptionField];

    if (!text || String(text).trim() === "") {
      errors.push(`Outcome ${i} is missing description text.`);
      continue;
    }

    if (code) {
      const upper = String(code).toUpperCase();
      if (existingCodes.has(upper) || seenCodes.has(upper)) {
        errors.push(`Duplicate course outcome code "${code}". Each outcome code must be unique.`);
        continue;
      }
      seenCodes.add(upper);
    }

    if (existingTexts.has(normalizeText(text))) {
      continue;
    }

    qualifying.push(outcome);
  }

  if (minimumAdditions && qualifying.length < minimumAdditions) {
    errors.push(
      `Required at least ${minimumAdditions} new course outcomes, but received ${qualifying.length}.`,
    );
  }

  return { valid: errors.length === 0, errors, qualifying };
}

/**
 * RB04: every level column of an added criterion needs a non-empty descriptor.
 */
function validateRubricDelta({ changes, minimumAdditions }) {
  const errors = [];
  if (!changes) {
    return { valid: false, errors: ["Changes object is required."] };
  }

  if (Array.isArray(changes.criteria) || Array.isArray(changes.levels)) {
    const entries = changes.criteria ?? changes.levels;
    const names = new Set();
    if (entries.length < (minimumAdditions ?? 1)) errors.push("Too few new rubric entries.");
    for (const entry of entries) {
      const name = normalizeText(entry?.criterionName ?? entry?.levelName);
      if (!name || names.has(name)) errors.push("Rubric entries need unique non-empty names.");
      names.add(name);
      errors.push(...validateRubricDelta({ changes: entry }).errors);
    }
    return { valid: errors.length === 0, errors };
  }

  if (changes.criterionName) {
    if (!String(changes.criterionName).trim()) {
      errors.push("Criterion name is required.");
    }
    const descriptors = changes.descriptors;
    if (!descriptors || (typeof descriptors !== "object" && !Array.isArray(descriptors))) {
      errors.push("Criterion descriptors are required.");
    } else {
      const values = Array.isArray(descriptors) ? descriptors : Object.values(descriptors);
      if (values.length === 0 || values.some((v) => !v || String(v).trim() === "")) {
        errors.push("Missing descriptor in criterion. Every level must have a valid descriptor.");
      }
    }
  }

  if (changes.levelName) {
    if (!String(changes.levelName).trim()) {
      errors.push("Level name is required.");
    }
    const descriptors = changes.levelDescriptors;
    if (!descriptors || typeof descriptors !== "object") {
      errors.push("Level descriptors are required.");
    } else {
      const values = Array.isArray(descriptors) ? descriptors : Object.values(descriptors);
      if (values.length === 0 || values.some((v) => !v || String(v).trim() === "")) {
        errors.push("Missing descriptor for level. Every criterion row must receive a descriptor.");
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

function validateReferencesDelta({
  newReferences,
  existingReferences = "",
  minimumAdditions,
}) {
  const items = Array.isArray(newReferences) ? newReferences : [newReferences];
  const errors = [];

  const existingNorm = normalizeText(
    typeof existingReferences === "string"
      ? existingReferences
      : canonicalSerialize(existingReferences),
  );

  const seen = new Set();
  const qualifying = [];

  for (const ref of items) {
    const text = typeof ref === "string" ? ref.trim() : canonicalSerialize(ref);
    if (!text) continue;
    const norm = normalizeText(text);

    if (existingNorm.includes(norm) || seen.has(norm)) {
      continue;
    }
    seen.add(norm);
    qualifying.push(ref);
  }

  if (minimumAdditions && qualifying.length < minimumAdditions) {
    errors.push(
      `Required at least ${minimumAdditions} new citations, but only ${qualifying.length} unique qualifying citations were provided.`,
    );
  }

  return { valid: errors.length === 0, errors, qualifying };
}

/**
 * The exact authorized cell set of a REFINE group. Server-owned
 * `group.authorization` (decided from the instructor's instruction, before the
 * model ran) takes priority and is the only source an update run trusts. The
 * changes-derived reading below exists for legacy proposals recorded before
 * authorization was frozen, never to widen a live run.
 */
function collectAuthorizedCells(group) {
  if (!group || group.operation !== "REFINE") return null;
  const authorization = group.authorization;
  if (authorization && authorization.mode === "cells" && Array.isArray(authorization.cells)) {
    return new Set(authorization.cells);
  }

  const changes = group.changes;
  if (!changes || typeof changes !== "object" || Array.isArray(changes)) return null;

  const cells = new Set();
  if (group.targetRowIndex !== undefined && group.targetRowIndex !== null) {
    const patch = changes.patch ?? changes;
    if (patch && typeof patch === "object" && !Array.isArray(patch)) {
      for (const field of Object.keys(patch)) {
        if (field === "rowIndex") continue;
        cells.add(`${group.targetRowIndex}:${field}`);
      }
    }
    return cells;
  }

  let matched = false;
  for (const [key, patch] of Object.entries(changes)) {
    if (!/^\d+$/.test(key) || !patch || typeof patch !== "object") continue;
    matched = true;
    for (const field of Object.keys(patch)) {
      cells.add(`${key}:${field}`);
    }
  }
  return matched ? cells : null;
}

function changedCellKeys(baseRow, candRow, rowIndex) {
  const changed = [];
  const keys = new Set([
    ...Object.keys(baseRow ?? {}),
    ...Object.keys(candRow ?? {}),
  ]);
  for (const key of keys) {
    if (!deepEquals(baseRow?.[key], candRow?.[key])) {
      changed.push(`${rowIndex}:${key}`);
    }
  }
  return changed;
}

/**
 * Applies findText → replaceText to exactly the first occurrence. Used to
 * recompute the single authorized text mutation for verification.
 */
function replaceFirstOccurrence(source, findText, replaceText) {
  const idx = source.indexOf(findText);
  if (idx === -1) return undefined;
  return source.slice(0, idx) + replaceText + source.slice(idx + findText.length);
}

/**
 * Strict preservation invariant check.
 *
 * - Sections outside the authorized union (targetSections, for atomic mixed
 *   groups) must remain byte-identical.
 * - APPEND: originals stay an exact ordered subsequence; strings keep the
 *   original verbatim as prefix (no trimming).
 * - REFINE: row count fixed; only the exact authorized cells may change; a
 *   string REFINE candidate must equal the baseline with exactly the
 *   authorized first-occurrence replacement applied.
 * - REPLACE/DELETE: every item except the exact target is preserved in place.
 * - REGENERATE: only explicit-section content may change.
 */
function verifyPreservationInvariants({
  baselineContents = {},
  candidateContents = {},
  operation,
  targetSection,
  targetSections,
  group,
  structure = null,
}) {
  const violations = [];
  const authorizedSections = new Set(
    Array.isArray(targetSections) && targetSections.length > 0
      ? targetSections
      : [targetSection].filter(Boolean),
  );

  const allKeys = new Set([
    ...Object.keys(baselineContents ?? {}),
    ...Object.keys(candidateContents ?? {}),
  ]);
  for (const key of allKeys) {
    if (authorizedSections.has(key)) continue;
    if (!deepEquals(baselineContents?.[key], candidateContents?.[key])) {
      violations.push(
        `Unauthorized change to section "${key}". Only section(s) ${[...authorizedSections].map((s) => `"${s}"`).join(", ")} are authorized for update.`,
      );
    }
  }

  if (!targetSection) return { preserved: violations.length === 0, violations };

  const baseTarget = baselineContents[targetSection];
  const candTarget = candidateContents[targetSection];
  // The candidate is normalized by delta-merger AFTER the operation. Every
  // recomputation below must replay the same deterministic post-edit pass or a
  // legitimate DLO <ol> rebuild would look like an unauthorized cell change.
  const normalizeExpected = (expected) => normalizeEditedValue({
    value: expected, baseline: baseTarget, entry: findStructureEntry(structure, targetSection),
  });

  if (group?.authorization?.mode === "document_operations") {
    try {
      const expected = normalizeExpected(require("./operation-executor").applyOperationGroup(baseTarget, group.authorization, group.changes, structure));
      if (!deepEquals(expected, candTarget)) violations.push(`Changes in "${targetSection}" exceed the authorized operations.`);
    } catch (error) { violations.push(error.message); }
    return { preserved: violations.length === 0, violations };
  }

  if (["content_ranges", "content_table_rows", "content_table_columns"].includes(group?.authorization?.mode)) {
    try {
      const expected = normalizeExpected(group.authorization.mode === "content_ranges" ? applyContentEdits(baseTarget, group.authorization, group.changes) : applyContentTableEdit(baseTarget, group.authorization, group.changes));
      if (!deepEquals(expected, candTarget)) violations.push(`Changes in "${targetSection}" exceed the authorized content targets.`);
    } catch (error) { violations.push(error.message); }
    return { preserved: violations.length === 0, violations };
  }

  if (operation === "APPEND") {
    if (Array.isArray(baseTarget)) {
      if (!Array.isArray(candTarget)) {
        violations.push(`Target section "${targetSection}" must remain an array.`);
      } else {
        let baseIdx = 0;
        for (let i = 0; i < candTarget.length && baseIdx < baseTarget.length; i++) {
          if (itemFingerprint(candTarget[i]) === itemFingerprint(baseTarget[baseIdx])) {
            baseIdx++;
          }
        }
        if (baseIdx !== baseTarget.length) {
          violations.push(
            `Original items in "${targetSection}" were modified or their relative order was altered during APPEND.`,
          );
        }
      }
    } else if (typeof baseTarget === "string") {
      const changes = group?.changes;
      let expected;
      try {
        if (group?.authorization?.insertionNodeId) {
          expected = applyContentListAppend(baseTarget, group.authorization, changes);
        } else if (["html_append_criteria", "html_append_levels"].includes(group?.authorization?.mode)) {
          expected = applyRubricStructureEdit(baseTarget, group.authorization, changes);
        } else if (changes?.criteria || changes?.criterionName) {
          expected = baseTarget;
          for (const criterion of changes.criteria ?? [changes]) {
            expected = appendRubricCriterion(expected, criterion.criterionName, criterion.descriptors);
          }
        } else if (changes?.levels || changes?.levelName) {
          expected = baseTarget;
          for (const level of changes.levels ?? [changes]) {
            expected = addRubricLevel(expected, level.levelName, level.levelDescriptors);
          }
        } else if (changes?.citations || changes?.references) {
          expected = appendReferences(baseTarget, changes.citations ?? changes.references);
        }
      } catch (error) {
        violations.push(`Invalid structured append: ${error.message}`);
      }
      const normalizedExpected = expected === undefined ? undefined : normalizeExpected(expected);
      if (normalizedExpected !== undefined ? candTarget !== normalizedExpected : typeof candTarget !== "string" || !candTarget.startsWith(baseTarget)) {
        violations.push(
          `Original content in "${targetSection}" must be preserved verbatim as prefix during APPEND.`,
        );
      }
    }
  } else if (operation === "REFINE") {
    const authorizedCells = collectAuthorizedCells(group);
    if (Array.isArray(baseTarget)) {
      if (!Array.isArray(candTarget) || candTarget.length !== baseTarget.length) {
        violations.push(
          `REFINE operation cannot change the number of rows in "${targetSection}".`,
        );
      } else if (authorizedCells) {
        for (let i = 0; i < baseTarget.length; i++) {
          if (deepEquals(baseTarget[i], candTarget[i])) continue;
          for (const cell of changedCellKeys(baseTarget[i], candTarget[i], i)) {
            if (!authorizedCells.has(cell)) {
              violations.push(
                `REFINE changed unauthorized cell "${cell}" in "${targetSection}". Only ${[...authorizedCells].map((c) => `"${c}"`).join(", ")} are authorized.`,
              );
            }
          }
        }
      }
    } else if (typeof baseTarget === "string") {
      if (group?.authorization?.mode === "html_text_ranges") {
        try {
          const expected = normalizeExpected(applyRichtextEdits(baseTarget, group.authorization, group.changes));
          if (candTarget !== expected) {
            violations.push(`Changes in "${targetSection}" exceed the authorized rich-text ranges.`);
          }
        } catch (error) {
          violations.push(error.message);
        }
        return { preserved: violations.length === 0, violations };
      }
      // The authorized range is the server-owned one. A model claim about which
      // text it edited never authorizes itself: a mismatch is a violation.
      const authorizedFindText = group?.authorization?.mode === "text_range"
        ? group.authorization.findText
        : undefined;
      const claimedFindText = group?.changes?.findText;
      const findText = authorizedFindText ?? claimedFindText;
      if (authorizedFindText && claimedFindText !== undefined && claimedFindText !== authorizedFindText) {
        violations.push(
          `REFINE in "${targetSection}" claims a different text than the authorized target; only ${JSON.stringify(authorizedFindText)} may be edited.`,
        );
      } else if (findText !== undefined && typeof group?.changes?.replaceText === "string") {
        const expected = normalizeExpected(replaceFirstOccurrence(baseTarget, findText, group?.changes?.replaceText));
        if (expected === undefined) {
          violations.push(
            `REFINE target text not found in "${targetSection}"; nothing may change.`,
          );
        } else if (candTarget !== expected) {
          violations.push(
            `Changes in "${targetSection}" exceed the authorized text range. Only the first occurrence of the identified text may be modified.`,
          );
        }
      } else if (baseTarget !== candTarget) {
        violations.push(
          `REFINE of "${targetSection}" carries no authorized text range; content must not change.`,
        );
      }
    }
  } else if (operation === "REPLACE") {
    if (Array.isArray(baseTarget) && group?.targetRowIndex !== undefined) {
      const idx = group.targetRowIndex;
      if (!Array.isArray(candTarget) || candTarget.length !== baseTarget.length) {
        violations.push(`REPLACE of "${targetSection}" must not change the number of rows.`);
      } else {
        for (let i = 0; i < baseTarget.length; i++) {
          if (i === idx) continue;
          if (!deepEquals(baseTarget[i], candTarget[i])) {
            violations.push(`REPLACE changed non-target row ${i} in "${targetSection}".`);
          }
        }
      }
    }
  } else if (operation === "DELETE") {
    if (Array.isArray(baseTarget) && group?.targetRowIndex !== undefined) {
      const idx = group.targetRowIndex;
      if (!Array.isArray(candTarget) || candTarget.length !== baseTarget.length - 1) {
        violations.push(`DELETE of "${targetSection}" must remove exactly the identified item.`);
      } else {
        for (let i = 0; i < baseTarget.length; i++) {
          if (i === idx) continue;
          const shifted = i < idx ? i : i - 1;
          if (!deepEquals(baseTarget[i], candTarget[shifted])) {
            violations.push(
              `DELETE changed or reordered non-target items in "${targetSection}". Only the identified entry may be removed.`,
            );
            break;
          }
        }
      }
    }
  }

  return { preserved: violations.length === 0, violations };
}

module.exports = {
  canonicalSerialize,
  deepEquals,
  sectionUnchanged,
  hashValue,
  weekNumberFrom,
  termWeekFormulas,
  weekSpanFrom,
  rowDeclaresCare,
  weekViolations,
  normalizeText,
  itemFingerprint,
  rowContentFingerprint,
  collectAuthorizedCells,
  replaceFirstOccurrence,
  validateLearningPlanDelta,
  validateCourseOutcomesDelta,
  validateRubricDelta,
  validateReferencesDelta,
  verifyPreservationInvariants,
};
