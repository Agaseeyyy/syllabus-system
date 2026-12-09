"use strict";

// Transport for the AI annotation pass, next to the existing `sdgMappings`.
//
// A proposal group carries only the mappings that belong to its own
// targetSection, plus a compact count so a summary can report the pass without
// walking the arrays. A pass that produced nothing (model failure, kill switch,
// nothing worth marking) contributes NO key at all: "stored nothing" and
// "stored zero" stay distinguishable in the persisted group metadata.

function annotationMetadataFor(mappings, section) {
  const owned = (Array.isArray(mappings) ? mappings : []).filter(mapping => mapping?.section === section);
  if (owned.length === 0) return {};
  const annotationCount = owned.reduce((total, mapping) => total + (mapping.annotations?.length ?? 0), 0);
  return annotationCount > 0 ? { annotationMappings: owned, annotationCount } : {};
}

module.exports = { annotationMetadataFor };
