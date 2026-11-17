function retainDowngradedPriorSources({ mapping, previousRow, renderedCell, columns, registry, registryBooks = [] }) {
  const { citationLinesFromReferenceText, matchesFormattedCitation, extractCatalogLinkId } = require("../references/citation-matching");
  const { composeCatalogCitation } = require("../references/catalog-format");
  const { validateRowMapping, citationCellHash, aggregateCoverage } = require("../references/topic-citation-bindings");
  const checked = validateRowMapping(previousRow?._referenceMapping);
  if (!checked.ok) return null;
  const prior = checked.mapping;
  if (prior.sourceMembership !== mapping.sourceMembership) return null;
  // Stale prior mapping whose cell changed is not authority to re-add.
  if (citationCellHash(String(previousRow?.[columns.referencesField] ?? "")) !== prior.citationCellHash) return null;

  const presentIds = new Set((mapping.sources ?? []).filter(s => s.kind !== "web").map(s => s.bookId));
  const dropped = (prior.sources ?? []).filter(s => s.kind !== "web" && s.role === "credited" && s.bookId && !presentIds.has(s.bookId));
  if (!dropped.length) return null;

  // Resolve every emitted (restyled) cell line to a catalog record via the
  // registry built from that same cell — the prior-identity path, never a new
  // supported verdict. A restyled line matches by id or by canonical matcher.
  const renderedLines = citationLinesFromReferenceText(renderedCell);
  const lineBook = new Map();
  for (const line of renderedLines) {
    let book = registry?.byLine?.get(line);
    if (!book) {
      const id = extractCatalogLinkId(line);
      book = (registryBooks ?? []).find(record => record.id === id);
    }
    if (!book) {
      book = (registryBooks ?? []).find(record => matchesFormattedCitation(line, {
        title: record.title, year: record.publishYear,
        citation: [composeCatalogCitation(record), ...(Array.isArray(record.sourceUrls) ? record.sourceUrls : [])].join(" "),
      }));
    }
    if (book) lineBook.set(line, book);
  }

  // Source bookId -> { source, evidence[], assignments[] } to restore.
  const priorById = new Map();
  for (const source of dropped) {
    const line = [...lineBook.keys()].find(candidate => lineBook.get(candidate)?.id === source.bookId);
    if (line) priorById.set(source.bookId, { source, line });
  }
  if (!priorById.size) return null; // no emitted rendering: never invent a line

  const sources = [...(mapping.sources ?? [])];
  const evidence = [...(mapping.evidence ?? [])];
  const assignments = [...(mapping.assignments ?? [])];
  const existingEvidenceIds = new Set(evidence.map(item => item.evidenceId));
  const existingEdges = new Set(assignments.map(edge => `${edge.sourceId}\u0000${edge.componentId}`));
  for (const { source } of [...priorById.values()]) {
    sources.push(structuredClone(source)); // server-owned identity, reused verbatim
    for (const item of (prior.evidence ?? []).filter(item => item.sourceId === source.sourceId)) {
      if (!existingEvidenceIds.has(item.evidenceId)) { evidence.push(structuredClone(item)); existingEvidenceIds.add(item.evidenceId); }
    }
    for (const edge of (prior.assignments ?? []).filter(edge => edge.sourceId === source.sourceId)) {
      const edgeKey = `${edge.sourceId}\u0000${edge.componentId}`;
      if (existingEdges.has(edgeKey) || !evidence.some(item => item.evidenceId === edge.evidenceId)) continue;
      assignments.push(structuredClone(edge));
      existingEdges.add(edgeKey);
    }
  }

  // Recompose citations from the model's rendered cell so sources/citations
  // stay aligned and the requested order and restyling are preserved exactly.
  const bookIdToCitation = new Map();
  for (const [index, source] of sources.entries()) {
    const citation = mapping.renderedCitations?.[index];
    if (source.kind !== "web" && citation) bookIdToCitation.set(source.bookId, citation);
  }
  for (const { source, line } of priorById.values()) bookIdToCitation.set(source.bookId, line);
  const renderedCitations = [];
  for (const line of renderedLines) {
    if (!lineBook.has(line)) continue; // never emit an unresolved line
    const id = lineBook.get(line).id;
    if (!sources.some(source => source.kind !== "web" && source.bookId === id)) continue;
    if (!renderedCitations.includes(line)) renderedCitations.push(line);
  }
  if (renderedCitations.length !== sources.length) return null; // a source has no rendering; leave planner result intact
  // Order sources to match the composed citations.
  const orderedSources = renderedCitations.map(line => {
    const id = lineBook.get(line)?.id;
    return sources.find(source => source.kind === "web" ? false : source.bookId === id) ?? sources.find(source => mapping.renderedCitations?.[sources.indexOf(source)] === line);
  });
  if (orderedSources.some(source => !source)) return null;

  const patched = { ...mapping, sources: orderedSources, evidence, assignments, renderedCitations };
  const cell = renderedCitations.join("\n");
  patched.renderedCell = cell;
  patched.citationCellHash = citationCellHash(cell);
  const { covered, uncovered } = aggregateCoverage(patched);
  patched.gaps = (patched.gaps ?? []).filter(gap => covered.includes(gap.componentId));
  const components = patched.topics.flatMap(topic => topic.components);
  for (const id of uncovered) {
    if (patched.gaps.some(gap => gap.componentId === id)) continue;
    patched.gaps.push({ componentId: id, phrase: components.find(item => item.id === id)?.phrase ?? id,
      status: "unsupported", reason: "prior_source_retained_after_downgrade" });
  }
  patched.status = !patched.gaps.length ? "complete" : assignments.length ? "partial" : "unavailable";
  const validated = validateRowMapping(patched);
  return validated.ok ? validated.mapping : null;
}
