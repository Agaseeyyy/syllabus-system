"use strict";

const { catalogSourceFingerprint, courseContextFingerprint, fingerprint } = require("./topic-citation-bindings");
const { bookMeetsCitationPolicy } = require("./citation-policy");
const { CATALOG_SOURCE_TAGS } = require("./constants");

function discoveryPolicyKey(policy, yearFloor) {
  return fingerprint({
    sources: [...(policy?.allowedSourceTags ?? CATALOG_SOURCE_TAGS)].sort(),
    excludedIds: [...(policy?.excludedBookIds ?? [])].sort(),
    excludedTitles: (policy?.excludedTitles ?? []).map(title => title.trim().toLowerCase()).sort(),
    yearFloor: policy?.yearFloor ?? yearFloor ?? null,
  });
}

// Request-owned discovery evidence, never support decisions or authorization.
// Context/policy partitions prevent a retry or linked edit from inheriting
// evidence acquired under a different course description or source constraint.
function createCatalogEvidenceStore() {
  const searches = new Map();
  return {
    retain({ query, contextQuery = query, courseSubject, citationPolicy, sourceTags, yearFloor, result }) {
      const contextKey = courseContextFingerprint(courseSubject);
      const policyKey = discoveryPolicyKey(citationPolicy, yearFloor);
      const sources = [...(sourceTags ?? citationPolicy?.allowedSourceTags ?? CATALOG_SOURCE_TAGS)].sort();
      const key = fingerprint([contextKey, policyKey, query, contextQuery, sources]);
      // Refresh repeated query snapshots in observation order, so an older
      // search cannot overwrite a newer edition/metadata observation on read.
      searches.delete(key);
      searches.set(key, structuredClone({ contextKey, policyKey, query, contextQuery, sources, result }));
    },
    read({ courseSubject, citationPolicy, sourceTags, yearFloor }) {
      const contextKey = courseContextFingerprint(courseSubject);
      const policyKey = discoveryPolicyKey(citationPolicy, yearFloor);
      const sources = sourceTags ?? citationPolicy?.allowedSourceTags ?? CATALOG_SOURCE_TAGS;
      const books = new Map();
      const chunksByBookId = new Map();
      const status = {};
      const queries = [];
      for (const [key, search] of searches) {
        if (search.contextKey !== contextKey || search.policyKey !== policyKey || !search.sources.some(tag => sources.includes(tag))) continue;
        queries.push({ query: search.query, contextQuery: search.contextQuery, sourceTags: search.sources });
        for (const [path, state] of Object.entries(search.result.status)) status[`${key}:${path}`] = state;
        for (const book of search.result.candidates) {
          if (!bookMeetsCitationPolicy(book, citationPolicy) || !sources.some(tag => book.sourceTags?.includes(tag)) ||
            (yearFloor && (!book.publishYear || book.publishYear < yearFloor))) continue;
          // Do not combine old chunk evidence with changed catalog metadata.
          if (books.has(book.id) && catalogSourceFingerprint(books.get(book.id)) !== catalogSourceFingerprint(book)) chunksByBookId.delete(book.id);
          books.set(book.id, book);
          const chunks = new Map((chunksByBookId.get(book.id) ?? []).map(chunk => [chunk.id, chunk]));
          for (const chunk of search.result.chunksByBookId.get(book.id) ?? []) chunks.set(chunk.id, chunk);
          chunksByBookId.set(book.id, [...chunks.values()]);
        }
      }
      return structuredClone({ candidates: [...books.values()], chunksByBookId, status, queries });
    },
  };
}

module.exports = { createCatalogEvidenceStore };
