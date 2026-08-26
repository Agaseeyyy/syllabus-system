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

const PO_CONTENT_PATTERN = /<strong>\s*PO\s*\d+/i;
// Structural naming convention only (never course-specific names): a locked
// matrix column whose name/label identifies a program-outcome anchor column.
const OUTCOME_ANCHOR_FIELD_PATTERN = /^outcome|program.?outcome/i;
const PO_LOOP_NAME_PATTERN = /program.?outcome/i;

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
  return (loop?.fields ?? []).find(
    (field) =>
      field &&
      field.locked &&
      OUTCOME_ANCHOR_FIELD_PATTERN.test(`${field.name ?? ""} ${field.label ?? ""}`),
  );
}

function isPoAnchoredLoop(loop) {
  const nameLabel = `${loop?.name ?? ""} ${loop?.label ?? ""}`;
  if (PO_LOOP_NAME_PATTERN.test(nameLabel)) return true;
  return (loop?.fields ?? []).some(
    (field) =>
      field &&
      OUTCOME_ANCHOR_FIELD_PATTERN.test(`${field.name ?? ""} ${field.label ?? ""}`),
  );
}

function findPoAnchorField(loop) {
  return (
    findOutcomeAnchorField(loop) ||
    (loop?.fields ?? []).find(
      (field) =>
        field &&
        OUTCOME_ANCHOR_FIELD_PATTERN.test(`${field.name ?? ""} ${field.label ?? ""}`),
    )
  );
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

    // PO-anchored structures (program_outcomes loop/variable and alignment
    // matrices) pin each row to exactly one selected PO — replace template-
    // default rows with N anchored rows, regardless of lock type.
    // Structural detection: loop name/label contains program.?outcome OR has an
    // outcome field. Fully locked loops (e.g. program_outcomes with rowSpan 12)
    // must also be trimmed to selected count.
    if (isPoAnchoredLoop(loop)) {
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

    // Legacy fallback: partially locked outcome-anchored matrices
    const anchorField =
      isPartiallyLockedLoop(loop) && findOutcomeAnchorField(loop);
    if (anchorField) {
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
};
