"use strict";

// Author-residue pass. A compiled template must not carry a word the fill
// cannot replace, so anything the classification left unbound is removed rather
// than shipped as the previous author's text. Rev 2's extra signatory pages are
// the case this exists for: they sit below the sign-off grid, separated by page
// breaks, so no grid, loop or region ever claims them.
//
// Removal is by body element index, not by the extractor's p_N id: the p_N
// counter also counts textbox paragraphs while the builder's snapshot does not,
// so the two id spaces disagree on any document with a textbox.

const { numberedOutlineHeadingBody } = require("./sections");
const { TABULAR_MAX_BODY_GAP, TABULAR_MIN_CELLS } = require("../../docx/tabular");

function claimedIndices(sections, result) {
  const order = new Map(sections.map((s, i) => [s.blockId, i]));
  const claimed = new Set();
  const claimRange = (fromId, toId) => {
    const start = order.get(fromId);
    if (start == null) return;
    const end = toId == null ? start : order.get(toId);
    for (let i = start; i <= (end == null ? start : Math.max(start, end)); i += 1) claimed.add(i);
  };

  for (const item of [...(result.variables ?? []), ...(result.lockedFields ?? [])]) {
    claimRange(item.source?.blockId, item.source?.endBlockId);
  }
  for (const loop of result.loops ?? []) {
    claimRange(loop.source?.tableBlockId ?? loop.source?.blockId);
  }
  for (const region of result.replaceableRegions ?? []) {
    claimRange(region.startBlockId ?? region.blockId, region.endBlockId);
  }
  for (const block of result.removeBlocks ?? []) {
    claimRange(typeof block === "string" ? block : block?.blockId);
  }
  return claimed;
}

// Chrome spreads outward from claimed content through geometrically identical
// neighbours: Rev 2's cover is "SYLLABUS" / "IN" / the bound course title / the
// bound term, one centred stack at one indent, and only two of those lines are
// variables. A residue line is one that reaches nothing claimed.
function markChrome(sections, claimed) {
  const isChrome = new Set();
  const byBodyIndex = new Map();
  sections.forEach((section, i) => {
    if (section.type === "paragraph" && Number.isInteger(section.bodyIndex)) {
      byBodyIndex.set(section.bodyIndex, { section, i });
    }
  });
  const geometryOf = (s) => `${Number(s.indLeft) || 0}|${s.align ?? ""}`;

  let grew = true;
  while (grew) {
    grew = false;
    sections.forEach((section, i) => {
      if (section.type !== "paragraph" || claimed.has(i) || isChrome.has(i)) return;
      if (!Number.isInteger(section.bodyIndex)) return;
      for (let delta = -TABULAR_MAX_BODY_GAP; delta <= TABULAR_MAX_BODY_GAP; delta += 1) {
        if (delta === 0) continue;
        const neighbour = byBodyIndex.get(section.bodyIndex + delta);
        if (!neighbour) continue;
        if (!claimed.has(neighbour.i) && !isChrome.has(neighbour.i)) continue;
        if (geometryOf(neighbour.section) !== geometryOf(section)) continue;
        isChrome.add(i);
        grew = true;
        return;
      }
    });
  }
  return isChrome;
}

function collectResidualParagraphs(result, semanticStructure) {
  const sections = semanticStructure?.sections ?? [];
  if (!sections.length) return [];

  const claimed = claimedIndices(sections, result);
  const chrome = markChrome(sections, claimed);
  const drawingHosts = new Set(sections.filter((section) => section.inShape).map((section) => section.position));

  return sections.filter((section, i) => {
    if (section.type !== "paragraph" || claimed.has(i) || chrome.has(i)) return false;
    if (!Number.isInteger(section.bodyIndex)) return false;
    if (drawingHosts.has(section.bodyIndex)) return false;
    if (!String(section.fullText ?? section.text ?? "").trim()) return false;
    // A section title and a row of a tab-built grid are both shape the analysis
    // reads deliberately: "I. Course information" is chrome, and Rev 4's lone
    // "Prepared: / Reviewed: / Approved:" label line is a grid row with no
    // neighbour to group with.
    if ((section.tabCellCount ?? 0) >= TABULAR_MIN_CELLS) return false;
    return numberedOutlineHeadingBody(String(section.fullText ?? section.text ?? "").trim()) == null;
  });
}

// The blank lines that spaced a removed tail apart belong to it: once their text
// is gone they leave an empty page at the end of the document (Rev 2's sign-off
// block previewed as a blank "Page 4 of 4"). Collapsed only past the last body
// element that survives with content, so blanks between two kept sections are
// never touched. Which indices are whitespace-only paragraphs is the extractor's
// fact to state - it walks every body child while the section list carries only
// the ones with text - so a structure extracted before it started stating them
// simply collapses nothing.
function collectTrailingBlanks(residual, semanticStructure) {
  const blankList = semanticStructure?.blankBodyIndices;
  const bodyElementCount = semanticStructure?.bodyElementCount;
  if (!Array.isArray(blankList) || !Number.isInteger(bodyElementCount)) return [];

  const isBlank = new Set(blankList.filter(Number.isInteger));
  for (const section of semanticStructure.sections ?? []) {
    if (section.inShape) isBlank.delete(section.position);
  }
  const removed = new Set(residual.map((section) => section.bodyIndex));
  let lastKept = -1;
  for (let index = 0; index < bodyElementCount; index += 1) {
    if (!isBlank.has(index) && !removed.has(index)) lastKept = index;
  }
  if (lastKept < 0) return [];

  const blanks = [];
  for (let index = lastKept + 1; index < bodyElementCount; index += 1) {
    if (isBlank.has(index)) blanks.push(index);
  }
  return blanks;
}

function stripResidualAuthorContent(result, semanticStructure) {
  const residual = collectResidualParagraphs(result, semanticStructure);
  if (!residual.length) return result;

  result.removeBodyIndices = [
    ...new Set([
      ...(Array.isArray(result.removeBodyIndices) ? result.removeBodyIndices : []),
      ...residual.map((section) => section.bodyIndex),
      ...collectTrailingBlanks(residual, semanticStructure),
    ]),
  ].sort((a, b) => a - b);
  return result;
}

module.exports = { stripResidualAuthorContent, collectResidualParagraphs };
