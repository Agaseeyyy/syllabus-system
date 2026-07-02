function isPlainObject(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function reconcileExtractedStructureWithLockedFields(
  structure,
  lockedFieldsRaw,
) {
  if (!structure || typeof structure !== "object" || Array.isArray(structure)) {
    return {
      structure,
      lockedFields: isPlainObject(lockedFieldsRaw)
        ? { ...lockedFieldsRaw }
        : {},
    };
  }

  const lockedFields = isPlainObject(lockedFieldsRaw)
    ? { ...lockedFieldsRaw }
    : {};

  const merged = JSON.parse(JSON.stringify(structure));
  const variables = merged.variables ?? [];
  const loops = merged.loops ?? [];

  const variableNames = new Set(variables.map((v) => v?.name).filter(Boolean));

  const loopFieldNamesByLoop = new Map();
  for (const loop of loops) {
    if (!loop?.name) continue;
    const names = new Set(
      (loop.fields ?? []).map((f) => f?.name).filter(Boolean),
    );
    loopFieldNamesByLoop.set(loop.name, names);
  }

  const pruned = {};

  for (const v of variables) {
    const key = v?.name;
    if (!key || !variableNames.has(key)) continue;
    const raw = lockedFields[key];
    if (typeof raw === "string") {
      v.locked = true;
      pruned[key] = raw;
    }
  }

  for (const loop of loops) {
    const loopName = loop?.name;
    if (!loopName) continue;
    const allowed = loopFieldNamesByLoop.get(loopName);
    if (!allowed?.size) continue;

    const rawLoop = lockedFields[loopName];
    const rows = Array.isArray(rawLoop) ? rawLoop : [];

    const sanitized = [];
    for (const row of rows) {
      if (!row || typeof row !== "object" || Array.isArray(row)) continue;
      const next = {};
      for (const fname of allowed) {
        if (Object.prototype.hasOwnProperty.call(row, fname)) {
          next[fname] = row[fname];
        }
      }
      if (Object.keys(next).length > 0) {
        sanitized.push(next);
      }
    }

    const fields = loop.fields ?? [];
    for (const field of fields) {
      const fname = field?.name;
      if (!fname) continue;
      field.locked = sanitized.some((row) =>
        Object.prototype.hasOwnProperty.call(row, fname),
      );
    }

    if (sanitized.length > 0) {
      pruned[loopName] = sanitized;
    }
  }

  return { structure: merged, lockedFields: pruned };
}

module.exports = {
  reconcileExtractedStructureWithLockedFields,
};
