const { cleanupLockedText } = require("./naming");

function hydrateLoopDefaults(result, semanticStructure) {
  const lockedByName = new Map(
    (result.lockedFields ?? []).map((field) => [field.name, field]),
  );

  for (const loop of result.loops ?? []) {
    const rows = defaultRowsForLoop(loop, semanticStructure, result.loops);
    if (rows.length === 0) continue;

    const fieldNames = new Set((loop.fields ?? []).map((field) => field.name));
    const hasAnyValue = rows.some((row) => rowHasAnyValue(row, fieldNames));
    if (!hasAnyValue) continue;

    lockedByName.set(loop.name, {
      name: loop.name,
      value: rows,
    });
  }

  result.lockedFields = Array.from(lockedByName.values());
}

function rowHasAnyValue(row, fieldNames) {
  for (const [key, value] of Object.entries(row ?? {})) {
    if (fieldNames.has(key) && String(value ?? "").trim()) {
      return true;
    }
  }
  return false;
}

function defaultRowsForLoop(loop, semanticStructure, allLoops = []) {
  if (loop.source?.tableBlockId) {
    return defaultRowsForTableLoop(loop, semanticStructure, allLoops);
  }
  return [];
}

function defaultRowsForTableLoop(loop, semanticStructure, allLoops = []) {
  const table = (semanticStructure.sections ?? []).find(
    (section) => section.blockId === loop.source.tableBlockId,
  );
  if (!Array.isArray(table?.fullRows)) return [];

  const startIndex = Number.isInteger(loop.source.templateRowIndex)
    ? loop.source.templateRowIndex
    : 0;

  const loopsPool = allLoops.length > 0 ? allLoops : (semanticStructure.loops ?? []);
  const allLoopsOnTable = loopsPool.filter(
    (l) => l.source?.tableBlockId === loop.source.tableBlockId && Number.isInteger(l.source?.templateRowIndex),
  );
  const nextLoopStarts = allLoopsOnTable
    .map((l) => l.source.templateRowIndex)
    .filter((idx) => idx > startIndex)
    .sort((a, b) => a - b);
  const detectedSubHeaderIndices = [];
  for (let i = startIndex + 1; i < table.fullRows.length; i++) {
    const row = table.fullRows[i];
    const firstCell = (row[0] || "").trim();
    const prevRow = table.fullRows[i - 1];
    const prevFirstCell = (prevRow[0] || "").trim();
    if (firstCell.length > 2 && prevFirstCell === "" && !firstCell.includes(":")) {
      detectedSubHeaderIndices.push(i);
    }
  }

  const boundaryCandidates = [
    ...nextLoopStarts,
    ...detectedSubHeaderIndices.filter((idx) => idx > startIndex),
  ].sort((a, b) => a - b);

  const endIndex =
    boundaryCandidates.length > 0 ? boundaryCandidates[0] : table.fullRows.length;

  return table.fullRows
    .slice(startIndex, endIndex)
    .map((row) => {
      const next = {};
      for (let fi = 0; fi < (loop.fields ?? []).length; fi++) {
        const field = loop.fields[fi];
        if (!field?.name || !Number.isInteger(field.cellIndex)) continue;
        const value = cleanupLockedText(row[field.cellIndex]);
        if (value) next[field.name] = value;
      }
      return next;
    })
    .filter((row) => Object.keys(row).length > 0);
}

module.exports = {
  hydrateLoopDefaults,
};
