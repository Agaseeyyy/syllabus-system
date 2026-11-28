"use strict";

// The topic-level citation binding contract: one versioned, serializable
// mapping per learning-plan row that records which source supports which
// required component on which evidence basis. Built by the citation planner,
// carried through proposal metadata, validated at apply, materialized as the
// server-owned `_referenceMapping` on accepted rows, and shown in review.
//
// This module is the single definition of "supported": a component is covered
// only by an explicit assignment edge to validated evidence — never by
// retrieval membership, similarity score, or a whole-topic shortcut.

const { createHash } = require("node:crypto");
const {
  CITATION_MAPPING_VERSION, CITATION_POLICY_VERSION, RowCitationMappingSchema: RowMappingSchema,
  CitationEvidenceBasisSchema, CitationDecisionMethodSchema, CitationRowStatusSchema,
  CitationComponentStatusSchema,
} = require("@syllabus-system/shared");
const { joinReferenceLines } = require("./citation-matching");

// Bump when evidence classification, selection or rendering policy changes.
// Previews and proposals from an older policy are never served as new-policy
// results (plan §H).

// Evidence basis: where the support came from. Deliberately separate from
// source identity — a title names a topic explicitly; it does not prove what
// unseen chapters contain (plan §B).
const EVIDENCE_BASES = CitationEvidenceBasisSchema.options;

// How the component maps to the evidence span (plan §E): a direct phrase
// match is deterministic; a context-preserving synonym or semantic judgment
// is an explicitly recorded model judgment, never presented as a guarantee.
const DECISION_METHODS = CitationDecisionMethodSchema.options;

// Row-level outcome states. Distinct because they need distinct handling:
// provider failure / missing decomposition / exhausted budget must never
// become "supported", and "partial" must not hide behind a row label.
const ROW_STATUSES = CitationRowStatusSchema.options;

const COMPONENT_STATUSES = CitationComponentStatusSchema.options;

/**
 * sha256 fingerprint over a JSON-stable projection.
 * @param {unknown} value
 * @returns {string}
 */
function fingerprint(value) {
  return createHash("sha256").update(JSON.stringify(value ?? null)).digest("hex").slice(0, 24);
}

/** Stable bibliographic identity fingerprint: exact identifiers only. */
function sourceIdentityFingerprint({ bookId, citationId, title, isbn10 = null, isbn13 = null, sourceUrl = null }) {
  return fingerprint({ bookId, citationId, title: String(title ?? "").toLowerCase(), isbn10, isbn13, sourceUrl });
}

function catalogSourceFingerprint(book) {
  return fingerprint([book.id, book.title, book.subtitle ?? null, book.isbn10 ?? null, book.isbn13 ?? null,
    book.publishYear ?? null, book.publisher ?? null, book.sourceUrls ?? [], book.sourceTags ?? [],
    book.description ?? null, book.rawData ?? null,
    (book.authors ?? []).map(author => typeof author === "string" ? author : author.name).sort()]);
}

function courseContextFingerprint(subject) {
  return fingerprint([subject?.title || null, subject?.code || subject?.courseCode || null, subject?.description || null]);
}

/** sha256 over the rendered weekly citation cell text. */
function citationCellHash(cellText) {
  return createHash("sha256").update(String(cellText ?? "")).digest("hex").slice(0, 24);
}

/** A v6 per-unit gap carries the authored unit id; an ordinary gap does not. */
function isUnitGap(gap) {
  return Boolean(gap?.unitId);
}

/**
 * Aggregate joint coverage from assignment edges: a component is covered only
 * when at least one supported assignment names it. Different sources may
 * cover different components (plan §E); one source never inherits another's
 * support. A per-unit gap is not an uncovered component, but it does make the
 * row incomplete: `complete` requires both every component and every required
 * unit to be covered.
 * @param {object} mapping - a validated row mapping
 * @returns {{covered: string[], uncovered: string[], unitGaps: object[], complete: boolean}}
 */
function aggregateCoverage(mapping) {
  const covered = new Set();
  for (const assignment of mapping.assignments ?? []) covered.add(assignment.componentId);
  const required = new Set();
  for (const topic of mapping.topics ?? []) {
    for (const component of topic.components ?? []) required.add(component.id);
  }
  const uncovered = [...required].filter(id => !covered.has(id));
  const unitGaps = (mapping.gaps ?? []).filter(isUnitGap);
  return { covered: [...required].filter(id => covered.has(id)), uncovered, unitGaps,
    complete: uncovered.length === 0 && required.size > 0 && unitGaps.length === 0 };
}

/**
 * Row status from coverage, with one precedence used by planning and every
 * gap-rebuild path: no gaps is the only `complete`; existing assignments make
 * the row `partial` (even when a surviving unit gap is `unavailable`);
 * `unavailable`/`unsupported` describe a row with no assignments at all.
 * @param {{gaps?: object[], assignments?: object[]}} mapping
 * @returns {"complete"|"partial"|"unsupported"|"unavailable"}
 */
function rowStatusFromCoverage({ gaps = [], assignments = [] } = {}) {
  if (!gaps.length) return "complete";
  if (assignments.length) return "partial";
  return gaps.some(gap => gap.status === "unavailable") ? "unavailable" : "unsupported";
}

/**
 * The invariant the whole contract exists to enforce: a mapping may only be
 * labeled `complete` when every required component of every topic has a
 * supported assignment edge to evidence that exists in the mapping and is
 * declared for a source that exists in the mapping. No incomplete matrix can
 * be called complete. Throws on violation.
 * @param {object} mapping
 */
function assertMappingInvariants(mapping) {
  const sources = new Map((mapping.sources ?? []).map(source => [source.sourceId, source]));
  const evidence = new Map((mapping.evidence ?? []).map(item => [item.evidenceId, item]));
  const components = new Map(mapping.topics.flatMap(topic => topic.components.map(component => [component.id, component])));
  if (new Set(mapping.topics.map(topic => topic.id)).size !== mapping.topics.length) throw new Error("duplicate topic id");
  if (components.size !== mapping.topics.reduce((count, topic) => count + topic.components.length, 0)) throw new Error("duplicate component id");
  if (sources.size !== mapping.sources.length || evidence.size !== mapping.evidence.length) throw new Error("duplicate source or evidence id");
  if (mapping.policyVersion !== CITATION_POLICY_VERSION) throw new Error("stale citation policy");
  if ((mapping.contractVersion >= 3 && !mapping.sourceMembership) || (mapping.contractVersion === 2 && mapping.sourceMembership === "weekly")) {
    throw new Error("citation mapping has no versioned source membership contract");
  }
  for (const assignment of mapping.assignments ?? []) {
    if (!components.has(assignment.componentId)) throw new Error(`assignment references unknown component ${assignment.componentId}`);
    const source = sources.get(assignment.sourceId);
    if (!source) throw new Error(`assignment references unknown source ${assignment.sourceId}`);
    if (source.role !== "credited") throw new Error(`assignment references non-credited source ${assignment.sourceId}`);
    const item = evidence.get(assignment.evidenceId);
    if (!item) throw new Error(`assignment references unknown evidence ${assignment.evidenceId}`);
    if (item.sourceId !== assignment.sourceId) throw new Error(`evidence ${assignment.evidenceId} belongs to ${item.sourceId}, not ${assignment.sourceId}`);
    if (item.basis !== assignment.basis) throw new Error(`assignment basis ${assignment.basis} does not match evidence basis ${item.basis}`);
    if (source.kind !== "web" && item.basis === "web_record") throw new Error("web evidence cannot establish catalog-book coverage");
    if (source.kind === "web" && assignment.method !== "semantic_judgment") throw new Error("non-book support requires a contextual content assessment");
    if (!assignment.quote || !item.text.includes(assignment.quote)) {
      throw new Error(`assignment quote is not contained in its evidence text`);
    }
    if (["unidentified_text", "catalog_subject"].includes(item.basis)) throw new Error("discovery-only evidence cannot authorize coverage");
    if (assignment.basis === "catalog_title" && !assignment.quote) {
      throw new Error(`title-based support must record the actual title span`);
    }
  }
  // Suitability is a separate claim from coverage, so it is anchored separately:
  // a reviewed verdict must carry the exact retained excerpt it was judged on,
  // from a basis that can describe a book at all. It never appears in
  // `assignments`, never satisfies a component, and never changes `status`,
  // which is computed from assignment edges alone.
  const suitabilityKeys = new Set();
  const creditedPairs = new Set((mapping.assignments ?? []).map(edge => `${edge.sourceId}\u0000${edge.componentId}`));
  for (const reading of mapping.suitableReadings ?? []) {
    if (!reading.sourceId || !reading.identityFingerprint) throw new Error("suitable reading has no source identity");
    if (!components.has(reading.componentId)) throw new Error(`suitable reading references unknown component ${reading.componentId}`);
    if (reading.phrase !== components.get(reading.componentId).phrase) throw new Error("suitable reading names a different requirement");
    const pairKey = `${reading.sourceId}\u0000${reading.componentId}`;
    if (suitabilityKeys.has(pairKey)) throw new Error(`source ${reading.sourceId} has two suitability verdicts for one component`);
    if (creditedPairs.has(pairKey)) throw new Error("a source cannot be both credited and merely suitable for one component");
    suitabilityKeys.add(pairKey);
    if (reading.verdict === "unavailable") {
      if (reading.evidence) throw new Error("an unavailable verdict cannot carry an evidence anchor");
      continue;
    }
    if (!["catalog_title", "catalog_contents", "catalog_description", "identified_page"].includes(reading.evidence?.basis)) {
      throw new Error("a reviewed suitability verdict has no anchored catalog evidence");
    }
    if (reading.evidence.contentHash.length < 8) throw new Error("a reviewed suitability verdict has no evidence hash");
  }
  // An unresolved classification never exempts required content: a conflict is
  // recorded on the side that keeps the lesson searchable.
  for (const topic of mapping.topics ?? []) {
    if (topic.purposeSource === "conflict" && topic.purpose !== "academic_instruction") {
      throw new Error("a conflicting content classification silently exempted a topic");
    }
  }
  const { uncovered, covered, complete } = aggregateCoverage(mapping);
  // v6: required authored units may add a per-unit gap on a COVERED component.
  // Whole-component gaps keep the original exactly-one-per-uncovered-component
  // rule; a unit gap never substitutes for one, never duplicates another, and
  // can never coexist with a whole-component gap on the same component.
  const requiredUnits = new Map();
  for (const topic of mapping.topics ?? []) {
    if (!Array.isArray(topic.requiredUnits)) continue;
    const byId = new Map();
    for (const unit of topic.requiredUnits) {
      if (byId.has(unit.id)) throw new Error("duplicate required unit id");
      byId.set(unit.id, unit);
    }
    for (const component of topic.components ?? []) requiredUnits.set(component.id, byId);
  }
  const componentGaps = mapping.gaps.filter(gap => !isUnitGap(gap));
  const unitGaps = mapping.gaps.filter(isUnitGap);
  const gapIds = new Set(componentGaps.map(gap => gap.componentId));
  if (gapIds.size !== componentGaps.length || gapIds.size !== uncovered.length || uncovered.some(id => !gapIds.has(id))) throw new Error("gaps do not match uncovered components");
  for (const gap of componentGaps) {
    if (gap.status === "supported" || gap.phrase !== components.get(gap.componentId)?.phrase) throw new Error("invalid component gap");
  }
  const coveredIds = new Set(covered);
  const unitGapKeys = new Set();
  for (const gap of unitGaps) {
    const unit = requiredUnits.get(gap.componentId)?.get(gap.unitId);
    if (!unit) throw new Error(`unit gap references unknown required unit ${gap.unitId}`);
    if (!coveredIds.has(gap.componentId)) throw new Error("unit gap is not allowed on an uncovered component");
    if (gap.phrase !== unit.text) throw new Error("unit gap phrase does not match its required unit");
    if (gap.status === "supported") throw new Error("invalid unit gap");
    const key = `${gap.componentId}\u0000${gap.unitId}`;
    if (unitGapKeys.has(key)) throw new Error("duplicate unit gap");
    unitGapKeys.add(key);
    if (gapIds.has(gap.componentId)) throw new Error("a component cannot carry both a whole-component gap and a unit gap");
  }
  if (unitGaps.length && mapping.status !== "partial") throw new Error("a mapping with an uncited required unit must be partial");
  for (const source of sources.values()) {
    if (source.kind === "web") {
      const { isVerifiedWebRecord, webRecordFingerprint, matchesWebCitation } = require("./web-reference-tools");
      if (mapping.contractVersion < 4 || !isVerifiedWebRecord(source.record) || source.sourceId !== source.record.refId ||
        source.citationId !== source.record.refId || source.title !== source.record.title || source.identityFingerprint !== webRecordFingerprint(source.record)) {
        throw new Error("selected non-book source has no verified snapshot identity");
      }
      const citation = mapping.renderedCitations[mapping.sources.indexOf(source)];
      if (!matchesWebCitation(citation, source.record)) throw new Error("non-book citation differs from its verified page");
      const pageEvidence = mapping.evidence.filter(item => item.sourceId === source.sourceId);
      if (!pageEvidence.length || pageEvidence.some(item => item.basis !== "web_record" || item.contentHash !== source.record.contentHash ||
        item.text !== source.record.content.replace(/\s+/g, " ").trim() || item.locator !== source.record.url)) throw new Error("non-book support differs from its retained page content");
    } else if (source.sourceId !== source.bookId || !source.citationId) throw new Error("selected source has no exact catalog identity");
    if (mapping.sourceMembership !== "weekly" && !source.inBibliography) throw new Error("selected source has no bibliography membership");
    if (source.role === "credited" && !mapping.assignments.some(edge => edge.sourceId === source.sourceId)) throw new Error("credited source has no assignment");
    if (source.role === "general_reading") {
      const assessment = source.generalReadingAssessment;
      const item = evidence.get(assessment?.evidenceId);
      if (!mapping.citationPolicy?.generalReadingTitles?.some(title => title.trim().toLowerCase() === source.title.trim().toLowerCase())) throw new Error("general reading was not explicitly designated");
      if (!mapping.courseContextHash || !assessment || item?.sourceId !== source.sourceId || !["catalog_title", "catalog_description"].includes(item.basis) || !item.text.includes(assessment.quote)) throw new Error("general reading has no anchored course-suitability assessment");
    } else if (source.generalReadingAssessment) throw new Error("credited source carries a general-reading assessment");
  }
  if (mapping.renderedCitations.length !== sources.size || mapping.renderedCitations.some(citation => !citation.trim())) throw new Error("rendered citations do not match selected sources");
  if (citationCellHash(mapping.renderedCell ?? joinReferenceLines(mapping.renderedCitations)) !== mapping.citationCellHash) throw new Error("rendered citation hash mismatch");
  if (complete && mapping.status !== "complete") throw new Error("mapping covers every component but is not labeled complete");
  if (!complete && mapping.status === "complete") throw new Error("incomplete coverage matrix cannot be labeled complete");
  if (mapping.status === "complete" && uncovered.length > 0) throw new Error("complete mapping carries uncovered components");
  if (mapping.status === "partial" && uncovered.length === 0 && unitGaps.length === 0) throw new Error("partial mapping has no uncovered components");
  if (mapping.status === "partial" && !mapping.assignments.length) throw new Error("partial mapping has no supported components");
  if ((mapping.status === "unsupported" || mapping.status === "unavailable") && (mapping.assignments ?? []).length > 0) {
    throw new Error(`${mapping.status} mapping carries supported assignments`);
  }
}

/**
 * Validate a mapping (parse + invariants). Returns { ok, mapping?, error? }.
 * The same validator serves proposal creation and apply — one enforcement
 * boundary, not another independent verifier (plan §G).
 * @param {unknown} candidate
 */
function validateRowMapping(candidate) {
  const parsed = RowMappingSchema.safeParse(candidate);
  if (!parsed.success) {
    return { ok: false, error: `invalid row mapping: ${parsed.error.issues.slice(0, 3).map(issue => `${issue.path.join(".")}: ${issue.message}`).join("; ")}` };
  }
  try {
    assertMappingInvariants(parsed.data);
  } catch (error) {
    return { ok: false, error: error.message };
  }
  return { ok: true, mapping: parsed.data };
}

/**
 * Derive the legacy per-row review shape the existing UI reads
 * (metadata.referenceReview) FROM the mapping, so there are never two
 * meanings of topic coverage in the review payload (plan §H keeps the full
 * weekly citation list and adds the matrix separately).
 * @param {object} mapping - validated row mapping
 * @returns {object} legacy ReferenceReview-like record
 */
function reviewFromMapping(mapping) {
  const anchor = mapping.sources.find(source => source.role === "credited");
  const evidenceItem = mapping.assignments.length
    ? mapping.evidence.find(item => item.evidenceId === mapping.assignments[0].evidenceId) ?? null
    : null;
  return {
    rowIndex: mapping.rowIndex,
    status: "needs_review",
    evidenceStatus: mapping.assignments.length ? "candidate" : "unavailable",
    advisoryVerdict: mapping.status === "complete" ? "supported" : mapping.assignments.length ? "partial" : "unsupported",
    ...(anchor ? { bookTitle: anchor.title } : {}),
    ...(evidenceItem ? { chunkExcerpt: String(evidenceItem.text).slice(0, 400) } : {}),
    uncoveredSubtopics: mapping.gaps.map(gap => gap.phrase),
    citationMappingVersion: mapping.contractVersion,
    rowStatus: mapping.status,
    // Distinct from coverage: what a reviewed source is good to claim.
    ...(mapping.suitableReadings?.length ? { suitableReadings: mapping.suitableReadings } : {}),
    ...(mapping.repairRound ? { repairRound: mapping.repairRound } : {}),
  };
}

module.exports = {
  CITATION_MAPPING_VERSION,
  CITATION_POLICY_VERSION,
  EVIDENCE_BASES,
  DECISION_METHODS,
  ROW_STATUSES,
  COMPONENT_STATUSES,
  RowMappingSchema,
  fingerprint,
  sourceIdentityFingerprint,
  catalogSourceFingerprint,
  courseContextFingerprint,
  citationCellHash,
  isUnitGap,
  aggregateCoverage,
  rowStatusFromCoverage,
  assertMappingInvariants,
  validateRowMapping,
  reviewFromMapping,
};
