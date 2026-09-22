/**
 * Makes uploaded DOCX tables render correctly in OnlyOffice. Layer 1 invariants run
 * on every upload. Layer 2 moves a table into the column beside a side panel.
 * A side panel is a tall graphic pinned to the page; a paragraph-anchored one and a
 * grid that spans the text body are not candidates. See the two guards in planLayer2.
 * The pass also materializes label-header tab grids into real tables (./label-grid),
 * so an authored-with-tabs signature block rides the same editable-cell lane as a
 * real one.
 *
 * Geometry comes from the Document Builder object model (./layout-probe) and goes back
 * through it (./layout-apply); nothing here reads OOXML. The plan itself is pure so the
 * guards stay testable without the engine.
 */
const fs = require("fs/promises");
const path = require("path");

const { readLayoutFacts } = require("./layout-probe");
const { applyLayoutEdits } = require("./layout-apply");
const { planLabelGridEdits } = require("./label-grid");

const SIDEBAR_MIN_HEIGHT_TWIPS = 4000; // ~7cm: tall enough to collide with flow tables
const SIDEBAR_CLEAR_GAP_TWIPS = 120;
const SIDEBAR_CLEAR_SLACK_TWIPS = 200;
const MIN_ROOM_TO_SHIFT_TWIPS = 2000;
// A grid authored this close to the text width is a full-width block, not a
// right-column block that drifted left.
const FULL_WIDTH_SLACK_TWIPS = 240;
// Vertical positions taken relative to these are fixed to the page, so the
// graphic is standing page furniture. "paragraph" is not: see the sidebar filter.
const PAGE_ANCHORED_VERTICAL_MODES = new Set(["page", "margin"]);
const COLUMN_RELATIVE_HORIZONTAL_MODES = new Set(["column", "margin"]);

function roundWidths(columnWidths, factor) {
  return columnWidths.map((width) => Math.max(1, Math.round(width * factor)));
}

/** Tall page-pinned graphics behind the text, which flow can collide with. */
function findSidebars(facts) {
  const sidebars = [];
  for (const drawing of facts.drawings) {
    if (!drawing.behindDoc) continue;
    if (!COLUMN_RELATIVE_HORIZONTAL_MODES.has(drawing.horizontalRelativeFrom)) continue;
    if (!PAGE_ANCHORED_VERTICAL_MODES.has(drawing.verticalRelativeFrom)) continue;
    // A paragraph-anchored graphic travels with the paragraph that carries it, so
    // which band of the layout it covers is a rendering result this pass cannot
    // see: the first table after its anchor may be several pages down. Only a
    // panel pinned to the page is reliably beside the flow that follows it.
    if (drawing.heightTwips < SIDEBAR_MIN_HEIGHT_TWIPS) continue;
    sidebars.push({
      anchorIndex: drawing.anchorIndex,
      left: drawing.leftTwips,
      right: drawing.leftTwips + drawing.widthTwips,
      consumed: false,
    });
  }
  return sidebars;
}

/** Flow that starts inside a page-pinned panel's band and is not already clear of it. */
function collidesWithSidebar(table, sidebar) {
  return (
    table.indentTwips < sidebar.right - SIDEBAR_CLEAR_SLACK_TWIPS &&
    table.indentTwips < sidebar.left + sidebar.right
  );
}

/**
 * A grid authored to span the text body was never meant to sit beside a panel, and
 * moving it would shrink it to whatever is left. The overlap there is the author's
 * layout, not a broken table.
 */
function fillsTextBody(table, bodyWidth) {
  return table.gridSumTwips > 0 && table.indentTwips + table.gridSumTwips + FULL_WIDTH_SLACK_TWIPS >= bodyWidth;
}

/**
 * Rules for a single table: un-float, an explicit width, a fixed layout, and nothing
 * that overflows the text body. `atIndent` lets Layer 2 reuse the same width maths for
 * the position the table is about to occupy, instead of planning two widths and
 * merging them.
 */
function planLayer1(table, bodyWidth, atIndent = table.indentTwips) {
  const edit = { tableIndex: table.index, fixedLayout: true };
  if (table.floating) {
    edit.unfloat = true;
    // Centered floats keep centering through table justification once the anchor goes.
    if (table.floatCentered && !table.justify) edit.justify = "center";
  }
  if (table.gridSumTwips > 0) {
    const available = bodyWidth - atIndent;
    if (table.gridSumTwips > available) {
      edit.columnWidthsTwips = roundWidths(table.columnWidthsTwips, available / table.gridSumTwips);
      edit.widthTwips = available;
    } else {
      edit.widthTwips = table.gridSumTwips;
    }
  }
  if (atIndent !== table.indentTwips) edit.indentTwips = atIndent;
  return edit;
}

/**
 * Layer 2 moves only the first table after a panel's anchor. Later tables at x=0
 * sit on other pages, so they are not overlaps.
 */
function planLayer2(table, sidebars, bodyWidth) {
  for (const sidebar of sidebars) {
    if (sidebar.consumed || sidebar.firstTableIndex !== table.index) continue;
    if (!collidesWithSidebar(table, sidebar) || fillsTextBody(table, bodyWidth)) continue;
    const newIndent = sidebar.right + SIDEBAR_CLEAR_GAP_TWIPS;
    if (bodyWidth - newIndent < MIN_ROOM_TO_SHIFT_TWIPS) return null;
    sidebar.consumed = true;
    return planLayer1(table, bodyWidth, newIndent);
  }
  return null;
}

/** False when every planned property already matches the table as it stands. */
function isRealChange(planned, table) {
  if (planned.unfloat || planned.justify) return true;
  if (typeof planned.indentTwips === "number" && planned.indentTwips !== table.indentTwips) return true;
  if (typeof planned.widthTwips === "number" && planned.widthTwips !== table.widthTwips) return true;
  if (planned.fixedLayout && !table.hasFixedLayout) return true;
  if (
    planned.columnWidthsTwips &&
    planned.columnWidthsTwips.join(",") !== table.columnWidthsTwips.join(",")
  ) {
    return true;
  }
  return false;
}

/** The first flow table after a sidebar's anchor is Layer 2's only candidate. */
function bindSidebarCandidates(sidebars, tables) {
  for (const sidebar of sidebars) {
    const first = tables.find((table) => table.bodyIndex > sidebar.anchorIndex) ?? null;
    sidebar.firstTableIndex = first ? first.index : null;
  }
}

function withIndexes(facts) {
  return facts.tables.map((table, index) => ({ ...table, index }));
}

function summarize(facts, tables, sidebars) {
  const bodyWidth = facts.bodyWidthTwips;
  const violations = { floatingTables: [], autoWidthTables: [], oversizedTables: [], sidebarOverlaps: [] };
  for (const table of tables) {
    if (table.floating) violations.floatingTables.push({ table: table.index });
    if (table.widthType === "auto" && table.gridSumTwips > 0) violations.autoWidthTables.push({ table: table.index });
    if (table.gridSumTwips > 0 && table.indentTwips + table.gridSumTwips > bodyWidth) {
      violations.oversizedTables.push({ table: table.index, indent: table.indentTwips, width: table.gridSumTwips, limit: bodyWidth });
    }
  }
  for (const sidebar of sidebars) {
    const candidate = tables.find((table) => table.index === sidebar.firstTableIndex);
    if (candidate && collidesWithSidebar(candidate, sidebar) && !fillsTextBody(candidate, bodyWidth)) {
      violations.sidebarOverlaps.push({
        drawingSpan: [sidebar.left, sidebar.right],
        table: candidate.index,
        tableIndent: candidate.indentTwips,
      });
    }
  }
  const issueCount = Object.values(violations).reduce((sum, list) => sum + list.length, 0);
  return { bodyWidthTwips: bodyWidth, tables: tables.length, violations, needsAutoFix: issueCount > 0 };
}

/**
 * Turns layout facts into the smallest set of edits that satisfies both layers,
 * skipping anything already correct so a second pass changes nothing.
 */
function planLayoutEdits(facts, { applyOverlapFix = true } = {}) {
  const tables = withIndexes(facts);
  const sidebars = findSidebars(facts);
  bindSidebarCandidates(sidebars, tables);
  const bodyWidth = facts.bodyWidthTwips;

  const edits = [];
  for (const table of tables) {
    const layer2 = applyOverlapFix ? planLayer2(table, sidebars, bodyWidth) : null;
    const planned = layer2 ?? planLayer1(table, bodyWidth);
    if (isRealChange(planned, table)) edits.push(planned);
  }

  return { edits, report: summarize(facts, tables, sidebars) };
}

/**
 * Normalizes a stored template file. Fixes table layout, moves overlapping tables,
 * and materializes label-header tab grids into real tables (./label-grid). Returns
 * changed=false without touching the engine's output when the file already satisfies
 * every pass.
 */
async function normalizeDocxFile(filePath, { applyOverlapFix = true } = {}) {
  const facts = await readLayoutFacts(filePath);
  const { edits, report } = planLayoutEdits(facts, { applyOverlapFix });
  const gridEdits = planLabelGridEdits(facts);
  const allEdits = [...edits, ...gridEdits];
  if (!allEdits.length) return { changed: false, report };

  const stagingPath = `${filePath}.${process.pid}.normalizing${path.extname(filePath)}`;
  try {
    await applyLayoutEdits(filePath, stagingPath, allEdits);
    await fs.rename(stagingPath, filePath);
  } catch (err) {
    await fs.unlink(stagingPath).catch(() => {});
    throw err;
  }
  return { changed: true, report, edits: allEdits };
}

module.exports = {
  findSidebars,
  planLayer1,
  planLayer2,
  planLayoutEdits,
  normalizeDocxFile,
};
