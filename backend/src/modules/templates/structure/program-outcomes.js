function normalizeStructureFieldKey(name) {
  return String(name ?? "")
    .toLowerCase()
    .replace(/_/g, "");
}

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

const PO_CONTENT_PATTERN = /<strong>\s*PO\s*\d+/i;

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
    if (!fields.length || !Array.isArray(next[loop.name])) continue;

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
};
