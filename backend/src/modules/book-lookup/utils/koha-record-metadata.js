"use strict";

const { parse } = require("parse5");
const { createHash } = require("node:crypto");

// Extract catalog metadata, not book text. Reject redirects, conflicting
// identities and ambiguous record containers rather than guessing editions.
function extractKohaRecordMetadata(html, finalUrl, { biblionumber, title, isbn } = {}) {
  let url;
  try { url = new URL(finalUrl); } catch { return null; }
  if (url.protocol !== "https:" || url.hostname !== "library.cspc.edu.ph" || url.port || url.pathname !== "/cgi-bin/koha/opac-detail.pl" || url.searchParams.getAll("biblionumber").length !== 1 || url.searchParams.get("biblionumber") !== String(biblionumber)) return null;
  const attrs = node => Object.fromEntries((node.attrs ?? []).map(attr => [attr.name, attr.value]));
  const text = node => node.nodeName === "#text" ? node.value : (node.childNodes ?? []).map(text).join(" ");
  const normalize = value => String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
  const normalizeIsbn = value => String(value ?? "").replace(/[\s-]/g, "").toUpperCase();
  const nodes = [];
  const visit = node => { nodes.push(node); for (const child of node.childNodes ?? []) visit(child); };
  visit(parse(String(html ?? "")));
  const containers = nodes.filter(node => attrs(node).id === "catalogue_detail_biblio");
  if (containers.length !== 1 || attrs(containers[0])["data-biblionumber"] !== String(biblionumber)) return null;
  const inside = [];
  const collect = node => { inside.push(node); for (const child of node.childNodes ?? []) collect(child); };
  collect(containers[0]);
  const titles = inside.filter(node => node.tagName === "h1" && attrs(node).property === "name").map(node => normalize((node.childNodes ?? []).filter(child => !(attrs(child).class ?? "").split(/\s+/).includes("title_resp_stmt")).map(text).join(" "))).filter(Boolean);
  const isbns = inside.filter(node => attrs(node).property === "isbn").map(node => normalizeIsbn(text(node))).filter(Boolean);
  const expectedIsbn = normalizeIsbn(isbn);
  if (!normalize(title) || !expectedIsbn || titles.length !== 1 || titles[0] !== normalize(title) || !isbns.length || !isbns.includes(expectedIsbn) || isbns.some(value => value !== expectedIsbn)) return null;
  const parent = containers[0].parentNode;
  const descriptions = (parent?.childNodes ?? []).filter(node => attrs(node).id === "bibliodescriptions");
  if (descriptions.length !== 1) return null;
  const descriptionNodes = [];
  const collectDescriptions = node => { descriptionNodes.push(node); for (const child of node.childNodes ?? []) collectDescriptions(child); };
  collectDescriptions(descriptions[0]);
  const contents = descriptionNodes.filter(node => node.tagName === "p" && (attrs(node).class ?? "").split(/\s+/).includes("marcnote-505")).map(node => text(node).replace(/\s+/g, " ").trim()).filter(Boolean);
  return contents.length ? { biblionumber: String(biblionumber), isbn: expectedIsbn, contents } : null;
}

// A snapshot is usable only while every matching catalog record is unchanged.
// Callers must obtain the complete matching set before and after fetching.
function catalogFingerprint(records) {
  if (!Array.isArray(records) || !records.length || records.some(record => !record.id)) return null;
  const values = records.map(record => [record.id, record.title ?? null, record.subtitle ?? null, record.isbn10 ?? null, record.isbn13 ?? null, record.description ?? null, record.sourceUrls ?? null]).sort((a, b) => a[0].localeCompare(b[0]));
  return createHash("sha256").update(JSON.stringify(values)).digest("hex");
}

function createKohaMetadataSnapshot(html, finalUrl, identity, beforeRecords, afterRecords, fetchedAt) {
  const before = catalogFingerprint(beforeRecords);
  if (!before || before !== catalogFingerprint(afterRecords) || !Number.isSafeInteger(fetchedAt)) return null;
  const normalizeTitle = value => String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const normalizeIsbn = value => String(value ?? "").replace(/[\s-]/g, "").toUpperCase();
  const expected = normalizeIsbn(identity?.isbn);
  if (!expected || !beforeRecords.some(record => [record.isbn10, record.isbn13].some(value => normalizeIsbn(value) === expected))) return null;
  if (beforeRecords.some(record => normalizeTitle(record.title) !== normalizeTitle(identity.title) || !Array.isArray(record.sourceUrls) || !record.sourceUrls.includes(finalUrl) || [record.isbn10, record.isbn13].some(value => value && normalizeIsbn(value) !== expected))) return null;
  const metadata = extractKohaRecordMetadata(html, finalUrl, identity);
  if (!metadata) return null;
  return { version: 1, finalUrl, identity: { ...identity }, catalogFingerprint: before, pageHash: createHash("sha256").update(html).digest("hex"), fetchedAt, contents: metadata.contents, contentsHash: createHash("sha256").update(JSON.stringify(metadata.contents)).digest("hex") };
}

function isCurrentKohaMetadataSnapshot(snapshot, records, now, maxAgeMs) {
  if (snapshot?.version !== 1 || !Number.isSafeInteger(now) || !Number.isSafeInteger(maxAgeMs) || maxAgeMs < 0 || !Number.isSafeInteger(snapshot.fetchedAt) || snapshot.fetchedAt > now || now - snapshot.fetchedAt > maxAgeMs) return false;
  return /^[a-f0-9]{64}$/.test(snapshot.pageHash ?? "") && snapshot.catalogFingerprint === catalogFingerprint(records) && Array.isArray(snapshot.contents) && snapshot.contents.length > 0 && snapshot.contents.every(value => typeof value === "string" && value.trim()) && snapshot.contentsHash === createHash("sha256").update(JSON.stringify(snapshot.contents)).digest("hex");
}

module.exports = { extractKohaRecordMetadata, createKohaMetadataSnapshot, isCurrentKohaMetadataSnapshot };
