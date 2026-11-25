# §128 — Google Books key wiring + live rung-3 verification (§117 evidence oracle)

**Verdict:** the key is wired correctly and rung 3 **now contributes real, identity-gated evidence** — but only for thin ISBN-bearing records whose exact edition is in Google Books *and* whose `searchInfo.textSnippet` happens to exist and mention the week topic (2 of 3 catalog books here; 1 line each, never more). Production stays **DISABLED** (`EVIDENCE_ORACLE_ENABLED` absent; prod SSH check `gk=0 oe=0 og=0`); no prod env or DB was modified. **No code changed** — two findings are reported below with proposed fixes, per the "stop and report first" instruction. Optional E2E was blocked before generation (no valid session; documented).

Artifacts in this directory (untracked receipts): `probe-candidates.cjs`, `raw-api.cjs`/`raw-api.json`, `rung3-harness.cjs`/`rung3-results.json`/`rung3-log.txt`, `e2e-clone.cjs`/`e2e-clone.json`, `e2e-attempt.json`, plus `REPORT.md` and `HANDOFF-128.md`. The key was never printed: every artifact passes through `redact()` (`AIza…` → `AIza<MASKED>`; `key=…` → `key=<TOKEN>`), including error strings and URLs.

## 1. Start state and wiring

- `git fetch Agaseeyyy`: `Agaseeyyy/main` = `c8e53b1b`; parent `main` worktree = `c8e53b1b`; this feature worktree (`fix/concept-match-judge-tier`) = `c8e53b1b`. Both verified at the task's stated tip.
- **Exact env names (verified in code, not assumed):** key = `GOOGLE_BOOKS_API_KEY` (`evidence-oracle.js:27` in `ORACLE_ENV_KEYS`, read at `:455` from `ctx.env`); rung toggle = `EVIDENCE_ORACLE_GOOGLE_BOOKS` (`:24`, `:628`, default **true** at `:32`); master toggle = `EVIDENCE_ORACLE_ENABLED` (`:50-52`, `:599`, default **false**).
- **Call-site wiring:** `topic-citation-planner.js:1815` calls `createEvidenceOracle({ client })` with **no `env`**, so `:568` defaults to `env = process.env`; `server.js:1-2` calls `dotenv.config()`, which loads the worktree `backend/.env` into `process.env` without overwriting inline flags. The key therefore reaches rung 3 in a normally started backend. Harness cases passed the key inline via `env`, matching that path.

## 2. Key presence (all values masked)

| Source | `GOOGLE_BOOKS_API_KEY` | `EVIDENCE_ORACLE_ENABLED` | `EVIDENCE_ORACLE_GOOGLE_BOOKS` |
|---|---|---|---|
| Parent `backend/.env` (`/home/agaseeyyy/Documents/projects/personal/syllabus-system/backend/.env`) | **present** — len **39**, prefix `AIza<MASKED>` | absent | absent |
| Feature worktree `backend/.env` (`…/syllabus-system-book-selection/backend/.env`) | **present** — len **39**, prefix `AIza<MASKED>` | absent | absent |
| Shell environment (`process.env` before dotenv) | **absent** | — | — |
| Prod VPS `~/projects/syllabus-system/backend/.env` (read-only SSH) | count **0** | count **0** | count **0** |

Both local key lines are byte-identical (sha256 prefix `5856d393289ea495` for each). Prod has no key and no flags: the oracle remains flag-off there. Nothing was written to any `.env`.

## 3. Raw Google Books API (masked; `raw-api.json`)

All responses **HTTP 200, no `error` envelope, no 429 / `RESOURCE_EXHAUSTED` observed** across 4 raw + ~10 harness live calls.

| Query ISBN | `totalItems` | First volume `industryIdentifiers` | `searchInfo.textSnippet` |
|---|---|---|---|
| `9781118906584` (task-specified Duckett edition) | 1 | `1118906586` / `9781118906583` — **not** the queried ISBN | **absent** (volume is `_C5BswEACAAJ` "Annual Plant Reviews", David C. Logan) |
| `9781119149224` (catalog Duckett `PHP & MySQL`) | 1 | `1119149223` / `9781119149224` — exact match | **present**, 249 chars |
| `9781789661224` (catalog Packt `Digital HR strategy`) | 1 | `1789661226` / `9781789661224` — exact match | **present**, 142 chars |
| `9789350141700` (catalog `Data communication networks`) | 0 | — | — |

Key observations: `isbn:` search is **not exact** — a one-digit-different ISBN can be returned as the sole hit (the `…583` near-miss of `…584`). That makes the identity gate load-bearing, not ceremonial. `textSnippet` is **not reliably present** (1 of 3 returned volumes had none).

## 4. Rung-3 direct module matrix (`rung3-results.json`, verbatim attempts)

Books were forced thin (`rawData.tableOfContents = []`, `chunks = []`); identity resolved via `isbn13` in every case. `ISO` = `EVIDENCE_ORACLE_ZENODO=false`, `EVIDENCE_ORACLE_OPENLIBRARY=false` so Google is the only ladder rung; "defaults" cases leave both at their defaults (true).

| Case | Source | Attempts (verbatim) | Lines | Provenance / cache |
|---|---|---|---|---|
| `packt-defaults` | real | `zenodo:not_applicable`, `openlibrary:no_admissible_hits{hits:0}`, `google_books:ok{lines:1,volumes:1}` | 1 | `oracle_google_snippet`; 2 fetches; 1 cache row |
| `duckett-defaults` | real | `zenodo:not_applicable`, `openlibrary:no_admissible_hits{lines:0,rejected:3,hits:3}`, `google_books:ok{lines:1,volumes:1}` | 1 | same; 2 fetches; 1 cache row (Open Library rejected all 3 hits — its edition gate works) |
| `duckett-google-only` | real | `zenodo:disabled`, `openlibrary:disabled`, `google_books:ok{lines:1,volumes:1}` | 1 | 1 fetch; 1 cache row |
| `packt-google-only` | real | `zenodo:disabled`, `openlibrary:disabled`, `google_books:ok{lines:1,volumes:1}` | 1 | 1 fetch; 1 cache row |
| `datacom-google-only` | real | `zenodo:disabled`, `openlibrary:disabled`, `google_books:no_admissible_volumes{lines:0,volumes:0}`, `publisher:disabled` | 0 | `skippedReason=no_admissible_external_evidence`; 0 cache rows |
| `real-near-miss-isbn` (`isbn13` overridden to `9781118906584`) | real | `google_books:no_admissible_volumes{lines:0,volumes:1}` | 0 | live near-miss volume rejected by the ISBN gate; 0 cache rows |
| `stub-identity-mismatch` (mismatched volume **with** topic-matching snippet) | stub | `google_books:no_admissible_volumes{lines:0,volumes:1}` | 0 | direct `identityGateGoogle(wrongItem, identity)` = **false**; 0 cache rows |
| `stub-identity-accept` (wrong + exact-ISBN volume) | stub | `google_books:ok{lines:1,volumes:2}` | 1 | gate: wrong **false**, right **true**; only the right volume's line accepted |

Accepted lines (≤12-line cap; each is a single collapsed snippet):
- `PHP & MySQL`: "Written by best-selling HTML & CSS and JavaScript & jQuery author Jon Duckett, this book uses a unique visual approach, with step-by-step instructions, practical code examples and pro tips that will teach you how to build modern database …" — locator `google:Z4ShuQEACAAJ#textSnippet`.
- `Digital HR Strategy`: "Build an HR strategy that leverages the potential of digital transformation and new technologies to improve employee and business performance." — locator `google:37qUxAEACAAJ#textSnippet`.

Provenance on every accepted line (identical shape across cases): `basis: oracle_google_snippet`, `method: google_volumes`, `license: null` (no attribution note implemented for this rung), `pageIdentity: {kind:"product_snippet", pageRef:null}`, `matchedIdentity: {via:"isbn", value:<isbn13>, proof:{isbn13:<isbn13>}}`, `checksum: sha256(text)`, `retrievedAt` ISO timestamp, `sourceUrl` = the volumes URL **with the key embedded** (masked in artifacts; see D1 below).

**Negative-test honesty:** the gate correctly rejects (0 lines) in all three negative cases, including a real near-miss ISBN and a stubbed mismatched volume carrying a topic-matching snippet. However the attempts array never says `identity_rejected` or gives a reason — it only says `no_admissible_volumes`, which is indistinguishable from "no volume found" or "no snippet". See D2.

## 5. Cache receipt (`cache-first-then-hit`)

- First collect: `fromCache:false`, **1 fetch**, 1 accepted line, 1 tagged `book_chunk` row written (`chunkIndex:1`, `pageIdentity.oracleIdentity:45629ccb04e3e3e8`, `prov.method:google_volumes`).
- Repeat with a fresh oracle whose `fetchImpl` throws on any call: `fromCache:true`, **0 fetches**, attempts `[{source:"cache",status:"hit",lines:1}]`, identical line text, **`secondFetchCalls: 0`**.
- Cleanup deleted the 3 harness books' tagged rows (`1 + 1 + 0`); a final global `SELECT count(*)` over `pageIdentity->>'oracle' = 'true'` returned **0**. No user-draft or other row touched; DB is the local clone `syllabus_catalog_prod_clone_20261103`.

## 6. E2E receipt (blocked, not run)

- Fresh clone `oracle_google_rung_e2e_web3` created from the established seed `oracle_smoke_web3_20261125`; seed hash unchanged. The requested source draft `cmwv2rcwh0002ucsek6y6vzdl` is **absent locally** (same as §126/§127), so the substitution is explicit in `e2e-clone.json`.
- Candidate server started from the feature worktree `backend/` with inline `PORT=5001 HOST=127.0.0.1 EVIDENCE_ORACLE_ENABLED=true EVIDENCE_ORACLE_GOOGLE_BOOKS=true` (PID 499040; `/proc/<pid>/environ` confirmed all four values) and **stopped** with SIGTERM (exit 143). `:5000` (PID 490530) was listening before and after and was never touched.
- Blocker: all 9 available session cookies returned **401** on `GET /api/v1/syllabus/oracle_google_rung_e2e_web3`; `QA_EMAIL`/`QA_PASSWORD` are absent from the shell and both `.env` files. **No generation job was submitted**, so there are no events, no summary and no "week served by google_books" result. Receipt: `e2e-attempt.json`. This matches §127, where the optional E2E was skipped for the same reason.

## 7. Verdict per book type

| Book type | Rung-3 outcome |
|---|---|
| Thin, DOI-bearing | Google rung is **not applicable** in practice: `resolveIdentity` prefers the single DOI, and `fetchGoogleBooks` would query `"title"+inauthor:author`; the DOI rungs run first when enabled. Not exercised here (no key effect). |
| Thin, valid ISBN13 present in Google Books **with** snippet | **Yes** — 1 provenance-tagged line per week, identity-gated on exact `industryIdentifiers` match, cached 7 days at zero further fetch cost. Confirmed for Duckett `9781119149224` and Packt `9781789661224`. |
| Thin, valid ISBN13 but no volume / no snippet / off-topic snippet | **No** — honest `no_admissible_external_evidence`, 0 lines. Confirmed for `9789350141700` and the `…584` near-miss. |
| Non-thin (ToC or chunks present) | **Skipped** before any rung (`not_thin`, `:601`); unaffected by this key. |

Even when a line is accepted it is provider-generated product copy (Duckett's accepted line is publisher marketing prose, not a quoted page), so it is weak evidence. The judge/§112 gate is unchanged and still decides admissibility; §126/§127 observed all live verdicts as `unsupported`.

## 8. Findings — reported only, NOT implemented

**D1 (HIGH, security): the API key is persisted in the cache and in provenance.** `evidence-oracle.js:458` builds `sourceUrl` with `&key=${encodeURIComponent(key)}`; `:474` passes that same `sourceUrl` into `makeRecord`; `:558` writes `record.provenance?.sourceUrl` into `book_chunk.sourceUrl`; `:534` restores it on cache hits. The raw key therefore lives in the DB (and in any oracle diagnostics/evidence payload) whenever rung 3 succeeds — our harness rows were masked in artifacts only and were deleted in cleanup. **Proposed fix (not applied):** keep one key-free URL for provenance/persistence (strip `([?&]key=)[^&]*` or build the display URL before appending the key) and use the keyed URL solely as the `ctx.get()` argument; optionally scan/purge existing tagged rows. Also consider restricting the key in Google Cloud Console by IP/API.

**D2 (LOW, observability): rung 3 never emits `identity_rejected`.** `identityGateGoogle()` (`:483-490`) returns a bare boolean; the loop `continue`s silently at `:469`; the only attempt pushed is `no_admissible_volumes` at `:480`. The task's expected `identity_rejected` + reason is therefore not observable (though the gate *does* reject — 0 lines in all negatives). **Proposed fix (not applied):** count gate failures and, when `records.length === 0 && volumes > 0`, push `{source:"google_books",status:"identity_rejected",detail:"isbn_or_title_mismatch",rejected,volumes}`, mirroring `titleRejectAttempt()` at `:258-261`.

No wiring bug was found, so per instruction no code was changed; no backend restart is needed.

## 9. Quota / terms note

- **Observed:** every call returned 200; no 429, no `error.errors[].reason = rateLimitExceeded`, no `RESOURCE_EXHAUSTED`. The free tier is project/day-quota-controlled (Console → APIs & Services → Quotas; Google's usage doc does not fix a number on the page). On exhaustion the module's `get()` would throw on `!response.ok` (`:588`) and `fetchGoogleBooks` would classify it as `quota_unavailable` with detail `HTTP 429 for <masked URL>` (`:462-464`).
- **`textSnippet` is unreliable:** 1 of 3 returned volumes lacked it; `fetchGoogleBooks` silently drops such volumes (`:470-472`). Provider may also return a near-miss ISBN for `isbn:` queries, so exact identity matching is mandatory.
- **Synthetic-data caveat:** the snippet is provider-generated product copy, not verified book text. The identity proof is code path `identityGateGoogle()` (`:483-490`): `const ids = (item.volumeInfo?.industryIdentifiers ?? []).map(entry => normalizeIsbn(entry?.identifier));` then `if (identity.via === "isbn" && ids.includes(identity.value)) return true;` (title+author fallback for non-ISBN identities). Acceptance additionally requires `line.length >= 12 && lineMentions(line, ctx.topic)` (`:472`). Cache writes are tagged `oracle:true` and reversible (`:542-565`).

## 10. Recommendation

**Keep `EVIDENCE_ORACLE_ENABLED` absent/false in production for now.** Rung 3 is real and correctly identity-gated, but: (a) D1 leaks the key into persisted data and must be fixed first; (b) yield is 1 marketing-snippet line per eligible book and does not change judge verdicts on its own; (c) optional E2E is still unverified. When re-evaluating, fix D1 and D2, restrict the key in Console, then re-run a live E2E with a valid QA session to confirm a week is actually served by `google_books` evidence.

**Caveats:** no code/test change, no env edit, no prod write, no user-draft write; E2E blocked (§6); snippets are weak, provider-generated evidence; pre-existing untracked files in both worktrees were left untouched.
