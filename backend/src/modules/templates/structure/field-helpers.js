const { isManagedField } = require("./value-sources");
const { isEditableAutofillField } = require("@syllabus-system/shared");

function isTemplateControlField(name) {
  return String(name ?? "").startsWith("show_");
}

function getEditableContentFields(fields = []) {
  return fields.filter(
    (field) => (isEditableAutofillField(field) || !field.locked && !isManagedField(field)) && field.valueSource !== "template" && !isTemplateControlField(field.name),
  );
}

function collapsePreparedSignatoryFields(record) {
  if (!record || !Array.isArray(record.variables)) return record;

  const fieldsByCell = new Map();
  for (const variable of record.variables) {
    const source = variable?.source ?? {};
    if (
      variable?.binding !== "sign_off" ||
      !source.blockId ||
      !Number.isInteger(source.rowIndex) ||
      !Number.isInteger(source.cellIndex)
    ) continue;

    const key = `${source.blockId}:${source.rowIndex}:${source.cellIndex}`;
    const fields = fieldsByCell.get(key) ?? [];
    fields.push(variable);
    fieldsByCell.set(key, fields);
  }

  const replacements = new Map();
  const removed = new Set();
  const collapsedGroups = [];
  for (const fields of fieldsByCell.values()) {
    const prepared = fields.find((field) =>
      field.name === "prepared_by" || /^(?:prepared|prepared by)\s*:?$/i.test(field.label?.trim() ?? ""),
    );
    if (!prepared) continue;

    const orderedFields = [...fields].sort((left, right) => {
      const leftIndex = left.source?.paragraphIndex;
      const rightIndex = right.source?.paragraphIndex;
      const leftOrder = Number.isInteger(leftIndex) ? leftIndex : Infinity;
      const rightOrder = Number.isInteger(rightIndex) ? rightIndex : Infinity;
      return leftOrder - rightOrder;
    });
    const source = { ...prepared.source };
    delete source.paragraphIndex;

    const examples = [...new Set(orderedFields
      .map((field) => field.exampleContent?.trim())
      .filter(Boolean))];
    const fieldValues = [...new Set(orderedFields
      .map((field) => typeof field.value === "string" ? field.value.trim() : "")
      .filter(Boolean))];
    const mergedValue = fieldValues.join("\n");
    const mergedExample = examples.join("\n");
    const canonicalName = orderedFields.length === 1 ? prepared.name : "prepared_by";
    replacements.set(prepared, {
      ...prepared,
      name: canonicalName,
      source,
      ...(fieldValues.length > 0 && (fieldValues.length > 1 || !String(prepared.value ?? "").trim())
        ? { value: mergedValue }
        : {}),
      ...(examples.length > 0 && (examples.length > 1 || !String(prepared.exampleContent ?? "").trim())
        ? { exampleContent: mergedExample }
        : {}),
    });
    for (const field of orderedFields) {
      if (field !== prepared) removed.add(field);
    }
    collapsedGroups.push({ prepared, canonicalName, fields: orderedFields });
  }

  if (collapsedGroups.length === 0) return record;

  const variables = record.variables
    .filter((variable) => !removed.has(variable))
    .map((variable) => replacements.get(variable) ?? variable);
  // Keep signature cards in the same physical cell order as the document.
  const signatoryFields = variables.filter((field) =>
    ["sign_off", "program_chair_name", "dean_name"].includes(field.binding));
  signatoryFields.sort((left, right) =>
    (left.source?.rowIndex ?? 0) - (right.source?.rowIndex ?? 0) ||
    (left.source?.cellIndex ?? 0) - (right.source?.cellIndex ?? 0));
  let signatoryIndex = 0;
  for (let index = 0; index < variables.length; index++) {
    if (signatoryFields.includes(variables[index])) variables[index] = signatoryFields[signatoryIndex++];
  }
  const lockedFields = collapsePreparedLockedValues(record.lockedFields, collapsedGroups);

  return {
    ...record,
    variables,
    ...(lockedFields === undefined ? {} : { lockedFields }),
  };
}

function collapsePreparedLockedValues(lockedFields, groups) {
  if (!lockedFields || typeof lockedFields !== "object") return lockedFields;

  const isArray = Array.isArray(lockedFields);
  const values = isArray
    ? new Map(lockedFields.filter((entry) => entry?.name).map((entry) => [entry.name, entry]))
    : new Map(Object.entries(lockedFields));

  for (const { prepared, canonicalName = prepared.name, fields } of groups) {
    const parts = [...new Set(fields
      .map((field) => {
        const entry = values.get(field.name);
        return String(
          entry && typeof entry === "object" && "value" in entry
            ? entry.value ?? field.value ?? ""
            : entry ?? field.value ?? "",
        ).trim();
      })
      .filter(Boolean))];

    for (const field of fields) {
      if (field !== prepared || field.name !== canonicalName) values.delete(field.name);
    }
    if (parts.length > 0) {
      const existing = values.get(canonicalName);
      const mergedValue = parts.join("\n");
      values.set(canonicalName, isArray
        ? { ...(existing && typeof existing === "object" ? existing : {}), name: canonicalName, value: mergedValue }
        : existing && typeof existing === "object" && "value" in existing
          ? { ...existing, value: mergedValue }
          : mergedValue);
    }
  }

  return isArray ? [...values.values()] : Object.fromEntries(values);
}

module.exports = {
  getEditableContentFields,
  isTemplateControlField,
  collapsePreparedSignatoryFields,
};
