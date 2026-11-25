# §129 — Google Books key hygiene (D1 + D2 from §128)

**Verdict:** the key is now confined to the outbound `ctx.get()` call. Provenance, `book_chunk.sourceUrl`, cache metadata, `attempts[]` and diagnostics are key-free. Rung 3 now reports reasoned `identity_rejected` attempts. Oracle remains **DISABLED** in production (`EVIDENCE_ORACLE_ENABLED` absent, `gk=0 oe=0 og=0`); no prod env or DB was modified. One revertible code commit `a8d9104e`, one docs commit. Rollback = `git revert a8d9104e`.

Artifacts in this directory (receipts): `sweep.mjs`, `db-sweep.json`, `log-sweep.cjs`, `log-sweep.json`, `live-verify.cjs`, `live-verify.json`, `live-verify.log`, `artifact-audit.cjs`, `REPORT.md`, `HANDOFF-129.md`. Every artifact passes through a masker; `artifact-audit.cjs` reports **0** unmasked `AIza` tokens and **0** unmasked credential query values across all files. No key value or fragment beyond `AIza<MASKED>` appears in any command output, log or artifact.

## 1. Start state and refs

`git fetch Agaseeyyy`: `Agaseeyyy/main` = `034784fd`, `Agaseeyyy/feature/concept-match-judge-tier` = `034784fd`; parent `main` worktree and this feature worktree (`fix/concept-match-judge-tier`) both = `034784fd`. Verified before any write. All ref moves were FF-only (no force). The `evidence-oracle` worktree (`373b8552`) was left untouched.

## 2. D1 — key-free persistence (HIGH)

File: `backend/src/modules/ai/references/evidence-oracle.js` (final line numbers).

| Boundary | Before → after |
|---|---|
| Sanitizer (new) | `:91` `sanitizeSourceUrl(url)`; `:109` `redactUrlText(text)` |
| Google keyed URL | `:491` keyed `fetchUrl` built; `:492` key-free `sourceUrl` sibling; **`:494` the keyed URL is passed only to `ctx.get()`** |
| Provenance | `:299` `makeRecord()` stores `sanitizeSourceUrl(prov.sourceUrl)` — universal for all four rungs |
| Cache read | `:595` `readCache()` sanitizes the restored `sourceUrl` (covers legacy keyed rows) |
| Cache write | `:604` DELETE key set sanitized; `:617-620` both the `sourceUrl` column and the embedded `pageIdentity.prov.sourceUrl` sanitized |
| Errors/events | all 10 `detail:` sites and the fetch wrapper (`:655`) and non-OK URL (`:659`) use the redactors, so a transport error quoting the keyed URL cannot escape into `attempts[]` |

**Rule set.** `sanitizeSourceUrl` removes query parameters named (case-insensitively) `key`, `api_key`, `apikey`, `token`, `access_token`, including percent-encoded names and repeated occurrences; benign parameters are preserved **byte-for-byte**, and URL fragments are preserved. URLs without a query are returned unchanged. `redactUrlText` masks credential query **values** as `key=<REDACTED>` and any `AIza…` token as `AIza<MASKED>`, then caps at 160 chars (same bound as before). DOI/landing/publisher paths need no separate change: every rung's provenance passes through `makeRecord()` → `writeCache()` → `readCache()`, so the boundary is universal. Rung order/toggles/defaults, budgets, cache TTL, line extraction, planner hook, §112 judge, citations and flags are unchanged.

## 3. D2 — reasoned identity rejection (LOW)

Mirrors `titleRejectAttempt()` (`:289-291`). `fetchGoogleBooks` collects a reason for each gate failure (`:502-505`) via `googleIdentityReason()` (`:535`):

- volume with identifiers that do not match → `isbn_mismatch`
- volume with no identifiers (ISBN identity) or no title (title+author identity) → `no_volume`
- title+author volume with a different title → `title_mismatch`

`:525-530` emits `{source:"google_books", status:"identity_rejected", detail:<reason>, reasons:[…], rejected:N, volumes:N}` when no line was accepted and at least one volume was gate-rejected. `:532-533` keeps `no_admissible_volumes` for the truly-empty (`items:[]`) and no-snippet cases. `ok` keeps its original shape. `skippedReason` semantics are unchanged.

## 4. Tests

| Gate | Result |
|---|---|
| `ai-evidence-oracle.test.js` + `ai-evidence-oracle-integration.test.js` (§117) | **26/26 pass** — 20 existing + 6 new |
| `ai-topic-evidence-evaluation.test.js` (byte-pin) + `ai-citation-unified-chain.test.js` | **35/35 pass** |
| Full backend suite, after | 2101 tests, 2040 pass, **54 fail**, 7 skipped |
| Full backend suite, baseline (two files reverted to HEAD) | 2095 tests, 2034 pass, **54 fail**, 7 skipped |
| Failure-set diff | **identical** → zero new failures; +6 new passing tests |
| `npx eslint src/modules/ai/references/evidence-oracle.js tests/ai-evidence-oracle.test.js` | **clean** (exit 0) |

New unit cases: sanitizer strips each of the five credential params plus repeats/encoded names/uppercase and preserves benign params, fragments and null; persistence boundary records the outbound URL as keyed while provenance, `attempts`, live `book_chunk` INSERT values and cache metadata contain no `key=` / no `AIza`; error path masks a keyed HTTP 429; cache read sanitizes a legacy keyed row; D2 matrix (wrong ISBN, no identifiers, empty, passing) and title+author mismatch.

## 5. Masked DB + log sweep

| Check | Count |
|---|---|
| Oracle-tagged rows (`pageIdentity->>'oracle' = 'true'`) | **0** (matches §128) |
| `book_chunk.sourceUrl` with `key=` / `api_key=` / `apikey=` / `access_token=` / `AIza` | **0** |
| `book_chunk.pageIdentity` jsonb with the same markers | **0** (also 0 restricted to oracle-tagged rows) |
| Other jsonb/text columns scanned (`book.sourceUrls`, `email_outbox.attempts`) | **0** hits |
| `/tmp/opencode/backend-main.log` | 7 lines, **0** match (no line numbers to report) |
| `~/.pm2/logs/*` | directory absent — 0 files |

No hit exists, so no location class and no value to report. DB = local clone `syllabus_catalog_prod_clone_20261103` via `DATABASE_URL` in the feature worktree `.env` (never printed).

## 6. Live receipt (real Google call, direct module)

Duckett `cmtsgcrwr005lcz8kyyxcgti4`, ISBN13 `9781119149224`, forced thin, topic `PHP MySQL database queries`, Google-only ladder:

- First call: `fromCache=false`, **1 fetch**, **1 line extracted**, **1** tagged `book_chunk` row. Persisted `sourceUrl` = `https://www.googleapis.com/books/v1/volumes?q=isbn%3A9781119149224&maxResults=3` — **no key, no `AIza`**. All persisted provenance, attempts and row JSON scanned: 0 key tokens.
- Repeat with a throwing `fetchImpl`: `fromCache=true`, **0 fetches**, `fetchImplCalls=0`, identical line text.
- Cleanup deleted **1** harness row; global oracle cache count **0** afterwards. `VERDICT PASS`.

## 7. Deploy convergence

| Item | Receipt |
|---|---|
| FF pushes | `034784fd..a8d9104e` → `Agaseeyyy/feature/concept-match-judge-tier` and `Agaseeyyy/main` |
| Parent checkout `main` | FF `034784fd..a8d9104e`, clean for the two touched files |
| Local backend | old PID `490530` stopped; new PID **`517075`**, cwd parent `backend`, `/proc/517075/fd/{1,2}` → `/tmp/opencode/backend-main.log`; `/api/v1/book-lookup/healthz` → **200** |
| Prod (`my-oracle-vps`, `/home/ubuntu/projects/syllabus-system`) | HEAD **`a8d9104e`**, subject matches code commit, `DIRTY=0` — auto-deploy converged |
| Prod flags (count only) | `GOOGLE_BOOKS_API_KEY` **0**, `EVIDENCE_ORACLE_ENABLED` **0**, `EVIDENCE_ORACLE_GOOGLE_BOOKS` **0** (all absent; prod env untouched) |
| Prod health | `https://cspc-sam.agatech.dev/api/v1/book-lookup/healthz` → **200** |
| Local key | present in untracked `backend/.env` (feature + parent), length 39, prefix `AIza<MASKED>` — unchanged, never printed |

## 8. Rotation recommendation

**NO** — live DB sweep, log sweep and artifact audit all returned 0, and production has no key. **Caveat:** §128 confirmed transient persistence in harness rows that were subsequently deleted; if DB backups or WAL snapshots from that window are retained outside the live tables, rotation is prudent as a precaution. Optional hardening: restrict the key by IP / API in Google Cloud Console. No rotation was performed here.

## 9. Caveats

- Full suite has 54 pre-existing failures (semester gate, templates, docx, imports, etc.) with an **identical** set before and after this change; none are oracle tests.
- Optional E2E remains unverified (no valid QA session locally), as in §127/§128 — no generation job was submitted.
- Pre-existing user changes (`frontend/next.config.ts`, two `test-records/*/backend-server.log` files, many untracked receipts) were left untouched and not committed.
- Oracle stays disabled in production; no rung-toggle, budget, cache-TTL, judge, citation or flag change.
