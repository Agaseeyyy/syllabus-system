# §117 — Judge-time evidence oracle (Phase 1) — design

**Scope.** A permanent, general mechanism that fetches REAL external evidence for *thin* catalog records at run time, so the **unchanged §112 judge** can accept honest citations. It only ADDS text; it never lowers a floor, never changes a prompt, a verdict class, a cap or a gate. Production-inert by default (`EVIDENCE_ORACLE_ENABLED=false`).

**Converged base:** `c4300b1d` (§114). Branch `fix/evidence-oracle` (local commits only; no push). Research receipts copied to `research/EVIDENCE-SOURCES-REPORT.md` and `research/enrichment-fix/` (the manual §116 enrichment this automates). §115/§116 were taken by concurrent agents; this work is §117 per the handoff directive.

---

## 1. Pipeline (contract: claim → resolve → retrieve → anchor → judge → cache)

1. **Trigger (thin-evidence, non-destructive).** The §66 week-gap chain, §113 relaxed chain and ordinary rounds all run first, byte-for-byte as today. Only after them (planner hook just before the mapping build), a week that is *still* uncovered (`!supported.length`, instructional, annotation key, ≥2 content tokens, no provider/budget/policy guard) is eligible. **Truncated/shortlisted weeks are eligible** — truncation means normal search was cut short, exactly when an additive source can help; the oracle never relabels the gap. Candidate pools already touched by the request are merged with the verified catalog record (§79), including exclusive/priority selections, then only **thin** records are used (no `rawData.tableOfContents` line and no local chunk: title + description only). No work is removed or reordered; the oracle never sees a week already supported.
2. **Identity resolution.** `DOI` (from `rawData.doi|DOI|Doi` or a `sourceUrls` `https://doi.org/…` / Zenodo URL) → `ISBN-10/13` (`isbn10`/`isbn13`) → `exact title + author`. **Ambiguity = SKIP**: two different DOIs/ISBNs, or a DOI whose title tokens disagree with the record, or a title+author hit that is not unique → no evidence is attached. Proof is stored with every line.
3. **Source ladder** (ordered, each env-toggleable — §4).
4. **Anchoring.** Retrieved lines become ordinary planner evidence records (`basis: oracle_<source>`), carrying a `provenance` block. They pass the *same* `admissibleEvidence` (§535), the same §76 excerpt selector (§399), the same `decide()` (§573) and the same §112 judge (`evaluate-topic-evidence.js`). Quote anchoring (`MIN_QUOTE_LENGTH = 12`) applies unchanged.
5. **Judge: UNTOUCHED.** `evaluate-topic-evidence.js` is not edited. The §112 byte-identity test (`backend/tests/ai-adaptive-relaxed-second-pass.test.js:283`) is re-run as a gate, and mirrored in the new suite.
6. **Cache.** Admissible (identity-gated) lines are persisted as provenance-tagged `book_chunk` rows (no new tables, no schema migration), reusing the chunk pattern: `sourceUrl` = external URL, `pageIdentity` = structured provenance JSON. TTL revalidation; cache hits cost zero outbound fetch. Reversible by a documented `DELETE … WHERE pageIdentity->>'oracle' = true`.

**Graceful degradation:** if no line passes the identity gate → no evidence is staged, no new call is made, and the run emits `Evidence oracle: no admissible external evidence for <week>.` and proceeds to the existing honest refusal. The oracle can only ADD evidence.

---

## 2. Module / file map (line refs are on the converged base)

| File | Change |
|---|---|
| `backend/src/modules/ai/references/evidence-oracle.js` | **NEW.** Pure identity gate, ladder fetchers, extractors, budget accounting, `createEvidenceOracle({client, fetchImpl, now, env})` with `collect()` + cache read/write. No server imports beyond `shared/lib/db` (Prisma raw SQL) and Node builtins (`crypto`, `child_process`). |
| `backend/src/modules/ai/references/evidence-bundle.js` | **+** `withOracleProvenance(record, provenance)` and `oracleEvidenceId(...)`. The single place where a judge-readable oracle record is shaped; keeps `buildEvidenceAddendum` byte-identical. |
| `backend/src/modules/ai/references/topic-citation-planner.js` | **+** `runOraclePhase(...)` hook after §113 (insert at §1463/1464 boundary); **+** 3 lines in `decide()` (§616) appending the provenance note to `bookContext`; **+** exports of oracle constants for tests. **No** change to evidence gate, §76 selector, caps, criteria or verdict classes. |
| `backend/src/modules/ai/references/constants.js` | **+** only `ORACLE_BASIS` naming constants (shared by oracle + bundle). No threshold changes. |
| `backend/tests/ai-evidence-oracle.test.js` | **NEW.** Unit: identity accept/reject, ladder fallback order, provenance shape, budget accounting, cache hit vs TTL-stale, flag OFF, criteria byte-identity, cache reversibility. |
| `backend/tests/ai-evidence-oracle-integration.test.js` | **NEW.** Golden: thin candidate + mocked ladder → oracle evidence staged → judge accepts quoted external line; wrong-book snippet rejected; no-source → unchanged honest refusal. Offline fixtures (network blocked, DB stubbed). |
| `test-records/evidence-oracle/{DESIGN,REPORT}.md` | Design + receipts. |

**Integration detail.** The hook reuses `stageContexts`, `reviewRetainedRound` (§735), `bundleFor`, `rankBundles`, `assessNext` and the shared decision cache — the exact machinery §66/§113 use. One isolated stage per week (`week_oracle_<rowIndex>`), one batched judge call per week (`batchWave: true`, ≤K=5 cases), so a week's candidates cannot cross-fill. Oracle evidence records are appended to `buildEvidenceForBook(...).evidence` *before* `admissibleEvidence` filtering and the §76 sort. The planner passes `options.client ?? prisma` and injects `options.evidenceOracle` when tests supply one; otherwise it requires `./evidence-oracle` lazily **only inside the enabled branch**.

---

## 3. Identity gate (non-negotiable)

| Path | Proof required | Reject when |
|---|---|---|
| DOI → Zenodo concept record `https://zenodo.org/api/records/<recid>` | Zenodo `id`/`conceptrecid` must contain **every** DOI recid on the record (a concept DOI + its version DOI are one deposit and are accepted; two different deposits are rejected), `access_right === "open"`, license present | record 404/403/non-JSON, closed access, DOI mismatch, >1 non-Zenodo DOI (ambiguous) |
| ISBN → Open Library `/isbn/<isbn>.json` | resolved edition key `/books/OL…M` or an edition ISBN equal to the record's ISBN; OL `search/inside.json` hit `edition.key`/`editions[].key`/`isbn` must equal that same edition | hit belongs to another edition/book (the research probe found `{{{event loop}}}` hits in *Inside Macintosh* and `{{{CommonJS}}}` in *Pro Javascript with MooTools*), no ISBN match |
| Google Books (rung c) | volume `industryIdentifiers` ISBN matches the record; or exact title+author (normalized) with a single volume | no API key, 429/quota 0, multiple ambiguous volumes, `"No preview available"` |
| Publisher/product page (rung d) | URL is already in `book.sourceUrls` (identity comes from the record, not the scraped page) | URL absent from `sourceUrls`, bot challenge, no heading with a topic token |

**Never** use `openLibraryKey` for OL identity — 100% of its 21,982 non-null values are OpenAlex URLs (`…/W…`), not OL keys (research §2.0). Never attribute a snippet from another book: that is fabrication by another name.

---

## 4. Source ladder — status on this VPS (from `research/EVIDENCE-SOURCES-REPORT.md`, re-probed 2026-11-25)

| Rung | Env toggle (default) | Endpoint | Status here | Gating | Yield |
|---|---|---|---|---|---|
| **a. Zenodo OA record + CC PDF** | `EVIDENCE_ORACLE_ZENODO` (true) | `https://zenodo.org/api/records/<recid>` (send `Accept: application/json` + a **plain tool UA** — without it Zenodo serves HTML, and browser-shaped UAs get HTTP 403 from this shared IP), file `…/files/<name>/content` | **WORKS** (measured 403 with browser UA, 200 with `evidence-oracle/1.0`). Concept DOI redirects to record; `cc-by-4.0`, open; PDFs 0.6–10 MB | Zenodo `id`/`conceptrecid` must contain every DOI recid; `pdftotext -layout` present (`/usr/bin/pdftotext`); degrade if absent; PDF bytes capped (`EVIDENCE_ORACLE_MAX_PDF_BYTES`, default 2.5 MB) | Real ToC/index/chapter lines: e.g. `17 Window Functions and Analytical SQL 145`, `The SELECT statement is the most commonly used SQL command. It`, `CHAPTER 3: SELECTION STRUCTURE` |
| **b. Open Library search-inside** | `EVIDENCE_ORACLE_OPENLIBRARY` (true) | `https://openlibrary.org/search/inside.json?q=…&limit=3&phrase=true` | **WORKS** (OCR `{{{highlight}}}` snippets) but hits are mostly *other books* | strict edition/ISBN match (§3) — mandatory | 0 for our holdings in probes; general value for older IA scans |
| **c. Google Books volumes** | `EVIDENCE_ORACLE_GOOGLE_BOOKS` (true; **self-disables without `GOOGLE_BOOKS_API_KEY`**) | `https://www.googleapis.com/books/v1/volumes?q=isbn:…&key=…` | Shared-IP anonymous quota = **0**, HTTP 429 `RESOURCE_EXHAUSTED` | `industryIdentifiers` ISBN + single-volume match | unproven here; use `searchInfo.textSnippet` only if fetched |
| **d. Publisher/product ToC page** | `EVIDENCE_ORACLE_PUBLISHER` (**false**, opportunistic) | URLs already in `book.sourceUrls`, fetched with the existing fetch conventions (UA, redirect follow, timeout) | Springer/Crossref/Wiley fetched cleanly in research; Packt 403 | URL-in-`sourceUrls` + topic-token heading | low; publisher-specific, opt-in only |

Failures never fail the run: per-rung `try/catch` records an attempt/status and the ladder advances.

---

## 5. Provenance block & bundle

Every oracle evidence record:

```js
{
  evidenceId: "o_<hash>", sourceId: book.id,
  basis: "oracle_oa_toc" | "oracle_ocr_snippet" | "oracle_google_snippet" | "oracle_publisher_toc",
  contentHash: fingerprint(["oracle", sourceUrl, text]),
  text: "<verbatim line, whitespace-collapsed, ≤1600 chars>",
  locator: "zenodo:<recid>#toc[12]" | "ol:/books/OL…M#p77" | …,
  provenance: {
    sourceUrl, method: "zenodo_oai_pdf" | "ol_search_inside" | "google_volumes" | "publisher_page",
    license: "CC BY 4.0" | null, retrievedAt: ISO,
    matchedIdentity: { via: "doi" | "isbn" | "title_author", value, proof },
    pageIdentity: { kind: "toc_index" | "ocr_snippet" | "product_toc", pageRef },
    checksum: sha256(text) | null,
  },
}
```

`evidence-bundle.withOracleProvenance` attaches the block; the record then flows through the unchanged `admissibleEvidence` → §76 selector → `decide()` → §112 judge. `decide()` adds only a *data* note to `bookContext` (`External evidence: <sourceUrl> (<license>, retrieved <date>, identity <via>=<value>).`), never to the criteria.

**Persistence boundary.** The shared Zod mapping contract is strict (fixed basis enum, no `provenance` key, and it lives in the parent checkout — read-only for this task). Oracle records are therefore projected at the mapping boundary to the existing `catalog_contents` basis (external ToC/index text *is* contents), with the full source URL/licence/date/identity written into the stored evidence `text` and `locator`. The in-memory judge record keeps its `oracle_*` basis and provenance; the mapping, assignment and suitability projections use `catalog_contents`. No shared schema, verdict enum or quote anchor changes.

---

## 6. Cache design (reversible, no schema change)

`book_chunk` already has `id, bookId, chunkIndex, content, tokenCount, sourceUrl, pageIdentity, …`. Cache rows:

- `sourceUrl` = the external URL (Zenodo file link / OL search URL / Google volume URL / publisher URL).
- `content` = the verbatim evidence line (judge-readable text).
- `pageIdentity` = `{ oracle: true, version: 1, ...prov }` (JSON) — `oracle:true` is the reversible marker.
- insert `chunkIndex = COALESCE(MAX(chunkIndex)+1,0)` for that book (same lock-free convention as `rag.js`); id = `crypto.randomUUID()`; `tokenCount` = word count; embedding left `NULL`.
- **Read:** `SELECT content, sourceUrl, pageIdentity FROM book_chunk WHERE bookId = $1 AND pageIdentity->>'oracle' = 'true'`; match by source identity; fresh if `now - retrievedAt <= EVIDENCE_ORACLE_TTL_MS`; **re-gate each cached line against the current week's topic** (the cache is per book, not per week). Fresh → return records with `fromCache: true`, zero fetches. Stale → re-fetch, then replace only the oracle rows for that source (DELETE tagged rows for that book+source, re-insert).
- **Restore/rollback:** `DELETE FROM book_chunk WHERE bookId = '<id>' AND "pageIdentity"->>'oracle' = 'true';` — ordinary rows only; no local chunk is touched. Documented in the report with the exact O1 book id.
- Writes are restricted to these tagged rows; no `ai_config`, no user-draft writes, no migrations.

---

## 7. Budgets, env toggles and events

| Variable | Default | Meaning |
|---|---|---|
| `EVIDENCE_ORACLE_ENABLED` | **false** | Master kill switch; false ⇒ planner never calls the oracle module, output byte-identical. |
| `EVIDENCE_ORACLE_ZENODO` / `_OPENLIBRARY` / `_GOOGLE_BOOKS` / `_PUBLISHER` | true / true / true / false | Per-rung toggles; Google self-disables without its key. |
| `EVIDENCE_ORACLE_FETCHES_PER_WEEK` | 2 | Hard per-uncovered-week outbound fetch cap. |
| `EVIDENCE_ORACLE_MAX_WEEKS` | 19 | Per-run eligible weeks (matches §114 scope); additionally capped by remaining judge calls. |
| `EVIDENCE_ORACLE_GLOBAL_FETCH_BUDGET` | 12 | Per-run outbound fetch cap. |
| `EVIDENCE_ORACLE_WEEK_TIMEOUT_MS` | 20000 | Wall-time cap per week (mirrors §113 timeout style). |
| `EVIDENCE_ORACLE_TOTAL_BUDGET_MS` | 60000 | Per-run oracle wall-time cap. |
| `EVIDENCE_ORACLE_TTL_MS` | 604800000 (7d) | Cache freshness; stale → revalidate. |
| `EVIDENCE_ORACLE_MAX_PDF_BYTES` | 2500000 | Download cap; larger PDFs are skipped with a logged attempt. |
| `EVIDENCE_ORACLE_MAX_LINES` | 12 | Lines staged per book. |

**Budget math.** Worst case = min(19 remaining weeks, remaining judge calls) × (≤2 fetches, ≤20 s) bounded by 12 fetches / 60 s total. Because the shared `assessmentRun` still caps 32 calls / 4 min, the hook stops when `assessmentExhausted()` — judge call caps are unchanged; the oracle never buys extra model calls beyond one batched wave per week. `pdftotext` is invoked with `execFileSync(..., {input: buffer, maxBuffer})` (no temp files).

**Events (existing `grounding_gap` vocabulary):**
- `Evidence oracle (zenodo_oai_pdf): retrieved 5 evidence lines for «Databases and SQL: From 0 to 100».`
- `Evidence oracle: no admissible external evidence for Week 7–8.`
- terminal `Evidence oracle (§117): H week(s), F fetch(es), C cache hit(s), L line(s); stopped: <reason>.`

---

## 8. Failure matrix

| Failure | Behavior |
|---|---|
| flag OFF / cap 0 | No require, no call, no event, no diagnostic; byte-identical output. |
| ambiguous identity | Skip candidate; no text attached; event if the week ends empty. |
| Zenodo 404 / non-JSON / closed / license missing | Log attempt; next rung. |
| `pdftotext` missing / PDF too large / zero lines | Degrade gracefully; log `extraction_unavailable`; next rung. |
| OL hit from wrong edition | Reject at identity gate; log `identity_rejected`; next rung. |
| Google no key / 429 | Self-disable rung; log `quota_unavailable`. |
| Publisher 403 / bot page / unrelated URL | Skip rung. |
| DB/cache error | Catch; proceed with freshly fetched text; never fail the run. |
| judge refuses (honest) | Week stays uncovered; cache still holds the admissible candidate text; no floor lowered. |
| abort signal | Re-throw `AbortError` like §66/§113. |

---

## 9. Test plan / gates

- **Unit (`ai-evidence-oracle.test.js`)**: identity accept (DOI, ISBN, title+author) / reject (wrong DOI, wrong-book OL hit, ambiguous, misnamed `openLibraryKey`); ladder order + fallback after failure; provenance shape; per-week + global budget; cache hit vs TTL-stale; flag OFF spy = 0 calls; criteria byte-identity; DELETE reversibility.
- **Golden (`ai-evidence-oracle-integration.test.js`)**: thin candidate + mocked ladder → oracle line staged → mock judge accepts on the quoted external line; wrong-book snippet rejected → honest refusal; no-source → honest refusal + transparency event.
- **Existing suites re-run green:** topic-evidence 26, week-gap 29, refusals, over-match, unified-chain 9, scaled-cap, §112 byte-identity, relaxed-pass byte-identity; `eslint` clean. Offline fixtures block all network.

---

## 10. Rollback

1. `EVIDENCE_ORACLE_ENABLED=false` + restart ⇒ legacy behavior byte-for-byte.
2. Delete oracle cache rows (SQL in §6) if evidence should disappear immediately.
3. Discard branch `fix/evidence-oracle` (no remote push was made).
