function normalizeTemplateFieldKey(name) {
  return String(name ?? "")
    .toLowerCase()
    .replace(/[_\s-]/g, "");
}

function isCurriculumPoCoMatrixLoop(loop) {
  const loopKey = normalizeTemplateFieldKey(loop?.name);
  // Alignment matrices must never be classified as curriculum PO/CO matrices
  if (loopKey.includes("alignment")) return false;
  const fields = loop?.fields ?? [];
  const fieldKeys = new Set(fields.map((field) => normalizeTemplateFieldKey(field?.name)));

  // Name-based detection (old templates)
  const nameMatch = (loopKey.includes("curriculum") || loopKey.includes("framework")) &&
    fieldKeys.has("po") && fieldKeys.has("co");

  // Structure-based detection (new templates): 4-col matrix with protectedColIndices [0,2]
  // and data columns targeting outcome (col 1) and indicator (col 3)
  const protectedCols = Array.isArray(loop?.protectedColIndices) ? loop.protectedColIndices : [];
  const structMatch = protectedCols.length === 2 &&
    protectedCols.includes(0) && protectedCols.includes(2) &&
    fields.some(f => f.cellIndex === 1) &&
    fields.some(f => f.cellIndex === 3) &&
    (loopKey.includes("curriculum") || loopKey.includes("framework") || (fieldKeys.has("po") && fieldKeys.has("co")));

  return nameMatch || structMatch;
}

function isTableInstructionLoop(loop) {
  const loopKey = normalizeTemplateFieldKey(loop?.name);
  const fieldKeys = (loop?.fields ?? []).map((field) =>
    normalizeTemplateFieldKey(field?.name),
  );

  return (
    loopKey.includes("weekly") ||
    loopKey.includes("week") ||
    loopKey.includes("tlm") ||
    loopKey.includes("teachinglearning") ||
    (fieldKeys.some((name) => name === "week" || name === "duration") &&
      fieldKeys.some((name) => name.includes("topic") || name.includes("content")))
  );
}

function collapseCurriculumPoCoLoopRows(loop, rows) {
  if (!Array.isArray(rows) || rows.length <= 1) return rows;
  if (!isCurriculumPoCoMatrixLoop(loop)) return rows;

  const fieldNames = (loop.fields ?? [])
    .map((field) => field?.name)
    .filter(Boolean);
  const merged = Object.fromEntries(fieldNames.map((name) => [name, ""]));

  for (const fieldName of fieldNames) {
    const parts = rows
      .map((row) =>
        row && typeof row === "object" && !Array.isArray(row)
          ? String(row[fieldName] ?? "").trim()
          : "",
      )
      .filter(Boolean);
    merged[fieldName] = [...new Set(parts)].join("\n\n");
  }

  return [merged];
}

function normalizeCurriculumPoCoContents(contents, structure) {
  if (!contents || typeof contents !== "object" || Array.isArray(contents)) {
    return contents;
  }

  const next = { ...contents };
  for (const loop of structure?.loops ?? []) {
    if (!Array.isArray(next[loop.name])) continue;

    next[loop.name] = next[loop.name].map((row) => {
      if (!row || typeof row !== "object") return row;
      const copy = { ...row };
      for (const [key, val] of Object.entries(copy)) {
        if (Array.isArray(val)) {
          copy[key] = val
            .map((item) =>
              typeof item === "object"
                ? item.name ?? item.text ?? item.label ?? String(item)
                : String(item),
            )
            .filter(Boolean)
            .join("\n\n");
        }
      }
      return copy;
    });

    if (isCurriculumPoCoMatrixLoop(loop)) {
      const protectedCols = Array.isArray(loop?.protectedColIndices) ? loop.protectedColIndices : [];
      // New-style matrix loops (4-col, protectedColIndices set) have explicit 24 rows — don't collapse
      if (protectedCols.length === 0) {
        next[loop.name] = collapseCurriculumPoCoLoopRows(loop, next[loop.name]);
      }
    }
  }

  return next;
}

function withLoopRenderingMetadata(loop) {
  if (!loop || typeof loop !== "object") return loop;

  if (loop.source?.tableBlockId) {
    const rowIndex = loop.source.templateRowIndex;
    const styleRowIndices = Number.isInteger(rowIndex)
      ? [rowIndex, rowIndex + 1]
      : undefined;
    const rowMode =
      loop.rendering?.rowMode ??
      (Number(loop.maxRows) <= 1 && Number(loop.minRows) <= 1 ? "single" : "repeat");

    return {
      ...loop,
      rendering: {
        ...(loop.rendering ?? {}),
        rowMode,
        styleRowIndices,
      },
    };
  }

  return loop;
}

function withStructureRenderingMetadata(structure) {
  if (!structure || typeof structure !== "object") return structure;
  return {
    ...structure,
    loops: (structure.loops ?? []).map(withLoopRenderingMetadata),
  };
}

module.exports = {
  collapseCurriculumPoCoLoopRows,
  isCurriculumPoCoMatrixLoop,
  isTableInstructionLoop,
  normalizeCurriculumPoCoContents,
  withLoopRenderingMetadata,
  withStructureRenderingMetadata,
};
