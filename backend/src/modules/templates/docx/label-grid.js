/**
 * Plans materialization of label-header tab grids into real borderless tables,
 * as part of upload normalization (see ./docx-normalizer.js). A signature block
 * authored as tab-aligned paragraphs — a row of pure labels like "Prepared:"
 * over rows of names and titles — is replaced by a 2-row table: the label row
 * on top, one value cell per column folding every row below it. The compile
 * and fill lanes give a whole-cell editable field (multi-paragraph seed, line
 * breaks, extra signatories) only to real cells, never to a synthetic grid,
 * where each row's segment is edited in place.
 *
 * Grouping reuses groupTabularParagraphs from ./tabular.js so the analysis and
 * this planner can never disagree on where a grid starts and ends. The pure
 * label rules below are ports of the sandbox twins in
 * builder/scripts/compile-slots.script.js (sandbox scripts cannot share
 * modules — keep both in step).
 */
const { groupTabularParagraphs } = require("./tabular");

const CELL_SEPARATORS = ":;-\u2013\u2014";

/** Port of cellValueOffset in builder/scripts/compile-slots.script.js. */
function cellValueOffset(text) {
  let i = 0;
  while (i < text.length && /\s/.test(text.charAt(i))) i += 1;
  let j = i;
  while (j < text.length && CELL_SEPARATORS.includes(text.charAt(j))) j += 1;
  if (j > i) {
    let k = j;
    while (k < text.length && /\s/.test(text.charAt(k))) k += 1;
    if (k > j && k < text.length) return k;
  }
  return i;
}

/** Port of isLabelCellText in builder/scripts/compile-slots.script.js. */
function isPureLabelCell(text) {
  let i = 0;
  while (i < text.length && /\s/.test(text.charAt(i))) i += 1;
  if (cellValueOffset(text) > i) return false;
  let end = text.length;
  while (end > i && /\s/.test(text.charAt(end - 1))) end -= 1;
  return end > i && CELL_SEPARATORS.includes(text.charAt(end - 1));
}

function toSections(bodyParagraphs) {
  return bodyParagraphs.map((row) => ({
    type: "paragraph",
    blockId: `probe_p_${row.bodyIndex}`,
    position: row.bodyIndex,
    bodyIndex: row.bodyIndex,
    indLeft: row.indLeft ?? 0,
    numbered: Boolean(row.numbered),
    text: row.text ?? "",
    tabCells: row.tabCells,
    tabCellFormats: row.tabCellFormats,
  }));
}

/**
 * A cell's authored content as runs. tabCellFormats runs arrive already clipped
 * to their tab segment by the probe (builder/scripts/probe-layout.script.js).
 * Overflow merged from a continuation paragraph is not in the row's runs — it
 * belongs to a separate paragraph the grouping consumed — so it is appended as
 * plain text, which is how ./tabular.js merges it into the cell text.
 */
function trimEdgeRuns(runs) {
  while (runs.length && runs[0].text.trim() === "") runs.shift();
  while (runs.length && runs[runs.length - 1].text.trim() === "") runs.pop();
  if (runs.length) {
    runs[0] = { ...runs[0], text: runs[0].text.replace(/^\s+/, "") };
    const last = runs.length - 1;
    runs[last] = { ...runs[last], text: runs[last].text.replace(/\s+$/, "") };
  }
  return runs;
}

function cellFromProbe(fmt, overflowText) {
  const runs = [];
  for (const run of fmt?.runs ?? []) {
    if (run.text) {
      const out = { text: run.text, bold: Boolean(run.bold), italic: Boolean(run.italic) };
      // Effective size/family from the probe: fresh table cells otherwise
      // render at the builder's table defaults, smaller than the source row.
      if (typeof run.size === "number" && run.size > 0) out.size = run.size;
      if (typeof run.family === "string" && run.family !== "") out.family = run.family;
      runs.push(out);
    }
  }
  const overflow = String(overflowText ?? "").trim();
  if (overflow) {
    runs.push(runs.length
      ? { text: ` ${overflow}`, bold: false, italic: false }
      : { text: overflow, bold: false, italic: false });
  }
  trimEdgeRuns(runs);
  const text = runs.map((run) => run.text).join("");
  if (text.trim() === "") return null;
  return { align: fmt?.align || "left", runs };
}

function overflowByCell(continuations, probeRows) {
  const byCell = new Map();
  for (const cont of continuations ?? []) {
    const text = probeRows.get(cont.bodyIndex)?.text ?? "";
    byCell.set(cont.cellIndex, (byCell.get(cont.cellIndex) ?? "") + (byCell.has(cont.cellIndex) ? " " : "") + text.trim());
  }
  return byCell;
}

/**
 * One edit per grid whose first row is pure labels in every column. Rows 1..N
 * fold into the value cell under their label, each folded row a separate
 * paragraph — the shape rev 4's invisible signature table already authors as.
 */
function planLabelGridEdits(facts) {
  const bodyParagraphs = facts?.bodyParagraphs;
  if (!Array.isArray(bodyParagraphs) || !bodyParagraphs.length) return [];
  const probeRows = new Map(bodyParagraphs.map((row) => [row.bodyIndex, row]));
  const grouped = groupTabularParagraphs(toSections(bodyParagraphs));
  const bodyWidth = facts.bodyWidthTwips ?? 0;

  const edits = [];
  for (const grid of grouped) {
    if (!grid.synthetic || grid.rows < 2 || grid.cols < 2) continue;
    if (!grid.fullRows[0].every(isPureLabelCell)) continue;

    // tabular.js merges a continuation into its row's last cell, which can be
    // the label row; fold it wherever the grouping put it.
    const continuations = grid.sourceChildContinuations.map((row) => overflowByCell(row, probeRows));
    const labelRow = [];
    for (let c = 0; c < grid.cols; c += 1) {
      const cell = cellFromProbe(grid.cellFormats[0]?.[c], continuations[0].get(c));
      labelRow.push({ paragraphs: cell ? [cell] : [] });
    }
    const valueRow = [];
    for (let c = 0; c < grid.cols; c += 1) {
      const paragraphs = [];
      for (let r = 1; r < grid.rows; r += 1) {
        const cell = cellFromProbe(grid.cellFormats[r]?.[c], continuations[r].get(c));
        if (cell) paragraphs.push(cell);
      }
      valueRow.push({ paragraphs });
    }

    const removeBodyIndices = [
      ...grid.sourceChildBodyIndices,
      ...grid.sourceChildContinuations.flat().map((cont) => cont.bodyIndex),
    ].sort((a, b) => b - a);

    edits.push({
      kind: "materializeLabelGrid",
      anchorBodyIndex: grid.bodyIndex,
      removeBodyIndices,
      colWidthTwips: bodyWidth > 0 ? Math.floor(bodyWidth / grid.cols) : 0,
      cells: [labelRow, valueRow],
    });
  }
  return edits;
}

module.exports = {
  isPureLabelCell,
  planLabelGridEdits,
};
