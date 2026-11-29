# §127 — §117 evidence-oracle identity-gate fix (D1 HIGH, D2 LOW)

**Verdict:** both §126 defects fixed in ONE revertible code commit `4b417259` (fix only; no rung/toggle/budget/cache/planner/judge/citation/flag changes). The DOI rungs now require **both** DOI-family and external-title identity; a valid Full-Stack DOI pair supplied for `Databases and SQL: From 0 to 100` is rejected with `identity_rejected / title_mismatch` and **0 lines** (was: 3 wrong-book lines cached with `matchedIdentity.via:"doi"`). Budget exhaustion is now reported before a disabled next rung. Oracle remains **DISABLED in production** (`EVIDENCE_ORACLE_ENABLED` absent; no prod env/flag change). Rollback = revert one commit.

Artifacts (untracked receipts): `live-repro.cjs`, `live-repro.json`, `live-repro-log.txt`, this `REPORT.md`, `HANDOFF-127.md`. Secrets masked by the harness `redact()` (DATABASE_URL / keys / cookies replaced); the session cookie stayed in `/tmp/opencode/` and no E2E ran.

## 1. Environment / safety verification

- Code commit `4b4172598e09627b909b4723f1aa6e34bde27176`; parent §126 tip `cb89171c`. At task start `git fetch Agaseeyyy` showed `Agaseeyyy/main` = `d77e73be` (parent checkout) and this feature worktree = `cb89171c` = `d77e73be` + §126 docs commit; main was an ancestor, so every push below was a strict fast-forward (no force, no history rewrite).
- DB: parent `backend/.env` `DATABASE_URL` → local clone `syllabus_catalog_prod_clone_20261103` (masked in artifacts). Only tagged `book_chunk` cache rows for the two tested book ids were written; harness deleted them at the end (12 + 12 removed, 0 remaining for those ids). No user draft was read for writing or written; no schema/migration/`ai_config` change.
- Local backend `:5000` original PID **462474**; restarted after deploy as PID **490530** (PPID 1, cwd parent `backend`, `/proc/490530/fd/{1,2}` → `/tmp/opencode/backend-main.log`, `/api/v1/book-lookup/healthz` **200**). No env override in local process; parent `.env` has no `EVIDENCE_ORACLE_ENABLED`.
- Candidate `:5001` was started for the optional E2E with inline `PORT=5001 HOST=127.0.0.1 EVIDENCE_ORACLE_ENABLED=true` (PID 488100, `/proc` env + fds verified) and **stopped** (exit via SIGTERM); `:5000` was never touched by it.

## 2. D1 — title identity gate (HIGH)

`backend/src/modules/ai/references/evidence-oracle.js`:

| Change | Key:line | What |
|---|---|---|
| New gate helpers | `:202-260` | `TITLE_OVERLAP_THRESHOLD=0.6`, `distinctiveTokens()` (NFKD diacritic fold → `tokensOf()` lowercase/punct-split/stopword+short-token filter/stem), `authorTokens()`, `titleIdentityMatch()`, `landingTitle()` (`citation_title`/`og:title`/`dc.title`/`<title>`/`<h1>`), `landingAuthors()` (`citation_author`), `titleRejectAttempt()` |
| Zenodo rung | `:317-327` | After the existing DOI-family check and **before** the PDF fetch: fetch `metadata.title` + `metadata.creators[]`, run `titleIdentityMatch(remoteTitle, ctx.book.title, remoteCreators, authorsOf(ctx.book))`; on failure push `{source:"zenodo",status:"identity_rejected",detail:"title_mismatch",titleReason,titleRatio}` and return. Family check preserved verbatim; both must pass. |
| `fetchDoiLanding` | `:384-390` | After the existing landing-DOI check, extract landing title/authors and apply the same gate; on failure push the same `title_mismatch` attempt and return before the PDF link is used. |
| Exports | `:671-674` | additive: `TITLE_OVERLAP_THRESHOLD`, `distinctiveTokens`, `authorTokens`, `titleIdentityMatch`, `landingTitle`, `landingAuthors`. |

No gate on the cache read/write path (cache semantics unchanged); no change to line extraction, budgets, toggles, planner, §112 judge or citation pipeline.

### Acceptance threshold and rationale

`distinctiveTokens(text)` = unique, diacritic-folded, lowercase alphanumeric tokens after `tokensOf()` drops stopwords (`FUNCTION_WORDS`) and tokens shorter than 3 characters (light stem retained). Accept iff:

1. catalog has ≥2 distinctive tokens (otherwise too generic to identify a book);
2. remote title has ≥1 distinctive token (**missing/empty remote title ⇒ explicit reject** — see below);
3. `overlap / min(|remote|, |catalog|) >= 0.6`;
4. if **both** sides expose authors, at least one shared author token when the ratio is marginal (`<0.8`). Authors are corroboration, never a hard gate (deposits omit/reformat creators); at ratio ≥0.8 the title alone is decisive.

Why **0.6 of the shorter title**: for the 2–3 distinctive tokens of `Databases and SQL: From 0 to 100` (`databas`, `sql`, `100`), one incidental shared token gives at most 0.33–0.5 and is rejected; the D1 Full-Stack record shares **zero** distinctive tokens (ratio 0). For `Full-Stack Web Development: A Comprehensive Guide` (6 distinctive tokens) the real record carries all 6 plus an author suffix → ratio 1.0. A token-containment rule would be equivalent on these cases; the ratio is more tolerant of legitimate subtitle/edition drift while still requiring a clear majority of the shorter title. 0.8 was chosen as the "title decisive" band so that author disagreement only breaks a marginal match, not an exact one. Measured matrix:

| Catalog title | Remote title | Distinctive tokens (shorter) | Overlap | Ratio | Authors | Result |
|---|---|---|---|---|---|---|
| `Full-Stack Web Development: A Comprehensive Guide` | real record (…by Mrs. Swathi Kotturu, …) | 6 | 6 | **1.0** | publisher vs. person (different) | **PASS** (≥0.8 title decisive) |
| `Databases and SQL: From 0 to 100` | real record `Databases and SQL: From 0 to 100` | 3 | 3 | **1.0** | `Saman Siadati` ↔ `Siadati, Saman` | **PASS** |
| `Databases and SQL: From 0 to 100` | real Full-Stack record | 3 | 0 | **0.0** | disjoint | **REJECT** `title_mismatch` |
| any | empty/missing remote title | 0 | — | — | — | **REJECT** `remote_title_missing` (surfaced as detail `title_mismatch`) |

Missing-title policy: reject. With no title there is nothing to corroborate the DOI against; DESIGN §2/§3 ("a DOI whose title tokens disagree with the record … → no evidence"; "Never attribute a snippet from another book: that is fabrication by another name") makes a gap preferable to an unverifiable attribution. The DOI-family check still must pass, so acceptance requires DOI family **and** title.

## 3. D2 — budget telemetry (LOW)

`backend/src/modules/ai/references/evidence-oracle.js:633-637`: `budgetReason(weekKey)` is evaluated **before** `if (!rung.enabled)`. Previously the `disabled` branch ran first, so an already-exhausted per-week/global budget could terminate as `no_admissible_external_evidence`. Now the terminal `skippedReason` and attempt are `budget` with `reason:"per_week_fetch_budget"` / `"global_fetch_budget"` even when the next rung is disabled. No budget values, counters or stops changed.

## 4. Tests

`backend/tests/ai-evidence-oracle.test.js` (+133 lines; 5 new tests, 11 existing), `backend/tests/ai-evidence-oracle-integration.test.js` (4 existing). Command:
`node --test tests/ai-evidence-oracle.test.js tests/ai-evidence-oracle-integration.test.js tests/ai-topic-evidence-evaluation.test.js tests/ai-citation-unified-chain.test.js tests/ai-week-gap-discovery.test.js tests/ai-citation-selection-refusals.test.js`

| Suite / test | Result |
|---|---|
| oracle unit — D1 threshold matrix (PASS/PASS/REJECT/missing, `TITLE_OVERLAP_THRESHOLD=0.6`) | PASS (new, `:123`) |
| oracle unit — Zenodo cross-title pair → `identity_rejected/title_mismatch`, 0 lines, 1 rung fetch | PASS (new, `:156`) |
| oracle unit — Zenodo both good titles pass; missing remote title rejected | PASS (new, `:166`) |
| oracle unit — `fetchDoiLanding` wrong title rejected / matching title passes / missing title rejected | PASS (new, `:197`) |
| oracle unit — D2 per-week and global reason before disabled rung | PASS (new, `:274`) |
| existing 10 oracle unit + 4 oracle integration (15 total with the prior 1) | **20/20 PASS** |
| §117 integration (`ai-evidence-oracle-integration`) / topic-evidence byte-pin / citation-unified-chain | PASS (included in 127/132; no new failures) |
| `ai-week-gap-discovery` + `ai-citation-selection-refusals` | **5 pre-existing failures** — verified identical at baseline `cb89171c` with my two files stashed (`72 pass / 5 fail` on those two files alone): `assessor rejection leaves the same honest empty reason`, `§77 B: unsupported week keeps its honest empty`, `§77 B: kill switch disables the no-selection path entirely`, `§78/M3: a model-attached candidate … catalog_description`, `C1/M3: a non-retained Case Studies proposal … catalog_description`. Zero NEW failures. |

`npx eslint src/modules/ai/references/evidence-oracle.js tests/ai-evidence-oracle.test.js` → exit 0, no output.

## 5. Live repro — before → after (real Zenodo, clean clone cache, bounded to 4 `collect()` calls)

**BEFORE** (verbatim from `test-records/oracle-fallback-testing/direct-results.json`, `R1-wrong-doi-identity`, §126):

```
"skippedReason": null,
"sources": ["zenodo"],
"fetches": 2,
"attempts": [{"source": "zenodo", "status": "ok", "lines": 3, "license": "cc-by-4.0"}],
"lines": [
  {"text": "MongoDB, SQL, and extends to advanced topics including Microservices,",
   "locator": "zenodo:17797670#toc[69]", "provenance": {..., "method": "zenodo_oai_pdf", "matchedIdentity": {"via": "doi", "value": "10.5281/zenodo.17797670", ...}}},
  {"text": "4.2 Functions & Control Structures", "locator": "zenodo:17797670#toc[127]", ...},
  {"text": "7.1 SQL vs NoSQL Databases", "locator": "zenodo:17797670#toc[144]", ...}
]
```

**AFTER** (verbatim `live-repro-log.txt`):

```
initial tagged oracle rows: {"cmusresms00axis8k8t26ijdd":12,"cmtyr3mfv01bx0g8kat1zmoo7":0}
D1-wrong-title-rejected: rejects=zenodo/title_mismatch/title_mismatch lines=0 fetches=2 skipped=per_week_fetch_budget attempts=["zenodo:identity_rejected","openlibrary:no_admissible_hits","google_books:budget"]
R1-databases-clean-real: rejects=none lines=12 fetches=2 skipped=null attempts=["zenodo:ok"]
R1-fullstack-clean-real: rejects=none lines=12 fetches=2 skipped=null attempts=["zenodo:ok"]
D2-budget-before-disabled: rejects=none lines=0 fetches=1 skipped=per_week_fetch_budget attempts=["zenodo:disabled","openlibrary:no_admissible_hits","google_books:budget"]
cleanup: {"cmusresms00axis8k8t26ijdd":12,"cmtyr3mfv01bx0g8kat1zmoo7":12}
```

D1 attempt (verbatim `live-repro.json`):

```
[
  {"source":"zenodo","status":"identity_rejected","detail":"title_mismatch","titleReason":"title_mismatch","titleRatio":0},
  {"source":"openlibrary","status":"no_admissible_hits","lines":0,"rejected":3,"hits":3},
  {"source":"google_books","status":"budget","reason":"per_week_fetch_budget"}
]
```

The Zenodo rung spent **1** fetch (record only; no PDF fetch / no cache write). Total `fetches:2` is the later Open Library rung continuing the ladder after the rejection — exactly the designed "identity reject → ladder continues" behavior. Verdict flags: `d1Rejected:true`, `legitLines:12`, `regressLines:12`.

Legitimate clean-cache fetch (verbatim first line's provenance):

```
text: "17 Window Functions and Analytical SQL 145"
locator: "zenodo:19880169#toc[193]"
method: "zenodo_oai_pdf"
sourceUrl: "https://zenodo.org/api/records/19880169/files/01_dbs_sql.pdf/content"
license: "cc-by-4.0"
retrievedAt: "2026-11-25T04:09:18.163Z"
matchedIdentity: {"via":"doi","value":"10.5281/zenodo.19880169","proof":{"doi":"10.5281/zenodo.19880169","candidates":["10.5281/zenodo.19880169","10.5281/zenodo.19880168"]}}
pageIdentity: {"kind":"toc_index","pageRef":"line:194"}
checksum: "4d432fc8ac5ac4ccd13a902fc3eced16b4eef774400d2df47911413d7485b194"
```

D2 receipt (verbatim `live-repro.json`): `skippedReason:"per_week_fetch_budget"`, attempt `{"source":"google_books","status":"budget","reason":"per_week_fetch_budget"}` — the disabled next rung no longer masks budget exhaustion.

## 6. Deploy convergence

| Surface | Verified |
|---|---|
| Feature worktree HEAD | `4b417259` |
| `Agaseeyyy/feature/concept-match-judge-tier` | `4b417259` (new remote branch, FF create) |
| `Agaseeyyy/main` | `4b417259` (FF `d77e73be..4b417259`) |
| Parent checkout `main` | FF merge to `4b417259`, unrelated local user files preserved |
| Local `:5000` | PID **490530** (was 462474), cwd parent `backend`, fds → `/tmp/opencode/backend-main.log`, healthz **200**; `EVIDENCE_ORACLE_ENABLED` absent in process env and parent `.env` |
| Prod VPS (`my-oracle-vps`, `/home/ubuntu/projects/syllabus-system`) | At code deploy: `HEAD=4b4172598e09627b909b4723f1aa6e34bde27176`, `SUBJECT=fix(ai): gate DOI evidence on external title identity; surface budget before disabled rung`, `DIRTY=0`. After the docs-only commit was FF pushed, prod auto-deployed and converged to `HEAD=d712cc35a1c5e7cbc96d2e3a5f15746fa32f0a70` (`SUBJECT=docs(record): §127 oracle identity-gate fix report and handoff`, `DIRTY=0`). |
| Prod health | `https://cspc-sam.agatech.dev/api/v1/book-lookup/healthz` → **200** |
| Prod flag-off proof | command `grep -n "EVIDENCE_ORACLE_ENABLED" backend/.env \|\| echo "EVIDENCE_ORACLE_ENABLED ABSENT from backend/.env"` → **`EVIDENCE_ORACLE_ENABLED ABSENT from backend/.env`**; `pm2 jlist` scan found no `EVIDENCE_ORACLE_ENABLED` entry. No prod env/flag change. |

Candidate `:5001` stopped; no force push, no history rewrite.

## 7. Rollback

Single revert of the code commit: `git revert 4b417259` (reverts the oracle source + its 5 tests only), then FF push and restart the backend. No schema/migration/cache data change to roll back; tagged cache rows from the repro were deleted. Alternatively kill `EVIDENCE_ORACLE_ENABLED` (already absent) for the same pre-fix inert behavior.

## 8. Caveats

1. Optional E2E sanity run **not executed**: candidate `:5001` was started and verified but the stored QA cookie (`/tmp/opencode/oracle-fallback-cookie.txt`) returned HTTP 401 and no `QA_PASSWORD` was available in the environment; the playwright role-button fallback did not navigate. Server stopped; `:5000` untouched. No event-regression signal from E2E, but unit + §117 integration + live direct-module repro are green.
2. R2 (Open Library) remains structurally limited (identity gate correct, 0 admissible lines for the catalog's ISBN books); R3 still needs `GOOGLE_BOOKS_API_KEY`; live judge acceptance remains golden-only (no live external line was accepted in §126).
3. Cache semantics were deliberately not changed: tagged rows written before this fix under a wrong DOI fingerprint would still be served until TTL/rollback. The repro cleaned all touched rows; production has the flag off, so none are being written.
4. The `stem()` helper in `tokensOf()` produces `databas` from `databases`; both sides use the same normalization, so the gate is unaffected (documented here for future reviewers).
5. Five unrelated pre-existing test failures in `ai-week-gap-discovery`/`ai-citation-selection-refusals` were reproduced at baseline with my files stashed; they are not regressions.
