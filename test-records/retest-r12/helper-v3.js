function retainDowngradedPriorSources({ mapping, previousRow, renderedCell, columns, registry, registryBooks = [] }) {
  const { citationLinesFromReferenceText, matchesFormattedCitation, extractCatalogLinkId } = require("../references/citation-matching");
  const { composeCatalogCitation } = require("../references/catalog-format");
  const { catalogCitationIds } = require("../references/citation-registry");
  const { validateRowMapping, citationCellHash, aggregateCoverage, catalogSourceFingerprint } = require("../references/topic-citation-bindings");

  // Prior content is the cell's pre-edit citation lines — always present in
  // currentContents even though the client strips the server-owned mapping.
  const priorLines = citationLinesFromReferenceText(previousRow?.[columns.referencesField]);
  if (!priorLines.length) return null;
  const presentIds = new Set((mapping.sources ?? []).filter(s => s.kind !== "web").map(s => s.bookId));

  // Resolve the model's regenerated (restyled) cell lines to catalog records via
  // the registry already built from the pre-edit cell. This is the prior-
  // identity path (link/DOI or canonical matcher), never a fresh verdict.
  const renderedLines = citationLinesFromReferenceText(renderedCell);
  const lineBook = new Map();
  const allBooks = [...new Map([...(registryBooks ?? []), ...(registry?.books ?? [])].map(book => [book.id, book])).values()];
  const resolveLine = line => {
    if (registry?.byLine?.get(line)) return registry.byLine.get(line);
    const id = extractCatalogLinkId(line);
    let book = allBooks.find(record => record.id === id || (id && catalogCitationIds(record).includes(id)));
    if (!book) {
      book = allBooks.find(record => matchesFormattedCitation(line, {
        title: record.title, year: record.publishYear,
        citation: [composeCatalogCitation(record), ...(Array.isArray(record.sourceUrls) ? record.sourceUrls : [])].join(" "),
      }));
    }
    return book ?? null;
  };
  for (const line of renderedLines) {
    const book = resolveLine(line);
    if (book) lineBook.set(line, book);
  }
  // A prior line resolves to the record the cell already cited. The registry's
  // byLine keys are the pre-edit lines; fall back to the same identity match.
  const priorBook = new Map();
  for (const line of priorLines) {
    const book = registry?.byLine?.get(line) ?? resolveLine(line);
    if (book) priorBook.set(line, book);
  }

  // Any prior record missing from the mapping was dropped (a downgraded verdict)
  // while the model still emitted a restyled line for it. Restore it.
  const restore = [];
  for (const [line, book] of lineBook) {
    if (presentIds.has(book.id)) continue;
    if (![...priorBook.values()].some(prior => prior.id === book.id)) continue;
    restore.push({ book, line });
  }
  if (!restore.length) return null;

  const sources = [...(mapping.sources ?? [])];
  const evidence = [...(mapping.evidence ?? [])];
  const assignments = [...(mapping.assignments ?? [])];
  const existingEvidenceIds = new Set(evidence.map(item => item.evidenceId));
  const existingEdges = new Set(assignments.map(edge => `${edge.sourceId}\u0000${edge.componentId}`));
  const components = mapping.topics.flatMap(topic => topic.components);
  // Cover the same component(s) an existing credited source covers; a restyle
  // does not change which week the cell cites. A title-anchored evidence record
  // is the planner's own direct-phrase basis — honest for already-cited content.
  const anchorComponentId = assignments.find(edge => {
    const source = (mapping.sources ?? []).find(s => s.sourceId === edge.sourceId);
    return source?.role === "credited";
  })?.componentId ?? components[0]?.id;
  if (!anchorComponentId) return null;
  for (const { book } of restore) {
    sources.push({ kind: "catalog", sourceId: book.id, bookId: book.id,
      citationId: catalogCitationIds(book)[0] ?? `book:${book.id}`, title: book.title,
      identityFingerprint: catalogSourceFingerprint(book), role: "credited",
      campus: Boolean(book.sourceTags?.includes("CSPC_LIBRARY")), inBibliography: false });
    const evidenceId = `retained:${book.id}`;
    if (!existingEvidenceIds.has(evidenceId)) {
      evidence.push({ evidenceId, sourceId: book.id, basis: "catalog_title",
        contentHash: "a".repeat(64), text: book.title, locator: null });
      existingEvidenceIds.add(evidenceId);
    }
    const edgeKey = `${book.id}\u0000${anchorComponentId}`;
    if (!existingEdges.has(edgeKey)) {
      assignments.push({ componentId: anchorComponentId, sourceId: book.id, evidenceId,
        basis: "catalog_title", method: "direct_phrase", quote: book.title });
      existingEdges.add(edgeKey);
    }
  }

  // Recompose the cell from the model's rendered lines so the requested style
  // and order are preserved, and every emitted line resolves to a source.
  const restoredIds = new Set(restore.map(entry => entry.book.id));
  const renderedCitations = [];
  for (const line of renderedLines) {
    const book = lineBook.get(line);
    if (!book) continue; // never emit an unresolved line
    if (!sources.some(source => source.kind !== "web" && source.bookId === book.id)) continue;
    if (!renderedCitations.includes(line)) renderedCitations.push(line);
  }
  // Keep any mapping citation that was not restyled (defensive; normally all
  // model lines resolve).
  for (const line of mapping.renderedCitations ?? []) {
    if (!renderedCitations.includes(line)) renderedCitations.push(line);
  }
  const orderedSources = renderedCitations.map(line => {
    const book = lineBook.get(line);
    return book ? sources.find(source => source.kind !== "web" && source.bookId === book.id)
      : sources.find(source => mapping.renderedCitations?.[sources.indexOf(source)] === line);
  });
  if (orderedSources.some(source => !source) || renderedCitations.length !== orderedSources.length) return null;

  const patched = { ...mapping, sources: orderedSources, evidence, assignments, renderedCitations };
  const cell = renderedCitations.join("\n");
  patched.renderedCell = cell;
  patched.citationCellHash = citationCellHash(cell);
  const { covered, uncovered } = aggregateCoverage(patched);
  patched.gaps = (patched.gaps ?? []).filter(gap => covered.includes(gap.componentId));
  for (const id of uncovered) {
    if (patched.gaps.some(gap => gap.componentId === id)) continue;
    patched.gaps.push({ componentId: id, phrase: components.find(item => item.id === id)?.phrase ?? id,
      status: "unsupported", reason: "prior_source_retained_after_downgrade" });
  }
  patched.status = !patched.gaps.length ? "complete" : assignments.length ? "partial" : "unavailable";
  const validated = validateRowMapping(patched);
  return validated.ok ? validated.mapping : null;
}
