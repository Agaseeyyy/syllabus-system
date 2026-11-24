# Evidence-source research — filling evidence-anchored reference cells WITHOUT lowering the guard

**Research-only deliverable.** HEAD `a0b54025`; DB `syllabus_catalog_prod_clone_20261103` (SELECT-only, exactly two read-only queries); 8 websearch queries; all other probes are public read-only HTTP GETs. No source edits, no `.env` changes, no restarts, no draft writes, no applies. Artifacts for the probes: this file plus the downloaded OA PDF kept only under `/tmp/opencode/FullStackZenodo.pdf` (outside the repo).

Target benchmark: draft `cmwv2rcwh0002ucsek6y6vzdl` (Web System and Technologies 3). Refused:

- Weeks 2–3: "Node.js Fundamentals (Event Loop, Non-blocking I/O; npm; CommonJS modules)"
- Week 4: "Express.js Fundamentals (server; HTTP requests/responses; routing basics)"
- Weeks 7–8: "Introduction to EJS Templating (EJS syntax; passing data to views; layouts and partials)"

Ground truth restated: `evaluate-topic-evidence.js` judges only supplied evidence text; `topic-citation-planner.js` `admissibleEvidence` refuses a record when `mentionsComponent(record.text, phrase)` is false, and `anchorSpan()` requires a verbatim quote of ≥12 chars containing a topic token. Week scope (`termGate:false, scope:"week"`) already accepts a *substantive constituent concept* under a different named technology and `partial_component` — **the standard is not the blocker; the absence of real text in our records is.** This research assumes the §112 criteria stay byte-identical.

---

## 0. Executive finding

**We can honestly fill 2 of the 3 benchmark refused weeks without touching the judge.** The catalog's `Full-Stack Web Development: A Comprehensive Guide` record (`cmtyr3mfv01bx0g8kat1zmoo7`, OPEN_ALEX, DOI `10.5281/zenodo.17797670`) points to a **Zenodo open-access record with a CC BY 4.0 PDF of the actual book**. Its own INDEX contains real, quotable lines:

```
Chapter 6: Backend Development with Node.js
6.1 Introduction to Node.js
6.2 Understanding NPM & Packages
6.3 Asynchronous Programming
6.4 Building REST APIs with Express.js
```

and elsewhere in the same PDF:

```
5.3 Routing and Navigation
8.2 Fetch API / Axios for HTTP Requests
```

These are **the book's own words**, fetched from its OA deposit — not metadata blurbs, not invented capabilities. They pass the existing deterministic gates (`6.2 Understanding NPM & Packages` contains topic token `npm`; `6.4 Building REST APIs with Express.js` contains `express`/`js`) and can be surfaced through the **existing** `catalog_contents` evidence basis and §102 addendum. Weeks 7–8 remain honestly empty: the PDF contains **zero** occurrences of `ejs`, `event loop`, `non-blocking`, `commonjs` or `partials` (verified by `grep -nicE` → `0`).

A second, structural finding: the DB field named `openLibraryKey` is **not** an Open Library key. All 21,982 non-null values are `https://openalex.org/...` URLs (`{"openalex_url": 21982}`). Any "enrich via openLibraryKey" plan would silently query OpenAlex, not Open Library; use ISBN/DOI identity instead.

---

## 1. Landscape — how existing systems solve "verify this source supports this topic" with thin local records

| System / practice | Approach (what it actually does) | Adoptable pattern for us | Source |
|---|---|---|---|
| **scite.ai Smart Citations** | Extracts the sentence *around* each citation from full text and classifies the relation as **supporting / contrasting / mentioning**; API exposes `citation_types` filter and per-citation `type`, `section`, `snippet`, `snippetHidden`, confidence. 315M+ articles, 41M+ full-text sources, 30+ publisher partners. | **Relation labels over retrieved text, never over metadata.** Our `coverageRelation` + two booleans are the same idea; the missing piece is supplying real text. Their API hides snippets on self-service keys and commercial/research use needs a separate license — a caution that snippet text is a licensed asset. | https://scite.ai/llms.txt ; https://docs.scite.ai/api-reference/search/get-search-results-from-a-query ; https://docs.scite.ai/introduction |
| **Elicit** | AI research assistant: searches papers, screens title/abstract, optionally full text, extracts structured data, generates a report with citations per claim; Reports API answers a question with a cited report. | **Two-stage: discover by metadata → screen/verify by retrieved text → cite only verified claims.** Exactly our planner → judge split; we just need a text-retrieval stage. | https://elicit.com/ ; https://support.elicit.com/en/articles/14759154-systematic-reviews-in-elicit ; https://pmc.ncbi.nlm.nih.gov/articles/PMC12483133 |
| **Consensus** |Answers research questions with direct links to the source papers for each claim ("direct citation grounding"). | Every accepted cell must carry a source locator, not just a verdict. Our `referenceMapping` + quote span already do this; external evidence must add a `sourceUrl`. | https://guides.lib.virginia.edu/c.php?g=1277080&p=11749955 ; https://consensus.app/ |
| **Library enrichment vendors** (LibraryThing for Libraries → Syndetics Unbound; Baker & Taylor ContentCafe; ProQuest/intota) | Libraries **buy** ToC, summaries, first-chapter excerpts and covers and inject them into the OPAC ("Look Inside" = first chapters, excerpts, ToC, large covers for millions of titles). ContentCafe support migrated to ProQuest/Syndetics after Baker & Taylor's 2025 closure. | **Enrich the catalog record at ingest with licensed ToC/excerpts** rather than asking a downstream judge to infer chapters. This is the closest industry analogue to our problem, and it validates storing ToC lines as first-class evidence. | https://www.librarything.com/forlibraries ; https://blog.librarything.com/2016/10/introducing-syndetics-unbound ; http://librarything.com/syndeticsunbound/GetStarted_SyndeticsUnbound.pdf ; https://about.proquest.com/en/blog/2025/supporting-content-cafe-subscribers-through-baker-taylors-closure/ ; https://proquest.syndetics.com/ |
| **MARC 505 / OCLC WorldCat** | 505 = "formatted contents note", basic or enhanced; since 2005 the Library of Congress enriched bibliographic records with scanned ToC data in 505. WorldCat = bibliographic catalog + knowledge base + registry; Discovery surfaces Summary/Abstract and 505 notes. | MARC 505 is the library-standard **provenance-bearing ToC field**; our `rawData.tableOfContents` is its JSON analogue. Keep a source URL/checksum next to it, exactly as 505 keeps a note source. | https://www.oclc.org/bibformats/en/5xx/505.html ; https://www.oclc.org/en/worldcat/inside-worldcat.html ; https://help.oclc.org/Discovery_and_Reference/WorldCat-org/WorldCat_Find/Item_Details_screen/View_bibliographic_data_in_WorldCat_Find ; https://cmc.wp.musiclibraryassoc.org/wp-content/uploads/sites/5/2020/01/2005_OCLC-News.pdf |
| **RARR**, **FActScore**, **WebGPT** | Decompose an answer into atomic claims, **retrieve external text**, verify each claim against the retrieved span, then attribute/revise. RARR explicitly open-sources the research+revision pipeline. | Three architectural rules: (1) retrieval is a distinct stage, (2) verification is per-claim, (3) the final quote must be traceable to retrieved text. Our `decide()` per (component, evidence) is already per-claim; add stage (1). | https://arxiv.org/abs/2210.08726 ; https://aclanthology.org/2023.acl-long.910.pdf ; https://github.com/anthonywchen/RARR ; https://arxiv.org/abs/2305.14247 ; https://arxiv.org/abs/2112.09332 |

**Convergence:** every mature system separates *candidate discovery by metadata* from *support verification by retrieved text*, keeps the retrieved snippet, and gives the relation an explicit label. None of them upgrades a metadata-only record into verified support. That is precisely the line our judge holds — so the fix is to supply text, not to relax the line.

---

## 2. Evidence-source table (real endpoints, real responses)

### 2.0 Database facts (the two SELECT-only queries)

Query 1 (one `$queryRaw` statement): overall key coverage + candidate identity rows. Query 2 (one `$queryRaw` statement): key-prefix distribution + verbatim candidate `description` / `rawData.tableOfContents`.

- `book` rows: **30,069**; rows with non-null, non-blank `openLibraryKey`: **21,982 (73.1%)**.
- Key-prefix distribution among those 21,982: **`{"openalex_url": 21982}`** — i.e. 100% are `https://openalex.org/W…`, **zero** Open Library IDs. The misnamed field cannot be used for OL enrichment.
- Candidate records (`title`, `openLibraryKey`, `isbn13`, `sourceTags`, description length, ToC entry count):

| Book | id | openLibraryKey | ISBN-13 | tags | desc chars | ToC entries |
|---|---|---|---|---|---:|---:|
| Full-Stack Web Development: A Comprehensive Guide… | `cmtyr3mfv01bx0g8kat1zmoo7` | `https://openalex.org/W7108453852` | null | OPEN_ALEX | 2239 | **0** |
| PHP & MySQL (Duckett) | `cmtsgcrwr005lcz8kyyxcgti4` | **null** | 9781119149224 | CSPC_LIBRARY | 1904 | 1 |
| The MySQL workshop | `cmtsgcrk4002ycz8ksfs3bl4s` | **null** | 9781839214905 | CSPC_LIBRARY | 3623 | 1 |
| Pro react 16 | `cmu1iwuqe015g9g8kwnbzqjju` | **null** | 9781484244500 | CSPC_LIBRARY | 2088 | 1 |
| React application architecture for production | `cmu1j145x01939g8kh8ly6jfx` | **null** | 9781801070539 | CSPC_LIBRARY | 2897 | 1 |
| Fundamentals of web technology | `cmtsgcs9g008lcz8kyksga4lj` | **null** | 9781774691892 | CSPC_LIBRARY | 615 | 1 |

Verbatim catalog ToC lines relevant to the benchmark (from query 2):

- Duckett: `Section A. Basic programming instructions -- Variables, expressions & operators -- Control structures -- Functions -- Objects & classes -- Section B. Dynamic web pages -- Built-in functions -- Getting data from browsers -- Images & files -- Dates & times -- Cookies & sessions -- Error handling -- Section C. Database driven websites -- Structured query language -- Get & show data from a database -- Updating data in a database -- Section D. Extending the sample application -- Refactoring & dependency injection -- Namespaces & libraries -- membership -- Adding functionality.`
- MySQL workshop: `… Section 2: Managing your database -- Correlating data across tables -- Stored procedures and other objects -- Creating database clients in Node.js -- Working with data using Node.js -- Section 3: …`
- Pro React 16: `Part I: Getting started with react -- Your first react application -- … Part II: Working with react -- Understanding react projects -- … Using URL routing -- Advanced URL routing -- Consuming a restful web service -- …`
- Fundamentals of web technology: `Introduction to web technology -- Basics of HTML -- Introduction to CSS -- Basic of JavaScript -- Introduction to XML -- Introduction to PHP -- PHP with MySQL -- Introduction to web to Phyton.`

(None of these contains `EJS`, `event loop`, `CommonJS`, or Express routing.)

### 2.1 Source-by-source probes

| Source / endpoint probed | What it returned (verbatim where useful) | Quotable text for our candidates? | Cost / terms | Integration effort & pipeline hook |
|---|---|---|---|---|
| **Zenodo OA deposit** — `https://zenodo.org/api/records/17797670` (concept) → record `17797671`; file link `https://zenodo.org/api/records/17797671/files/cprint-Full-Stack%20Web%20Development%20A%20Comprehensive%20Guide.pdf/content` | `"access_right": "open"`, `"license": {"id": "cc-by-4.0"}`, file `cprint-Full-Stack Web Development A Comprehensive Guide.pdf`, `size: 709159`, `checksum: md5:15df1d3abda56a8b5b70ce1fe1103b42`. Downloaded and `pdftotext -layout` → 299 lines: a preface + `INDEX` (chapter/section headings) only — **not** chapter prose. Verbatim: `Chapter 6: Backend Development with Node.js`, `6.1 Introduction to Node.js`, `6.2 Understanding NPM & Packages`, `6.3 Asynchronous Programming`, `6.4 Building REST APIs with Express.js`, `5.3 Routing and Navigation`, `8.2 Fetch API / Axios for HTTP Requests`. `grep -nicE '\bejs\b\|event loop\|non-blocking\|commonjs\|partials'` → **0**. | **YES — 1 candidate, several lines.** Book's own index, CC BY 4.0. | Free, CC BY 4.0 (attribution already rendered in citation). No API key needed. | **Ingest-time.** New lib fetcher keyed on `sourceUrls` DOI; store extracted ToC lines in `rawData.tableOfContents` + `rawData.tocProvenance = {sourceUrl, license, fetchedAt, checksum}`. Existing `catalog-evidence.js` `runContents`, `buildEvidenceForBook()` (`catalog_contents`), `selectExcerptRecords()` and `buildEvidenceAddendum()` then surface them with **zero judge changes**. |
| **Open Library edition / ToC** — `https://openlibrary.org/isbn/9781118906584.json` | HTTP **404** verbatim: `{"error":{"type":"unknown","message":"StatusCode: non 2xx status code (404 GET https://openlibrary.org/isbn/9781118906584.json)"}}`. | No. | Free; docs at https://openlibrary.org/dev/docs/api/books | — |
| — `https://openlibrary.org/isbn/9781119149224.json` | Edition `/books/OL28702537M`, `"subjects": ["Php (computer program language)", "Web site development", "Sql (computer program language)"]`; **no `table_of_contents` field**. | No ToC. | Free | — |
| — `https://openlibrary.org/api/books?bibkeys=ISBN:9781119149224,ISBN:9781839214905,ISBN:9781484244500,ISBN:9781801070539&jscmd=details&format=json` | All four resolve to editions (OL28702537M, OL30190564M, OL26832620M, OL46572384M) but every one has `"preview": "noview"` and **no `table_of_contents`**. Docs confirm `table_of_contents` is only returned when a contributor supplied it. | **No** for all 4 probed candidates. OL search also reports `"has_fulltext": false` for the Duckett work `/works/OL20799566W`. | Free; voluntary-contributor data, patchy | Low value for these ISBNs. |
| **Open Library full-text "search inside"** — `https://openlibrary.org/search/inside.json?q=event%20loop&limit=3` | Works: `"hits":{"total":1750,...}`, each hit has `highlight.text` with `{{{...}}}` markers and page numbers, e.g. `"75\nHandling Events Outside the Main {{{Event Loop}}}\n79"`, `"Listing 4-4 An {{{event loop}}} 77"`; editions include `availability` (`"borrow_available": true`, `"is_readable": false`). `q=CommonJS` → `"total":94`, e.g. *Pro Javascript with MooTools*: `"delve into a very young topic: {{{CommonJS}}}. Barely two years old, {{{CommonJS}}} has pushed JavaScript into an"` and `"The {{{CommonJS}}} movement started in early 2009 with an effort"`. `q=EJS` → `"total":22978` but hits are unrelated Spanish dictionaries (`"{{{ejs}}}."` = "e.g."). `q="Node.js"` → `"total":274`, mostly Chinese OCR (`"{{{Node, js}}} 实战"`). | **Verbatim snippets exist, but for OTHER books** (Inside Macintosh, Pro Javascript with MooTools, Chinese Node.js titles), not our holdings. Cannot be attributed to our records. | Keyless, no auth; borrow-only scans; OCR noise; source code confirms params `q`, `limit≤100`, `readable`, `phrase`, `language` — no per-work filter inside FTS (https://raw.githubusercontent.com/internetarchive/openlibrary/master/openlibrary/fastapi/search.py). | **Judge-time oracle** only with strict identity match (OCaid/ISBN equals a record's own edition) + cache; otherwise zero gain. |
| **Internet Archive** — `https://archive.org/advancedsearch.php?q=%22php%20mysql%22%20AND%20mediatype%3Atexts&fl[]=identifier&fl[]=title&fl[]=collection&rows=5&page=1&output=json` | Works: `"numFound":83`, docs include `isbn_9780975240212` / `"Build your own database driven website using PHP & MySQL"` with `collection: ["internetarchivebooks","inlibrary","printdisabled"]`. `https://archive.org/metadata/isbn_9780975240212` lists private OCR files (`_hocr_searchtext.txt.gz`, `_djvu.txt`, `_toc.xml`) and `"access-restricted-item":"true"`. | Different title; not one of our records. | Free; lending-restricted files are private, only search/highlight is exposed. | Per-item `https://ia802809.us.archive.org/BookReader/BookReaderSearch.php?...` → **404**; `https://api.archivelab.org/books/isbn_9780975240212?q=mysql` → **Request timed out**. Use OL `/search/inside.json` as the front door instead. |
| **Google Books volumes** — `https://www.googleapis.com/books/v1/volumes?q=%22PHP%20%26%20MySQL%22%20inauthor%3ADuckett&maxResults=3`, and `?q=isbn:9781119149224` | HTTP **429** both times, verbatim: `"Quota exceeded for quota metric 'Queries' and limit 'Queries per day' of service 'books.googleapis.com' for consumer 'project_number:624717413613'."`, `"quota_limit_value": "0"`, `"status": "RESOURCE_EXHAUSTED"`. Retry via `curl` reproduced the same 429 body. | Unverified from the API. Docs confirm the response field `searchInfo.textSnippet` ("A text snippet containing the search query") and that `q` searches volume text (https://developers.google.com/books/docs/v1/using). | Terms: no feecharged for API use without written agreement; must remove content on rights-holder request (https://developers.google.com/books/terms). Per-project daily quota; shared-IP traffic here is exhausted. | Judge-time oracle only, with own API key. **Do not claim snippets we could not fetch.** |
| **Google Books "search within" HTML** — `https://books.google.com/books?jscmd=SearchWithinVolume2&q=event%20loop&vid=ISBN9781119149224` (also `q=mysql`) | Returned the ordinary Duckett book page, **no snippet**, `"No preview available - 2022"`, plus a usable publisher description: `"Learn PHP, the programming language used to build sites like Facebook, Wikipedia and WordPress, then discover how these sites store information in a database (MySQL) and use the database to create the web pages."` | Description only (already in our record); no concept snippet. | Same Google Books terms; viewability gates snippets. | Low. |
| **OAPEN** — `https://library.oapen.org/rest/search?query=web%20development` (syntax documented at https://oapen.org/article/8185269-search-using-a-rest-api) | webfetch: `Transport error`. `curl -sS --max-time 25` returned verbatim: **`You address is not allowed to access this API.`** (`HTTP 403`). | **None obtained** — probe failed; do not assume OAPEN chapter data. | OAPEN advertises free metadata feeds + REST API (https://oapen.org/librarians/services-libraries); reachable only from allow-listed networks. | Would be ingest-time like Zenodo if network access is granted; blocked here. |
| **OpenAlex** — `https://api.openalex.org/works?search=Full-Stack%20Web%20Development&per-page=2` and `https://api.openalex.org/works/W7108453852?select=...` | Works. Our record's stored key resolves to `"type":"book"`, `"has_fulltext":false`, `"open_access":{"is_oa":true,"oa_url":"https://doi.org/10.5281/zenodo.17797670","any_repository_has_fulltext":true}`, `abstract_inverted_index` = the publisher blurb (positions 150–157: `"HTML,"`, `"CSS,"`, `"JavaScript,"`, `"React,"`, `"Node.js,"`, `"Express,"`, `"MongoDB,"`, `"SQL,"`), `keywords` include `node-js`. | **No internal structure**: abstract is the same metadata blurb the judge already refuses; keywords are computed labels, not book text. | Free keyless budget $0.10/day shared per IP; free key $1/day; 10 req/s keyless; `select=` recommended (https://docs.openalex.org/how-to-use-the-api/rate-limits-and-authentication). | Ingest-time identity/architecture signal only; **not** an evidence text source. |
| **Publisher / DOI pages** — `https://link.springer.com/book/10.1007/978-1-4842-4451-7`; `https://api.crossref.org/works?query.bibliographic=Pro%20React%2016%20Adam%20Freeman&rows=2`; `https://www.wiley.com/en-us/php-mysql-server-side-web-development-p-9781119149224`; `https://www.packtpub.com/en-us/product/the-mysql-workshop-9781839214905` | Springer fetched cleanly with full 25-chapter ToC (`Your First React Application`, `Understanding React Projects`, `Using URL routing`, …) and `"This is a preview of subscription content"`. Crossref returned `DOI 10.1007/978-1-4842-4451-7` plus 25 `has-part` chapter DOIs. Wiley fetched with `"Table of Contents (PDF)"`, `"Chapter 1 (PDF)"` links but no inline ToC. Packt → **403**. | For Pro React 16: real ToC lines, but none mention Node/Express/EJS. For Duckett: same description we already store. | Public HTML; scraping terms vary by publisher; prefer DOI/Crossref metadata or licensed feeds. | Ingest-time ToC harvest via DOI; medium effort; publisher-specific parsers. |
| **scite.ai API** (docs only, not probed with a key) | Docs show `citation_types: supporting|contrasting|mentioning`, `snippet`, `snippetHidden`; "Citation snippet text is hidden on self-service keys"; commercial/research use requires separate license. | Not applicable to textbooks (article citation index). | Paid/licensed. | Pattern source only. |

---

## 3. Benchmark verdict per refused week (honest, per the unchanged guard)

| Week(s) | Best real evidence found | Exact snippet / ToC line | Verdict under the UNCHANGED judge |
|---|---|---|---|
| **Weeks 2–3** — Node.js Fundamentals (Event Loop, Non-blocking I/O; npm; CommonJS modules) | **Full-Stack Web Development** (Zenodo OA PDF, its own INDEX) | `6.2 Understanding NPM & Packages`; also `Chapter 6: Backend Development with Node.js` and `6.3 Asynchronous Programming` | **Can be supported as a substantive constituent concept (`npm`, explicitly named; asynchronous programming is adjacent to non-blocking I/O).** `mentionsComponent` passes on `npm`; `anchorSpan` accepts the ≥12-char span containing topic token `npm`. **Event Loop and CommonJS remain uncovered** — the whole listed scope is not established, so the honest verdict is `partial_component` at best, not full. |
| **Week 4** — Express.js Fundamentals (server; HTTP requests/responses; routing basics) | **Same book**, INDEX | `6.4 Building REST APIs with Express.js` (plus `5.3 Routing and Navigation`, `8.2 Fetch API / Axios for HTTP Requests`) | **Strongest case.** Explicit Express.js + REST APIs (routing) + HTTP requests in the book's own ToC. Passes `mentionsComponent` (`express`, `js`), verbatim-anchors. `full_component` or `partial_component` is a judge call; either is honest. No guard change needed. |
| **Weeks 7–8** — Introduction to EJS Templating (EJS syntax; passing data to views; layouts and partials) | **None.** Zenodo PDF grep count for `ejs|event loop|non-blocking|commonjs|partials` = **0**; Duckett ToC has only `Section B. Dynamic web pages`; OL FTS `q=EJS` returns unrelated Spanish-language OCR (`{{{ejs}}}.` = "e.g."); publisher/OL pages yielded no EJS text for any held book. | — | **Honest empty stands.** Do not cite a book for EJS from these sources. This is the valid outcome the guard is designed to produce. |

Secondary honest observation: the MySQL workshop ToC line `Creating database clients in Node.js` evidences *using* Node.js for a database task, but not the Week 2–3 listed constituent concepts (event loop/non-blocking/npm/CommonJS); it should not be promoted as support for that week. Duckett's `Section B. Dynamic web pages -- Getting data from browsers` evidences server-side dynamic pages (a concept-tier match for a *different* week, as in `concept-tier` L1b), not Express routing or EJS.

---

## 4. Ranked recommendations (no guard lowering)

### Rank 1 — Ingest-time OA ToC/full-text enrichment with provenance (recommended primary design)

**Design.** A bounded, provider-aware enrichment step for catalog records with OA deposits:

1. Resolve identity from `sourceUrls` DOI (do **not** use `openLibraryKey` — it is an OpenAlex ID for 100% of non-null rows) or `isbn13`.
2. Fetch the OA record (`https://zenodo.org/api/records/<conceptrecid>`), verify `access_right:"open"` / license, download the PDF only if small (the benchmark file is 693 KB) and extract its INDEX/ToC with `pdftotext -layout` or `pdf-parse`.
3. Store lines in `rawData.tableOfContents` **only if empty**, plus `rawData.tocProvenance = {sourceUrl, license, fetchedAt, checksum}`. Keep existing ToC byte-identical for CSPC records. Cache by DOI+checksum; cap lines (e.g. 60) and bytes.
4. Let the existing pipeline consume them unchanged:
   - `catalog-evidence.js` `runContents` already tsquery-searches `rawData.tableOfContents`;
   - `topic-citation-planner.js` `buildEvidenceForBook()` emits each entry as `basis:"catalog_contents"` with `locator:"tableOfContents[n]"`;
   - `selectExcerptRecords()` and `buildEvidenceAddendum()` already select the most topic-relevant ToC line for week scope.
5. Add the provenance URL to `bookContext` in `decide()` so the judge sees *where* the ToC came from; do **not** touch `admissibleEvidence`, `BASIS_RANK`, `anchorSpan`, `assessmentRules`, or `coverageRelation` logic.

**Expected gain.** Benchmark: **2 of 3 refused weeks** gain honest, verbatim-anchored evidence (Weeks 2–3 partial via `npm`; Week 4 via `6.4 Building REST APIs with Express.js`). Weeks 7–8 stay empty — correctly. Catalog-wide: the fraction of metadata-only records that gain evidence is bounded by the OA subset with a reachable open PDF; 21,982/30,069 records carry OpenAlex IDs and many carry DOIs, but I only verified one record end-to-end here, so **do not extrapolate a precise percentage from this research**. The CSPC_LIBRARY candidates (all 5 probed) have neither Open Library keys nor OA PDFs in the probes; expected gain from this source alone ≈ **0** for them.

**Effort / risk.** Low–medium: one new server-coupled lib module + a one-time/backfill job + provenance field. Risk is misrepresenting a ToC as chapter prose: the Zenodo PDF is *only* a 299-line index, so label it `catalog_contents` (already a metadata-basis the judge assesses as coverage, not verified full text) and never claim unlisted chapters. CC BY 4.0 attribution is already rendered by `catalog-format.js`.

### Rank 2 — Judge-time evidence oracle via Open Library full-text search, identity-gated and cached

**Design.** For a candidate whose own edition has an IA scan (`ocaid` or ISBN match), query `https://openlibrary.org/search/inside.json?q=<concept>&limit=3&facets=false&phrase=true`, verify the hit's `edition.key`/`isbn` matches the catalog book, extract `highlight.text`, strip `{{{`/`}}}` markers, and present it as a new `basis:"external_ocr_snippet"` record with `locator` = source URL + page number. Because `buildEvidenceForBook()` is synchronous, pre-fetch into a small cache in `book-lookup` (or add an async enrichment hook at the discovery boundary) rather than changing `decide()`'s call shape.

**Expected gain.** Benchmark: **0** — all four probed candidate ISBNs are `"preview": "noview"` in Open Library, and the FTS hits for `CommonJS` / `event loop` belong to *other* books. Catalog-wide: useful for older IA-scanned texts (the API returned 1,750 `event loop` hits and 94 `CommonJS` hits, many borrowable), but only when the scan is the **same** book we hold. Identity gating is non-negotiable: a snippet from *Pro Javascript with MooTools* cannot support a Duckett or Zenodo record.

**Effort / risk.** Medium; OCR noise, borrow-only availability, no per-work FTS filter, and a live network call in the request path. Risk of mis-attribution is high if identity checks are loose; mitigate with strict OCaid/ISBN equality and cache.

### Rank 3 (optional) — Google Books `textSnippet` with a project key

Docs confirm `searchInfo.textSnippet`; our shared-IP probes returned 429 with `quota_limit_value: "0"`, so feasibility is **unproven**. Would be judge-time only, with an owned key, backoff, and rights-holder removal process per the Books API terms. Expected benchmark gain unknown — the two probed candidate volumes show "No preview available".

### Explicitly rejected

- **Using `openLibraryKey` as an OL key**: 100% of non-null values are OpenAlex URLs.
- **Feeding OpenAlex abstracts/keywords as evidence**: same blurb as the description the judge already judges insufficient; keywords are computed labels, not book text.
- **Attributing Open Library/IA snippets from other books to our candidates**: that is evidence fabrication by another name.
- **Lowering `admissibleEvidence`, `termGate`, `coverageRelation` or quote anchoring**: out of scope by design.

### Post-defense roadmap-grade plan

| Phase | Work | Metric | Exit criteria |
|---|---|---|---|
| P1 (defense-ready) | OA ToC enrichment (Zenodo first; DOI→OA record resolution; provenance field; backfill metadata-only records) | Per-week cite rate, uncovered-week count, false-support count on clones of `cmwv2rcwh0002ucsek6y6vzdl` | Weeks 2–3 and 4 gain anchored evidence; Weeks 7–8 stay honestly empty; zero judge-file diffs |
| P2 | Identity-gated OL/IA snippet oracle + cache; provenance displayed in review metadata | Snippets retrieved, identity-match rate, judge-time latency | No snippet attributed to a non-matching edition; cache hit rate logged |
| P3 | Publisher/DOI ToC feeds (Crossref `has-part`, Springer/Wiley) under license review | Coverage of CSPC_LIBRARY records | No ToS violation; human curator accepts/rejects with provenance marking |
| P4 | Optional licensed enrichment vendor (Syndetics Unbound / content feeds) if budget allows | Coverage of metadata-only CSPC records | Contract + attribution compatible with rendered citations |

Human-in-the-loop override pattern: expose `rawData.tocProvenance` in the reviewer panel and allow a curator to **accept or reject an external ToC line**, recording the decision as provenance metadata (not as a verdict override). The judge still decides support from the text; the curator only controls which text enters the record.

---

## 5. Related work worth naming in the defense (with URLs)

- **scite.ai** — Smart Citations: citation context + supporting/contrasting/mentioning classification. https://scite.ai/features ; https://scite.ai/llms.txt ; API: https://docs.scite.ai/introduction
- **Elicit** — AI research assistant with structured extraction and cited reports. https://elicit.com/ ; methodology: https://pmc.ncbi.nlm.nih.gov/articles/PMC12483133
- **Consensus** — claim-grounded Q&A with direct source links. https://consensus.app/
- **LibraryThing for Libraries / Syndetics Unbound (ProQuest)** — paid ToC/excerpt enrichment for OPACs ("Look Inside"). https://www.librarything.com/forlibraries ; https://proquest.syndetics.com/ ; https://blog.librarything.com/2016/10/introducing-syndetics-unbound
- **Baker & Taylor ContentCafe → ProQuest transition (2025)**. https://about.proquest.com/en/blog/2025/supporting-content-cafe-subscribers-through-baker-taylors-closure/
- **MARC 505 formatted contents note; Library of Congress ToC enrichment (2005); OCLC WorldCat**. https://www.oclc.org/bibformats/en/5xx/505.html ; https://www.oclc.org/en/worldcat/inside-worldcat.html
- **Open Library / Internet Archive full-text search** — Books API with `table_of_contents`; `/search/inside.json` snippets. https://openlibrary.org/dev/docs/api/books ; https://github.com/internetarchive/openlibrary/blob/master/openlibrary/fastapi/search.py
- **Google Books API** — `searchInfo.textSnippet`. https://developers.google.com/books/docs/v1/reference/volumes ; terms: https://developers.google.com/books/terms
- **OpenAlex** — works, concepts, abstracts, OA locations. https://docs.openalex.org/
- **Crossref / Springer Nature / Zenodo** — DOI `has-part` chapter metadata; open PDF deposits. https://api.crossref.org/ ; https://link.springer.com/book/10.1007/978-1-4842-4451-7 ; https://zenodo.org/api/records/17797671
- **RARR** (Gao et al., ACL 2023) — retrieve → verify → revise with attribution. https://arxiv.org/abs/2210.08726 ; code: https://github.com/anthonywchen/RARR
- **FActScore** (Min et al., 2023) — atomic fact decomposition + per-fact evidence verification. https://arxiv.org/abs/2305.14247
- **WebGPT** (Nakano et al., 2021) — browsing with quoted citations. https://arxiv.org/abs/2112.09332

---

## 6. Honesty ledger (what failed, verbatim)

- `https://openlibrary.org/isbn/9781118906584.json` → 404 (recorded above).
- `https://www.googleapis.com/books/v1/volumes?q=...` → HTTP 429 `RESOURCE_EXHAUSTED`, `quota_limit_value: "0"` (two probes + curl retry).
- `https://library.oapen.org/rest/search?query=web%20development` → curl: `You address is not allowed to access this API.` HTTP 403 (webfetch: `Transport error`). No OAPEN chapter metadata obtained.
- `https://ia802809.us.archive.org/BookReader/BookReaderSearch.php?...` → 404; `https://api.archivelab.org/books/isbn_9780975240212?q=mysql` → `Request timed out`.
- `https://www.packtpub.com/en-us/product/the-mysql-workshop-9781839214905` → 403; first Springer DOI guess `10.1007/978-1-4842-4450-7` → 404 (correct DOI `10.1007/978-1-4842-4451-7`, found via Crossref).
- Open Library `jscmd=details` for four candidate ISBNs: all `"preview": "noview"`, no `table_of_contents`.
- All "search inside" snippets quoted above are from **other books** and are presented as API-capability evidence only, never as evidence for our candidate records.
- No judge prompt, verdict class, cap, guard, source file, `.env` or draft was modified during this research.
