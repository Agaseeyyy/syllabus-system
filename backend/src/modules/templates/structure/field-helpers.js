const { isManagedField } = require("./value-sources");
const { isEditableAutofillField } = require("@syllabus-system/shared");
const { AppError } = require("../../../shared/utils/AppError");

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

function consolidatePreparedSignatoryFields(record, semanticStructure) {
  if (!record || !Array.isArray(record.variables)) return record;

  const tablePreparedFields = record.variables.filter((field) =>
    field?.binding === "sign_off" && field.name === "prepared_by" &&
    Number.isInteger(field.source?.rowIndex) && Number.isInteger(field.source?.cellIndex));
  if (tablePreparedFields.length > 1) {
    throw new AppError("Multiple Prepared By table fields were found. Retry template analysis.", 502);
  }
  const sectionsById = new Map((semanticStructure?.sections ?? []).map((section) => [section.blockId, section]));
  const markedPreparedFields = record.variables.filter((field) => field?.source?.signatoryRole === "prepared");
  const groupIds = new Set(markedPreparedFields.map((field) => field.source.signatoryGroupId).filter(Boolean));
  if (groupIds.size > 1) {
    throw new AppError("Prepared-signatory paragraphs belong to multiple groups and cannot share one Prepared By field. Retry template analysis.", 502);
  }
  if (markedPreparedFields.some((field) => field.binding !== "sign_off")) {
    throw new AppError("A prepared-signatory anchor has an invalid binding. Retry template analysis.", 502);
  }
  const markedTableFields = markedPreparedFields.filter((field) =>
    Number.isInteger(field.source?.rowIndex) && Number.isInteger(field.source?.cellIndex) &&
    sectionsById.get(field.source.blockId)?.type === "table");
  let prepared = tablePreparedFields[0] ?? null;
  if (!prepared) {
    const markedParagraphFields = markedPreparedFields.filter((field) => !Number.isInteger(field.source?.rowIndex) &&
      !Number.isInteger(field.source?.cellIndex));
    if (markedParagraphFields.length > 0) {
      for (const field of markedParagraphFields) {
        const section = sectionsById.get(field.source.blockId);
        if (section?.type !== "paragraph" || !Number.isInteger(section.bodyIndex)) {
          throw new AppError(`Prepared-signatory anchor '${field.name}' is not an exact paragraph anchor. Retry template analysis.`, 502);
        }
      }
      prepared = [...markedParagraphFields].sort((left, right) =>
        sectionsById.get(left.source.blockId).bodyIndex - sectionsById.get(right.source.blockId).bodyIndex,
      )[0];
    } else if (markedTableFields.length > 0) {
      prepared = [...markedTableFields].sort((left, right) =>
        (sectionsById.get(left.source.blockId).bodyIndex ?? 0) - (sectionsById.get(right.source.blockId).bodyIndex ?? 0) ||
        left.source.rowIndex - right.source.rowIndex || left.source.cellIndex - right.source.cellIndex,
      )[0];
    } else if (!markedPreparedFields.length) {
      return record;
    } else {
      const field = markedPreparedFields[0];
      throw new AppError(`Prepared-signatory anchor '${field.name}' is not an exact paragraph or table-cell anchor. Retry template analysis.`, 502);
    }
  }

  const originalPreparedName = prepared.name;

  const cleanupFields = [];
  const removedCleanupFields = [];
  const cleanupTableSources = [];
  for (const field of record.variables) {
    if (field === prepared || field.binding !== "sign_off") continue;
    const source = field.source ?? {};
    const section = sectionsById.get(source.blockId);
    const signatureContext = /\bsignatures?\b|\bsignatories?\b/i.test(
      `${field.sectionTitle ?? ""} ${source.sectionTitle ?? ""} ${section?.sectionTitle ?? ""}`,
    );
    const isParagraph = !Number.isInteger(source.rowIndex) &&
      !Number.isInteger(source.cellIndex) && section?.type === "paragraph";

    if (source.signatoryRole === "prepared") {
      if (record.variables.some((candidate) => {
        if (candidate === field || candidate === prepared || candidate.source?.blockId !== source.blockId) return false;
        if (Number.isInteger(source.rowIndex) && Number.isInteger(source.cellIndex)) {
          return candidate.source?.rowIndex === source.rowIndex && candidate.source?.cellIndex === source.cellIndex;
        }
        return !Number.isInteger(candidate.source?.rowIndex);
      })) {
        throw new AppError(`Prepared-signatory anchor '${field.name}' shares a paragraph with another mapped field. Retry template analysis.`, 502);
      }
      if (isParagraph && Number.isInteger(section?.bodyIndex)) {
        cleanupFields.push({ field, bodyIndex: section.bodyIndex });
        removedCleanupFields.push(field);
      } else if (Number.isInteger(source.rowIndex) && Number.isInteger(source.cellIndex) && section?.type === "table") {
        const cleanupSource = { ...source };
        delete cleanupSource.signatoryRole;
        cleanupTableSources.push(cleanupSource);
        removedCleanupFields.push(field);
      } else {
        throw new AppError(`Prepared-signatory anchor '${field.name}' is not an exact paragraph or table-cell anchor. Retry template analysis.`, 502);
      }
    } else if (source.signatoryRole === "other") {
      field.sectionTitle = "Signatures";
      field.source = { ...source, sectionTitle: "Signatures" };
    } else if (signatureContext) {
      throw new AppError(`Could not determine the role of signature paragraph '${field.name}'. Retry template analysis.`, 502);
    }
  }

  prepared.name = "prepared_by";
  prepared.label = "Prepared By";
  prepared.binding = "sign_off";
  prepared.valueSource = "user";
  prepared.locked = false;
  prepared.required = false;
  prepared.richText = true;
  prepared.source = {
    ...prepared.source,
    sectionTitle: "Signatures",
    ...(cleanupTableSources.length > 0
      ? { preparedContinuationSources: cleanupTableSources }
      : {}),
  };
  delete prepared.value;
  delete prepared.exampleContent;

  const removedNames = new Set([originalPreparedName, prepared.name, ...removedCleanupFields.map((field) => field.name)]);
  const variables = record.variables.filter((field) => !removedCleanupFields.includes(field));
  const lockedFields = clearPreparedLockedFields(record.lockedFields, removedNames);

  record.variables = variables;
  record.removeBodyIndices = [...new Set([
    ...(record.removeBodyIndices ?? []),
    ...cleanupFields.map(({ bodyIndex }) => bodyIndex),
  ])].sort((left, right) => left - right);
  if (lockedFields !== undefined) record.lockedFields = lockedFields;
  return record;
}

function clearPreparedLockedFields(lockedFields, fieldNames) {
  if (Array.isArray(lockedFields)) {
    return lockedFields.filter((field) => !fieldNames.has(field?.name));
  }
  if (!lockedFields || typeof lockedFields !== "object") return lockedFields;
  return Object.fromEntries(Object.entries(lockedFields).filter(([name]) => !fieldNames.has(name)));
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
  consolidatePreparedSignatoryFields,
};
