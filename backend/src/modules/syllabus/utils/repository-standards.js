const { AppError } = require("../../../shared/utils/AppError");

// Legacy copies need a proved association before managed rows can replace them.
// Exact bindings and catalog text are accepted; positional and fuzzy matches are not.
async function prepareRepositoryStandards(source, structure, context) {
  const { parseFragment } = await import("parse5");
  const normalizeText = value => {
    const visit = node => node.nodeName === "#text" ? node.value : (node.childNodes ?? []).map(visit).join(" ");
    return visit(parseFragment(String(value ?? ""))).replace(/^\s*PO\s*\d+\s*[:.)-]?\s*/i, "")
      .replace(/\s+/g, " ").trim().toLowerCase();
  };
  const meaningful = value => Array.isArray(value) ? value.some(meaningful) :
    value && typeof value === "object" ? Object.values(value).some(meaningful) : String(value ?? "").trim() !== "";
  const authored = field => field?.valueSource ? field.valueSource === "user" : !field?.locked;
  const findTarget = (field, fields) => {
    const sameName = fields.filter(candidate => candidate.name === field.name &&
      (!field.binding || !candidate.binding || field.binding === candidate.binding));
    if (sameName.length === 1) return sameName[0];
    const sameBinding = fields.filter(candidate => field.binding && candidate.binding === field.binding);
    return sameBinding.length === 1 ? sameBinding[0] : null;
  };
  const mappingError = name => new AppError(
    `Cannot preserve repository field ${name} in this template. Review its field bindings and PO row associations before copying.`, 409,
  );
  const matchOutcome = (value, stableId) => {
    if (source.standardsSnapshot?.programId === context.programId && stableId) {
      const stable = context.outcomes.find(outcome => outcome.id === stableId);
      if (stable) return stable;
    }
    const matches = context.outcomes.filter(outcome => normalizeText(outcome.text) === normalizeText(value));
    return matches.length === 1 ? matches[0] : null;
  };
  const contents = {};
  const rowIdentities = {};
  const choiceSelections = {};
  const selectedIds = [];
  for (const outcome of source.selectedProgramOutcomes ?? []) {
    const matched = matchOutcome(outcome.text, outcome.catalogId);
    if (matched && !selectedIds.includes(matched.id)) selectedIds.push(matched.id);
  }

  const sourceFields = [...(source.template?.structure?.variables ?? []), ...(source.template?.structure?.loops ?? [])];
  for (const [name, value] of Object.entries(source.contents ?? {})) {
    if (!meaningful(value) || name.startsWith("_")) continue;
    const oldField = sourceFields.find(field => field.name === name);
    const fields = Array.isArray(value) ? structure.loops ?? [] : structure.variables ?? [];
    const field = oldField && findTarget(oldField, fields);
    const hasAuthoredValue = Array.isArray(value)
      ? value.some(row => !row || typeof row !== "object" || Array.isArray(row) ||
        Object.entries(row).some(([key, cell]) => meaningful(cell) && authored(oldField?.fields?.find(column => column.name === key))))
      : authored(oldField);
    if (!field) {
      if (hasAuthoredValue) throw mappingError(name);
      continue;
    }
    if (Object.hasOwn(contents, field.name)) throw mappingError(name);
    if (!Array.isArray(value)) {
      contents[field.name] = value;
      if (source.choiceSelections?.[name]) choiceSelections[field.name] = source.choiceSelections[name];
      continue;
    }
    if (field.valueSource === "grading") continue;
    const rows = value.map(row => {
      if (!row || typeof row !== "object" || Array.isArray(row)) throw mappingError(name);
      const mapped = {};
      for (const [key, cell] of Object.entries(row)) {
        if (!meaningful(cell)) continue;
        const oldColumn = oldField.fields?.find(column => column.name === key);
        const column = oldColumn && findTarget(oldColumn, field.fields ?? []);
        if (!column) {
          if (authored(oldColumn)) throw mappingError(`${name}.${key}`);
          continue;
        }
        if (Object.hasOwn(mapped, column.name)) throw mappingError(`${name}.${key}`);
        if (authored(oldColumn) && (column.valueSource === "template" || column.locked &&
          !["program", "course", "grading", "calendar"].includes(column.valueSource))) throw mappingError(`${name}.${key}`);
        mapped[column.name] = cell;
      }
      return mapped;
    });
    contents[field.name] = rows;
    const programColumns = (field.fields ?? []).filter(column => column.valueSource === "program" ||
      field.valueSource === "program" && ["program_outcomes", "program_indicators"].includes(column.binding));
    if (!programColumns.length || !rows.length) continue;
    if (field.outcomeLayout === "stacked_cell") {
      if (rows.length !== 1 || oldField.outcomeLayout !== "stacked_cell") throw mappingError(name);
      rowIdentities[field.name] = ["stacked"];
      continue;
    }
    if (oldField.outcomeLayout === "stacked_cell") throw mappingError(name);
    const anchor = programColumns.find(column => column.binding === "program_outcomes");
    const oldIds = source.standardsSnapshot?.rowIdentities?.[name] ?? [];
    rowIdentities[field.name] = rows.map((row, index) => {
      const outcome = matchOutcome(anchor ? row[anchor.name] : "", oldIds[index]);
      if (!outcome) throw mappingError(`${name} row ${index + 1}`);
      if (!selectedIds.includes(outcome.id)) selectedIds.push(outcome.id);
      return outcome.id;
    });
    if (new Set(rowIdentities[field.name]).size !== rows.length) throw mappingError(name);
  }
  return {
    contents, selectedProgramOutcomeIds: selectedIds, choiceSelections,
    snapshot: { ...source.standardsSnapshot, programId: context.programId, rowIdentities },
  };
}

module.exports = { prepareRepositoryStandards };
