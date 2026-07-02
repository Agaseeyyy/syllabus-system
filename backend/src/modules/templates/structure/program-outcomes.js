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
    .map((po) => {
      if (typeof po === "string") return po.trim();
      if (!po || typeof po !== "object") return "";
      const id = po.id ?? po.code ?? po.name ?? "";
      const body = po.description ?? po.label ?? "";
      if (id && body) return `${id}: ${body}`;
      return String(id || body).trim();
    })
    .filter(Boolean)
    .join("\n");
}

function prefillSelectedProgramOutcomesInContents(
  contents,
  structure,
  selectedProgramOutcomes,
) {
  const lines = formatProgramOutcomesMultiline(selectedProgramOutcomes);
  if (!lines) return contents;

  const next = { ...contents };

  for (const loop of structure.loops ?? []) {
    const editable = (loop.fields ?? []).filter((f) => !f.locked);
    const poField = editable.find(
      (f) => normalizeStructureFieldKey(f.name) === "po",
    );
    if (!poField) continue;

    const emptyRow = {};
    editable.forEach((f) => {
      emptyRow[f.name] = "";
    });
    emptyRow[poField.name] = lines;
    next[loop.name] = [emptyRow];
  }

  return next;
}

module.exports = {
  prefillSelectedProgramOutcomesInContents,
};
