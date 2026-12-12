"use strict";

// Validate only the effective selected state. No semantic calls or network
// access belong in apply; current catalog reads use the caller's transaction.
const { AppError } = require("../../../shared/utils/AppError");
const { learningPlanColumnRoles, allowsIndependentWeeklySources } = require("../../templates");
const { topicSnapshotHash, buildTopicRequirements } = require("./plan-topics");
const { validateRowMapping, citationCellHash, catalogSourceFingerprint, courseContextFingerprint } = require("./topic-citation-bindings");
const { citationLinesFromReferenceText, extractCatalogLinkId, updateBibliographyText } = require("./citation-matching");
const { bookMeetsCitationPolicy } = require("./citation-policy");

function materializeCitationState(contents, groups, structure, baselineContents = {}, courseSubject = null, options = {}) {
  const entries = [...(structure?.variables ?? []), ...(structure?.loops ?? [])];
  const bibliographyEntries = entries.filter(entry => entry.resourceContent !== "tools" &&
    (entry.semantic?.role === "references" || ["references", "mixed"].includes(entry.resourceContent)));
  const bibliography = bibliographyEntries
    .flatMap(entry => typeof contents[entry.name] === "string" ? citationLinesFromReferenceText(contents[entry.name]) : []);
  // Lines that were already in the saved draft must survive a declined-topic
  // cascade — only the proposal's *new* bibliography entries are withdrawn.
  const baselineBibliography = new Set(bibliographyEntries
    .flatMap(entry => typeof baselineContents[entry.name] === "string" ? citationLinesFromReferenceText(baselineContents[entry.name]) : []));
  const ids = new Set(bibliography.map(extractCatalogLinkId).filter(Boolean));
  const independentWeeklySources = allowsIndependentWeeklySources(structure);
  const installed = [];
  const droppedLines = new Set();
  const conflict = reason => { throw new AppError(`Citation selection is stale or incomplete (${reason}). Accept the matching topics, citations and bibliography together, or regenerate the suggestion. Your saved content has not changed.`, 409); };
  for (const entry of entries) {
    const sectionGroups = (groups ?? []).filter(group => group.targetSection === entry.name);
    if (!sectionGroups.length) continue;
    if (entry?.semantic?.role !== "learning_plan") continue;
    const { topicField, referencesField, careWeekField } = learningPlanColumnRoles(entry);
    if (!topicField || !referencesField || !Array.isArray(contents[entry.name])) continue;
    const rowIds = contents[entry.name].map(row => row._rowId).filter(Boolean);
    if (new Set(rowIds).size !== rowIds.length) conflict("duplicate row identities");
    const mappings = sectionGroups.flatMap(group => group.metadata?.referenceMapping ?? []);
    const formattingOnly = sectionGroups.every(group => group.authorization?.mode === "document_operations" &&
      group.authorization.operations?.every(operation => ["format_text", "set_list"].includes(operation.kind)));
    for (const [index, row] of contents[entry.name].entries()) {
      const previousRows = baselineContents[entry.name] ?? [];
      const previous = row._rowId ? previousRows.find(previous => previous._rowId === row._rowId) ?? (!previousRows[index]?._rowId ? previousRows[index] : undefined) : previousRows[index];
      const cell = String(row[referencesField] ?? "");
      const citationChanged = cell !== String(previous?.[referencesField] ?? "");
      const mapping = mappings.find(mapping => mapping.rowId === row._rowId) ?? mappings.find(mapping => mapping.rowIndex === index);
      // Topic-only edits may keep the instructor's existing citations, but
      // their old coverage claim must be invalidated, never silently reused.
      if (!mapping) {
        const requirement = buildTopicRequirements([structuredClone(row)], { topicField, careWeekField })[0];
        if (!formattingOnly && ["instructional", "assessment"].includes(requirement?.classification) && citationChanged && cell.trim()) conflict("new citations have no current binding");
        continue;
      }
      const validated = validateRowMapping(mapping);
      if (!validated.ok) conflict(validated.error);
      const planned = validated.mapping;
      if (planned.sourceMembership === "weekly" && !independentWeeklySources) conflict("template no longer permits independent weekly sources");
      const cellMatches = citationCellHash(cell) === planned.citationCellHash;
      if (!cellMatches) {
        if (citationChanged && cell.trim()) conflict("selected citation cell differs from its binding");
        continue;
      }
      if (!citationChanged && topicSnapshotHash(row[topicField]) !== planned.topicHash) continue;
      // A field-level rejection leaves the topic at its BASELINE value while
      // the accepted citation cell still carries the proposal's binding. That
      // pair is not a valid joint acceptance: the citation was assessed against
      // the proposed topic, not the one the instructor kept. Drop both the
      // citation and its new bibliography line together (the guard's own
      // "accept together" contract). §121 extends the same atomic withdrawal
      // to INTERNAL staleness: the row topic the proposal itself ships can
      // disagree with the mapping it stores (a topic rewritten after planning
      // — Week-1 orientation / standards-managed values). That is the
      // proposal's defect, not the instructor's decision, so it is dropped
      // through this same channel instead of a 409. A topic edited to a THIRD
      // value (neither baseline nor the proposal's own row) remains a genuine
      // divergence and still conflicts below.
      const topicHash = topicSnapshotHash(row[topicField]);
      const proposalRows = Array.isArray(options.proposalRows?.[entry.name]) ? options.proposalRows[entry.name] : null;
      const proposalRow = proposalRows
        ? proposalRows.find(candidate => row._rowId && candidate?._rowId === row._rowId) ?? proposalRows[index]
        : null;
      const proposalHash = proposalRow ? topicSnapshotHash(proposalRow[topicField]) : null;
      if (topicHash !== planned.topicHash && (topicHash === topicSnapshotHash(previous?.[topicField]) || topicHash === proposalHash)) {
        row[referencesField] = previous?.[referencesField] ?? "";
        delete row._referenceMapping;
        for (const citation of planned.renderedCitations ?? []) {
          if (bibliography.includes(citation) && !baselineBibliography.has(citation)) droppedLines.add(citation);
        }
        if (Array.isArray(options.dropped)) options.dropped.push({
          rowId: planned.rowId, rowIndex: index, topicField, citations: [...(planned.renderedCitations ?? [])],
        });
        continue;
      }
      if ((row._rowId ?? `legacy-row:${index}`) !== planned.rowId || topicField !== planned.topicField || topicHash !== planned.topicHash) conflict("selected topic differs from the cited topic");
      if (courseSubject && planned.courseContextHash !== courseContextFingerprint(courseSubject)) conflict("selected course context differs from the assessed context");
      for (const scope of planned.assessmentScope ?? []) {
        const scopedRow = contents[entry.name].find(candidate => candidate._rowId === scope.rowId);
        if (!scopedRow || contents[entry.name].indexOf(scopedRow) >= index || topicSnapshotHash(scopedRow[scope.topicField]) !== scope.topicHash || String(scopedRow[scope.weekField] ?? "") !== scope.weekText) conflict("assessment scope changed");
      }
      for (const [sourceIndex, source] of planned.sources.entries()) {
        const citation = planned.renderedCitations[sourceIndex];
        if (source.kind === "web") {
          const { isVerifiedWebRecord, webRecordFingerprint, normalizeWebCitationIdentity } = require("./web-reference-tools");
          // §106 — the planner's rendered web line may carry inline marks while
          // the group's authorized evidence stores the plain line. They are the
          // same verified source; compare by the web-only normalized identity.
          const retained = sectionGroups.flatMap(group => group.metadata?.referenceEvidence ?? [])
            .some(record => isVerifiedWebRecord(record) &&
              normalizeWebCitationIdentity(record.renderedCitation) === normalizeWebCitationIdentity(citation) &&
              webRecordFingerprint(record) === source.identityFingerprint);
          const prior = validateRowMapping(previous?._referenceMapping);
          const priorSource = prior.ok && prior.mapping.rowId === (previous._rowId ?? `legacy-row:${index}`) &&
            prior.mapping.topicField === topicField && citationCellHash(previous[referencesField]) === prior.mapping.citationCellHash
            ? prior.mapping.sources.find(item => item.kind === "web" && item.sourceId === source.sourceId) : undefined;
          if (!retained && priorSource?.identityFingerprint !== source.identityFingerprint) conflict("non-book source has no retained authorized evidence");
        }
        const inBibliography = (source.kind !== "web" && Boolean(source.citationId && ids.has(source.citationId))) || bibliography.includes(citation);
        if (planned.sourceMembership !== "weekly" && !inBibliography) conflict(`source ${source.sourceId} is absent from the selected bibliography`);
        const renderedId = extractCatalogLinkId(citation);
        if (source.kind !== "web" && planned.sourceMembership === "weekly" && renderedId && renderedId !== source.citationId) conflict(source.title ? `source ${source.bookId} ("${source.title}") differs from its selected citation` : `source ${source.bookId} differs from its selected citation`);
        if (planned.sourceMembership === "weekly") source.inBibliography = inBibliography;
      }
      row._referenceMapping = planned;
      installed.push(planned);
    }
  }
  // Withdraw only the bibliography lines belonging to dropped citations. This
  // keeps the saved bibliography consistent with the cells that actually
  // carry a mapping; other entries (including pre-existing ones) stay byte-
  // identical. updateBibliographyText preserves the cell's HTML/plain shape.
  if (droppedLines.size) {
    for (const entry of bibliographyEntries) {
      if (typeof contents[entry.name] === "string") {
        contents[entry.name] = updateBibliographyText(contents[entry.name], { remove: [...droppedLines] });
      }
    }
  }
  return installed;
}

async function validateCitationCatalog(mappings, client) {
  const sources = new Map(mappings.flatMap(mapping => mapping.sources.flatMap(source => source.kind === "web" ? [] : [[source.bookId, source]])));
  const books = sources.size ? await client.book.findMany({ where: { id: { in: [...sources.keys()] } }, include: { authors: true } }) : [];
  const byId = new Map(books.map(book => [book.id, book]));
  const { catalogCitationIds, canonicalCitation } = require("./citation-registry");
  for (const mapping of mappings) for (const source of mapping.sources) {
    if (source.kind === "web") {
      const checked = validateRowMapping(mapping);
      if (!checked.ok) throw new AppError(`The retained non-book evidence changed (${checked.error}). Regenerate the citation edit.`, 409);
      continue;
    }
    const book = byId.get(source.bookId);
    if (book && !bookMeetsCitationPolicy(book, mapping.citationPolicy)) throw new AppError("A selected citation violates the saved source, exclusion or year policy. Regenerate the suggestion.", 409);
    if (!book || catalogSourceFingerprint(book) !== source.identityFingerprint || source.citationId && !catalogCitationIds(book).includes(source.citationId) && source.citationId !== `book:${book.id}`) {
      throw new AppError(`Catalog evidence for ${source.title} changed. Regenerate the citation suggestion before applying it. Your saved content has not changed.`, 409);
    }
    if (mapping.sourceMembership === "weekly") {
      const citation = mapping.renderedCitations[mapping.sources.indexOf(source)];
      if (citation !== canonicalCitation(book)) {
        throw new AppError(`The weekly citation for ${source.title} no longer matches its exact catalog record. Regenerate the citation edit.`, 409);
      }
    }
  }
  // Metadata is included in the catalog fingerprint. Separately fetched
  // passages can change without a book update, so check their raw chunk hash.
  const chunkEvidence = mappings.flatMap(mapping => mapping.evidence.filter(item => item.locator?.startsWith("chunk:")));
  if (!chunkEvidence.length) return;
  const chunks = await client.bookChunk.findMany({ where: { id: { in: chunkEvidence.map(item => item.locator.slice(6)) } }, include: { book: true } });
  const { classifyProvenance } = require("../../book-lookup");
  for (const item of chunkEvidence) {
    const chunk = chunks.find(chunk => chunk.id === item.locator.slice(6) && chunk.bookId === item.sourceId);
    const provenance = chunk && classifyProvenance(chunk, chunk.book);
    if (!provenance || provenance.status === "unidentified" || provenance.fingerprint !== item.contentHash) {
      throw new AppError("A cited passage changed. Regenerate the citation suggestion before applying it. Your saved content has not changed.", 409);
    }
  }
}

module.exports = { materializeCitationState, validateCitationCatalog };
