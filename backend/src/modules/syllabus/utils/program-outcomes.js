"use strict";

// Resolve the program outcomes (POs) for a syllabus draft created from a
// repository entry or a fresh createDraft. Preference: caller selections
// first, then the source repository entry's selections. When any selection
// exists, return the matching available POs in selection order. When the
// chosen list is empty, return it as-is so the stored value stays empty
// rather than becoming all available POs. Unknown or falsy ids drop out
// silently. Duplicate selections are kept in order: deduplication is a
// product decision, not a refactor.
function resolveSelectedProgramOutcomes(dataSelections, sourceSelections, availablePOs) {
  const chosen = dataSelections ?? sourceSelections ?? [];
  const selectedIds = new Set(
    chosen
      .map((po) => (typeof po === "string" ? po : po?.id))
      .filter(Boolean),
  );

  if (selectedIds.size === 0) {
    return chosen;
  }

  const availableMap = new Map(
    (availablePOs ?? []).map((po) => [po.id, po]),
  );
  // A template without a PO catalog cannot validate selections. Filtering
  // against an empty map would silently drop every source PO, so the source
  // selections pass through as-is instead.
  if (availableMap.size === 0) {
    return chosen;
  }
  return chosen
    .map((po) => availableMap.get(typeof po === "string" ? po : po?.id))
    .filter(Boolean);
}

// Match a source syllabus's stored POs onto a (possibly different) template's
// PO catalog. Ids only line up when both sides share a template, so matching
// falls back to the outcome text: exact containment first, then token overlap
// on words longer than 3 chars (same heuristics reconcileImportedProgramOutcomes
// uses for imported documents). POs with no catalog counterpart drop out.
function matchSourcePosToCatalog(sourceSelections, availablePOs) {
  const chosen = sourceSelections ?? [];
  if (chosen.length === 0 || !availablePOs || availablePOs.length === 0) return [];

  const normalize = (str) =>
    String(str ?? "")
      .toLowerCase()
      .replace(/^po\s*\d+\s*[:.)-]?/i, "")
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  const byId = new Map(availablePOs.map((po) => [po.id, po]));
  const matched = [];
  const seen = new Set();
  for (const po of chosen) {
    const text = typeof po === "string" ? "" : String(po?.text ?? "");
    const id = typeof po === "string" ? po : po?.id;
    let hit = id ? byId.get(id) : undefined;
    if (!hit && text) {
      const norm = normalize(text);
      if (norm) {
        hit = availablePOs.find((a) => {
          const aNorm = normalize(a.text);
          if (!aNorm) return false;
          if (aNorm.includes(norm) || norm.includes(aNorm)) return true;
          const aTokens = new Set(aNorm.split(" ").filter((w) => w.length > 3));
          const tokens = norm.split(" ").filter((w) => w.length > 3);
          if (tokens.length === 0 || aTokens.size === 0) return false;
          let overlap = 0;
          for (const t of tokens) if (aTokens.has(t)) overlap += 1;
          return overlap / Math.min(tokens.length, aTokens.size) >= 0.45;
        });
      }
    }
    if (hit && !seen.has(hit.id)) {
      seen.add(hit.id);
      matched.push(hit);
    }
  }
  return matched;
}

module.exports = { resolveSelectedProgramOutcomes, matchSourcePosToCatalog };
