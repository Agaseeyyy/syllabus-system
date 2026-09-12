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
  return chosen
    .map((po) => availableMap.get(typeof po === "string" ? po : po?.id))
    .filter(Boolean);
}

module.exports = { resolveSelectedProgramOutcomes };
