const TABULAR_MIN_CELLS = 2;
const TABULAR_MIN_ROWS = 2;
const TABULAR_MAX_BODY_GAP = 2;

const SYNTHETIC_TABLE_PREFIX = "stbl_";
const PHYSICAL_TABLE_PREFIX = "tbl_";

// Synthetic grids get their own id namespace: builder/html-parse.js maps a
// table blockId onto the physical table snapshot by trailing number, so a
// synthetic block reusing tbl_N would silently retarget a real table.
function isSyntheticTableBlockId(blockId) {
  return String(blockId ?? "").startsWith(SYNTHETIC_TABLE_PREFIX);
}

// True for both a real <w:tbl> and a tab-built grid, so the stages that route
// on table shape see one and the other alike.
function isTableLikeBlockId(blockId) {
  const id = String(blockId ?? "");
  return id.startsWith(PHYSICAL_TABLE_PREFIX) || id.startsWith(SYNTHETIC_TABLE_PREFIX);
}

// A paragraph is a row of a tab-built grid when its runs hold at least two
// non-blank tab-delimited segments: one tab jump separates a label from its
// value, and zero tabs is ordinary prose.
// A list marker followed by prose is not a grid. Numbered metadata can still
// be a grid when its label and value occupy separate tab segments.
function isTabularParagraph(section) {
  return (
    Boolean(section) &&
    section.type === "paragraph" &&
    !section.inShape &&
    !section.groupedInTable &&
    Array.isArray(section.tabCells) &&
    section.tabCells.length >= TABULAR_MIN_CELLS &&
    !(section.list?.markerLength && section.tabCells.length === TABULAR_MIN_CELLS) &&
    !/^(?:\d+(?:\.\d+)*[.)]?|[•●○▪▫‣⁃])$/.test(String(section.tabCells[0]).trim()) &&
    Number.isInteger(section.bodyIndex)
  );
}

// A word-processor paragraph has no wrapping: when a value does not fit the
// line the author types the overflow as the next paragraph, indented deeper
// than the row so it hangs under its column. Rev 2's course-information rows
// do exactly that, which is why the grid looks complete but leaves a stranded
// e-mail underneath. Recognised from geometry alone - adjacency, no numbering
// of its own, and a deeper indent than the row it continues.
function isRowContinuation(row, section) {
  return (
    Boolean(row) &&
    Boolean(section) &&
    section.type === "paragraph" &&
    !section.inShape &&
    !isTabularParagraph(section) &&
    section.bodyIndex === row.bodyIndex + (row.continuationCells?.length ?? 0) + 1 &&
    !section.numbered &&
    Number(section.indLeft) > Number(row.indLeft)
  );
}

function buildSyntheticTable(group, syntheticIndex) {
  const blockId = `${SYNTHETIC_TABLE_PREFIX}${syntheticIndex}`;
  const cols = group.reduce((widest, row) => Math.max(widest, row.tabCells.length), 0);
  const fullRows = group.map((row) => {
    const cells = row.tabCells.slice();
    while (cells.length < cols) cells.push("");
    return cells;
  });

  return {
    id: blockId,
    blockId,
    type: "table",
    synthetic: true,
    rows: group.length,
    cols,
    headerRowIndex: -1,
    headerTexts: fullRows[0].slice(),
    cellPreview: fullRows.slice(0, 5),
    fullRows,
    cellFormats: group.map((row) => row.tabCellFormats ?? []),
    sourceChildBlockIds: group.map((row) => row.blockId),
    sourceChildBodyIndices: group.map((row) => row.bodyIndex),
    sourceChildNumberingOffsets: group.map((row) => row.numbered && row.list?.markerLength ? 1 : 0),
    // Per row, the wrapped-off paragraphs merged into a cell above: { bodyIndex,
    // cellIndex }. The fill that rewrites that cell deletes them, because the
    // cell's whole authored content - overflow included - is being replaced.
    sourceChildContinuations: group.map((row) => row.continuationCells ?? []),
    repeatable: false,
    position: group[0].position,
    bodyIndex: group[0].bodyIndex,
  };
}

/**
 * Groups runs of tab-separated paragraphs into table-shaped sections, so the
 * stages that only ever look at tables (form/metadata pass, signature test,
 * cell-pointer repair) can see a grid the author built with tabs instead of a
 * borderless <w:tbl>. Groups are synthetic addresses: nothing is rewritten in
 * the document, and fills resolve them back to per-cell paragraph edits. The
 * member paragraphs leave the list, so a grid row is never also seen as a
 * standalone paragraph by the stages that derive sections from it. A row's
 * wrapped-off overflow is merged into its cell rather than left behind.
 */
function groupTabularParagraphs(sections) {
  const grouped = [];
  const run = [];
  let syntheticIndex = 0;

  const flush = () => {
    if (run.length >= TABULAR_MIN_ROWS) {
      syntheticIndex += 1;
      const table = buildSyntheticTable(run, syntheticIndex);
      for (const row of run) row.groupedInTable = table.blockId;
      grouped.push(table);
    } else {
      grouped.push(...run);
    }
    run.length = 0;
  };

  for (const section of sections) {
    if (isTabularParagraph(section)) {
      const previous = run[run.length - 1];
      // Whitespace-only paragraphs are never emitted, so a gap of two in body
      // index means nothing but a blank line sits between the two rows.
      if (previous && section.bodyIndex - previous.bodyIndex > TABULAR_MAX_BODY_GAP) {
        flush();
      }
      run.push(section);
      continue;
    }

    const lastRow = run[run.length - 1];
    if (lastRow && isRowContinuation(lastRow, section)) {
      const cellIndex = lastRow.tabCells.length - 1;
      const overflow = String(section.fullText ?? section.text ?? "").trim();
      lastRow.tabCells[cellIndex] = `${lastRow.tabCells[cellIndex] ?? ""} ${overflow}`.trim();
      (lastRow.continuationCells ??= []).push({ bodyIndex: section.bodyIndex, cellIndex });
      continue;
    }

    flush();
    grouped.push(section);
  }
  flush();

  return grouped;
}

module.exports = {
  groupTabularParagraphs,
  isSyntheticTableBlockId,
  isTableLikeBlockId,
  TABULAR_MIN_CELLS,
  TABULAR_MAX_BODY_GAP,
};
