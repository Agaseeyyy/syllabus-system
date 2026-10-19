function isCurriculumPoCoMatrixLoop(loop) {
  return loop?.outcomeLayout === "stacked_cell" || (loop?.semantic?.role ?? loop?.semanticRole) === "curriculum_matrix";
}

function isTableInstructionLoop(loop) {
  return (loop?.semantic?.role ?? loop?.semanticRole) === "learning_plan";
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
  isCurriculumPoCoMatrixLoop,
  isTableInstructionLoop,
  normalizeCurriculumPoCoContents,
  withStructureRenderingMetadata,
};
