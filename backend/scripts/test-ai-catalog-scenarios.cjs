"use strict";

// Live catalog regressions through the same generation/apply API as SAM.
// Reuse isolated-draft creation, preservation checks and report history.
const { isDeepStrictEqual: same } = require("node:util");
require("dotenv").config({ path: require("node:path").join(__dirname, "../.env"), quiet: true });
const { prisma } = require("../src/shared/lib/db");
const { cases, K } = require("./test-ai-expanded-cases.cjs");
const D = require("../src/modules/ai/generation/operation-document");
const text = html => D.textOf(D.parse(String(html ?? "")));
const items = html => D.descendants(D.parse(String(html ?? "")), "li").map(D.render);
const added = (before, after) => items(after).filter(item => !items(before).includes(item));
const preserved = (before, after) => items(before).every(item => items(after).includes(item));
async function sourcesOf(html) {
  // Parse URL tokens only; catalog membership comes from database facts,
  // not assumptions that all OpenAlex citations use a DOI/Springer domain.
  const root = D.parse(String(html ?? ""));
  const listItems = D.descendants(root, "li");
  const fragments = listItems.length ? listItems : root.childNodes;
  const urls = [...new Set(fragments.flatMap(node => (D.textOf(node).match(/https?:\/\/[^\s<>]+/gu) ?? []).map(url => url.replace(/[.,;]+$/u, ""))))];
  if (!urls.length) return [];
  const books = await prisma.book.findMany({ where: { OR: urls.map(url => ({ sourceUrls: { array_contains: [url] } })) }, select: { sourceUrls: true, sourceTags: true } });
  return urls.map(url => books.filter(book => book.sourceUrls.includes(url)).flatMap(book => book.sourceTags));
}
const supplementary = async html => {
  const sources = await sourcesOf(html);
  return sources.length > 0 && sources.every(tags => tags.includes("OPEN_ALEX") && !tags.includes("CSPC_LIBRARY"));
};

cases.push(
  { id: "E054", category: "catalog", name: "Fresh Koha and OpenAlex source mix", fixture: "fresh", keys: [K.refs],
    instruction: "Generate Suggested Additional References for this introductory computing course using exactly 10 verified Koha/CSPC Library books and 3 relevant verified OpenAlex books already stored in the book pipeline. Search both sources. Do not use OAPEN for this request. Preserve source authors, dates, titles and URLs. Do not generate any other section. If a source cannot supply the requested matching records, explain its limitation instead of silently replacing it with another source.",
    validate: async (_a, b) => {
      const sources = await sourcesOf(b[K.refs]);
      return sources.length === 13 && sources.filter(tags => tags.includes("CSPC_LIBRARY")).length === 10 && sources.filter(tags => tags.includes("OPEN_ALEX") && !tags.includes("CSPC_LIBRARY")).length === 3;
    } },
  { id: "E055", category: "catalog", name: "Append two OpenAlex books without catalog substitution", keys: [K.refs],
    instruction: "Add exactly two new verified OpenAlex books about computer architecture or computing fundamentals to Suggested Additional References. Use only stored OPEN_ALEX books for these additions, not Koha or OAPEN. Keep every existing citation and Tools entry unchanged. Do not regenerate the list or pad to any fresh-generation quota.",
    validate: async (a, b) => preserved(a[K.refs], b[K.refs]) && added(a[K.refs], b[K.refs]).length === 2 && (await Promise.all(added(a[K.refs], b[K.refs]).map(supplementary))).every(Boolean) },
  { id: "E056", category: "catalog", name: "Append one specifically requested catalog title", keys: [K.refs],
    instruction: "Add the stored OpenAlex book Essentials of Computer Architecture to Suggested Additional References exactly once, using its verified catalog authors, year, title and URL. Keep every existing citation and Tools entry unchanged; add no other books. If that exact title is unavailable, explain instead of substituting.",
    validate: async (a, b) => preserved(a[K.refs], b[K.refs]) && added(a[K.refs], b[K.refs]).length === 1 && text(added(a[K.refs], b[K.refs])[0]).includes("Essentials of Computer Architecture") && await supplementary(added(a[K.refs], b[K.refs])[0]) },
  { id: "E057", category: "catalog", name: "Learning Plan references use the same verified catalog lookup", keys: [K.lp],
    instruction: "Append exactly one stored OpenAlex reference, Essentials of Computer Architecture, to the References cell of the first Learning Plan row. Use the verified catalog citation. Preserve the existing references in that cell, every other cell and every other row. Do not modify Suggested Additional References or use Koha as a substitute.",
    validate: async (a, b) => {
      const expected = structuredClone(a[K.lp]);
      expected[0].references = b[K.lp][0].references;
      return same(expected, b[K.lp]) && text(b[K.lp][0].references).includes(text(a[K.lp][0].references)) && text(b[K.lp][0].references).includes("Essentials of Computer Architecture") && await supplementary(b[K.lp][0].references);
    } },
  { id: "E058", category: "catalog", name: "Unavailable OAPEN topic produces honest limitation", keys: [K.refs], expected: "policy",
    validateRefusal: stage => stage.job.events?.some(event => event.type === "catalog_search" && event.message.includes("OAPEN") && event.message.includes("0 verified candidate(s)")),
    instruction: "Add exactly two stored OAPEN books specifically about introductory computer architecture and CPU hardware. Search OAPEN only. Do not use Koha or OpenAlex. If no relevant OAPEN records meet the catalog relevance floor, leave every citation and Tools entry unchanged and explain the catalog limitation; do not substitute another source." },
  { id: "E059", category: "catalog", name: "Koha-only addition respects requested count and topic", keys: [K.refs],
    instruction: "Add exactly one new verified Koha/CSPC Library book specifically about computer hardware architecture. Preserve all existing references and Tools entries. Do not add OpenAlex or OAPEN books, do not add duplicates, and do not regenerate the list.",
    validate: (a, b) => preserved(a[K.refs], b[K.refs]) && added(a[K.refs], b[K.refs]).length === 1 && text(added(a[K.refs], b[K.refs])[0]).includes("biblionumber=") },
  { id: "E060", category: "catalog", name: "Replace one citation with a requested verified OpenAlex book", keys: [K.refs],
    instruction: "Replace only the first book citation in Suggested Additional References, currently CompTIA cloud+ : guide to cloud computing, with the stored OpenAlex book Essentials of Computer Architecture. Search and use its verified catalog citation. Keep every other reference and all Tools entries exactly unchanged. Do not append another reference or regenerate the list.",
    validate: async (a, b) => {
      const oldItems = items(a[K.refs]), next = items(b[K.refs]);
      const changed = oldItems.map((item, index) => item !== next[index] ? index : -1).filter(index => index >= 0);
      return next.length === oldItems.length && changed.length === 1 && text(next[changed[0]]).includes("Essentials of Computer Architecture") && await supplementary(next[changed[0]]);
    } },
  { id: "E061", category: "catalog", name: "Six explicit supplementary additions do not inherit fresh-list cap", keys: [K.refs],
    instruction: "Append exactly six new verified OpenAlex books relevant to computing fundamentals, computer architecture, programming or software. These are explicit additions to my existing list, not a fresh list. Use only OPEN_ALEX for the additions, preserve every existing reference and all Tools entries, and put each new citation in its own list item. Do not substitute Koha or OAPEN or silently reduce the count to five.",
    validate: async (a, b) => preserved(a[K.refs], b[K.refs]) && added(a[K.refs], b[K.refs]).length === 6 && (await Promise.all(added(a[K.refs], b[K.refs]).map(supplementary))).every(Boolean) },
);

process.env.QA_CASE_IDS ||= "E054,E055,E056,E057,E058,E059,E060,E061";
process.env.QA_CONCURRENCY ||= "3";
require("./test-ai-expanded-scenarios.cjs");
