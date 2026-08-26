function formatProgramOutcomesMultiline(selectedProgramOutcomes) {
  if (
    !Array.isArray(selectedProgramOutcomes) ||
    selectedProgramOutcomes.length === 0
  ) {
    return "";
  }

  return selectedProgramOutcomes
    .map((po, index) => {
      if (typeof po === "string") {
        return `PO${index + 1}: ${po.trim()}`;
      }
      if (!po || typeof po !== "object") return "";
      const text = po.text ?? po.description ?? po.label ?? "";
      if (!text) return "";
      return `PO${index + 1}: ${text.trim()}`;
    })
    .filter(Boolean)
    .join("\n");
}

function formatProgramOutcomesHtml(selectedProgramOutcomes) {
  if (
    !Array.isArray(selectedProgramOutcomes) ||
    selectedProgramOutcomes.length === 0
  ) {
    return "";
  }

  return selectedProgramOutcomes
    .map((po, index) => {
      if (typeof po === "string") return `<p>PO${index + 1}: ${po.trim()}</p>`;
      if (!po || typeof po !== "object") return "";
      const text = po.text ?? po.description ?? po.label ?? "";
      if (!text) return "";
      return `<p><strong>PO${index + 1}:</strong> ${text.trim()}</p>`;
    })
    .filter(Boolean)
    .join("");
}

const { getEditableContentFields } = require("./field-helpers");
const {
  PO_ANCHOR_VALUE_PATTERN,
  PO_LOOP_NAME_PATTERN,
  OUTCOME_ANCHOR_FIELD_PATTERN,
  isPoAnchoredLoop: isStructuralPoAnchoredLoop,
  isAnchorBasedLoop,
  findAnchorField,
  snapshotLooksLikePo,
  hasMatrixMetadata,
} = require("./anchor-detection");

const PO_CONTENT_PATTERN = /<strong>\s*PO\s*\d+/i;
// Re-export patterns for backward compat (legacy imports may rely on them)
const _OUTCOME_ANCHOR_FIELD_PATTERN = OUTCOME_ANCHOR_FIELD_PATTERN;
const _PO_LOOP_NAME_PATTERN = PO_LOOP_NAME_PATTERN;

function poAnchorText(po, index) {
  const text =
    typeof po === "string"
      ? po.trim()
      : String(po?.text ?? po?.description ?? po?.label ?? "").trim();
  // Mirror the lockedFields anchor format ("<CODE>: <text>") using the PO's own
  // identifier when available (e.g. non-sequential selections like PO2/PO7);
  // bare strings fall back to positional numbering.
  const rawCode =
    typeof po === "string" ? null : (po?.id ?? po?.code ?? po?.name) ?? null;
  const code =
    typeof rawCode === "string" && rawCode.trim()
      ? rawCode.trim()
      : `PO${index + 1}`;
  return text ? `${code}: ${text}` : code;
}

// A partially locked loop has locked anchor cells plus fields the AI may fill.
function isPartiallyLockedLoop(loop) {
  const fields = loop?.fields ?? [];
  return (
    fields.some((field) => field && field.locked) &&
    getEditableContentFields(fields).length > 0
  );
}

function findOutcomeAnchorField(loop) {
  return findAnchorField(loop) && (loop?.fields ?? []).find((f) => f && f.locked && f.name === findAnchorField(loop)?.name)
    ? findAnchorField(loop)
    : (loop?.fields ?? []).find(
        (field) =>
          field &&
          field.locked &&
          OUTCOME_ANCHOR_FIELD_PATTERN.test(`${field.name ?? ""} ${field.label ?? ""}`),
      ) || findAnchorField(loop);
}

function isPoAnchoredLoop(loop, snapshotRows) {
  // Structural, name-agnostic: locked + unlocked + (matrix metadata OR PO-like snapshot OR name fallback)
  // snapshotRows may be contents[loop.name] or lockedFields[loop.name]
  if (isStructuralPoAnchoredLoop(loop, snapshotRows)) return true;
  // Fallback when snapshot not provided: also check contents-style PO pattern via PO_CONTENT_PATTERN
  return false;
}

function findPoAnchorField(loop) {
  return findAnchorField(loop);
}

// Creation-aware anchoring: exactly one row per selected program outcome, the
// locked outcome cell mirroring the lockedFields anchor format ("PO<n>: <text>").
function buildAnchoredRows(loop, anchorField, selectedProgramOutcomes) {
  const fieldNames = (loop.fields ?? [])
    .filter((field) => field && field.name)
    .map((field) => field.name);
  return selectedProgramOutcomes.map((po, index) => {
    const row = {};
    for (const name of fieldNames) {
      row[name] = "";
    }
    row[anchorField.name] = poAnchorText(po, index);
    return row;
  });
}

function prefillSelectedProgramOutcomesInContents(
  contents,
  structure,
  selectedProgramOutcomes,
) {
  if (!Array.isArray(selectedProgramOutcomes) || selectedProgramOutcomes.length === 0) {
    return contents;
  }

  const lines = formatProgramOutcomesMultiline(selectedProgramOutcomes);
  const html = formatProgramOutcomesHtml(selectedProgramOutcomes);

  const next = { ...contents };

  if (lines) {
    next.program_outcomes = lines;
  }

  for (const loop of structure.loops ?? []) {
    const fields = loop.fields ?? [];
    if (!fields.length) continue;

    // Structural detection: anchor-based loop = locked + unlocked (+ matrix/PO-snapshot/fallback)
    // For prefill, sample existing contents rows as snapshot so custom-named matrices with PO-like
    // locked values (e.g. custom_matrix_1) are detected without hardcoded name.
    const snapshotRows = Array.isArray(contents[loop.name])
      ? contents[loop.name]
      : Array.isArray(next[loop.name])
        ? next[loop.name]
        : null;
    // PO-anchored structures (program_outcomes loop/variable and alignment
    // matrices) pin each row to exactly one selected PO — replace template-
    // default rows with N anchored rows, regardless of lock type.
    if (isPoAnchoredLoop(loop, snapshotRows)) {
      const anchorField =
        findPoAnchorField(loop) || fields.find((field) => field && field.name);
      if (anchorField) {
        next[loop.name] = buildAnchoredRows(
          loop,
          anchorField,
          selectedProgramOutcomes,
        );
        continue;
      }
    }

    // Legacy fallback: partially locked outcome-anchored matrices (name-agnostic via findAnchorField)
    const anchorField =
      isPartiallyLockedLoop(loop) && findOutcomeAnchorField(loop);
    // Only treat as fallback if not already handled; isPoAnchoredLoop already covers structural case,
    // but keep for backward compat when snapshot not yet PO-like yet loop is structurally anchored.
    if (anchorField && isAnchorBasedLoop(loop, snapshotRows)) {
      next[loop.name] = buildAnchoredRows(
        loop,
        anchorField,
        selectedProgramOutcomes,
      );
      continue;
    }

    if (!Array.isArray(next[loop.name])) continue;
    next[loop.name] = next[loop.name].map((row) => {
      if (!row || typeof row !== "object") return row;
      const updated = { ...row };
      for (const field of fields) {
        const val = updated[field.name];
        if (typeof val === "string" && PO_CONTENT_PATTERN.test(val) && html) {
          updated[field.name] = html;
        }
      }
      return updated;
    });
  }

  return next;
}

module.exports = {
  prefillSelectedProgramOutcomesInContents,
  poAnchorText,
  isPoAnchoredLoop,
  findPoAnchorField,
  isPartiallyLockedLoop,
  findOutcomeAnchorField,
  PO_LOOP_NAME_PATTERN,
  OUTCOME_ANCHOR_FIELD_PATTERN,
  PO_ANCHOR_VALUE_PATTERN,
};
