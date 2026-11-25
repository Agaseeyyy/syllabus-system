# §141 — Book-id guard fix + clean section-concurrency A/B

**Mode: implement + live A/B.** Repo `/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection`; HEAD before this change **`826624429e41b3548e4106a9e03f69aa428f03ae`** verified in both worktrees and `Agaseeyyy/main` after `git fetch Agaseeyyy` (FF-only, never force). DB `syllabus_catalog_prod_clone_20261103`. Off-limits drafts were **clone sources only**; source hash before/after `fdd4518…` unchanged, zero proposals applied. Local `:5000` flags `CITATION_ASSUME_CONTEXT=true`, `EVIDENCE_ORACLE_ENABLED=true` **untouched**; candidate `:5001` used inline `EVIDENCE_ORACLE_ENABLED=false`. Candidate stopped, clone deleted, no migrations/schema/config changes.

## 1. Numbers first

| Check | Result |
|---|---:|
| Guard root cause | Pre-existing `additional-reference-view.js:22-27` Zod enum/max + `:56-57`/`:68-69` `AppError` throws; **byte-identical between base `205ea2bd` and §140 HEAD** |
| Blast radius before fix | Whole run aborts: call site `generate-chunked.js:991-993` awaits the view; error becomes the job's `failed` event (§140 L1/L4 receipts) |
| Fix | Tolerant by default: drop unrecognized/duplicate/over-limit ids + emit `book_selection_guard: dropped N unrecognized/extra book id(s)`; one retry on malformed output; otherwise skip the view at section level. `BOOK_SELECTION_GUARD=strict` restores fail-closed |
| New focused tests | **11/11 pass**; adapted 3 existing strict-contract tests to state `guardEnv:"strict"`; `ai-additional-reference-view 6/6`, `ai-phase2-section-passes 16/16` |
| Existing suites | **zero new failures** vs clean HEAD: topic-evidence 26/26, unified-chain 9/9, refusals 48/48, over-match 13/13, scaled-cap 9/9, no-reviewable 14/14, phase1 15/15, phase2 16/16, job-deadline 5/5, chunk-retry 3/3; week-gap 22 pass/8 fail = §140 baseline (8); 3 other suites compared file-by-file at clean HEAD: identical counts |
| eslint | clean (exit 0) on all touched files |
| **A/B (3 live runs, 9-group full/auto, oracle off)** | A1 c=1 **109.6 s**, A2 c=2 **99.0 s**, A3 c=2 repeat **107.4 s** → A2−A1 **−10.6 s (−9.7 %)**; A2/A3 variance 8.4 s. **No ≥30 s win** |
| Guard events in A/B | **0** in all three; zero retries, zero `bookIds` aborts, all jobs `done` with 9-group proposals |
| Verdict | **Recommend keeping the default at `AI_SECTION_CONCURRENCY=1`.** c=2 saves ~6–11 s inside provider variance and does not clear the 30 s bar |

## 2. Task A — diagnosis

### 2.1 Exact rules and location

| Guard | Pre-fix file:line | Rule | Failing receipt |
|---|---|---|---|
| Provider-output schema | `backend/src/modules/ai/generation/additional-reference-view.js:22-27` | `bookIds: z.array(z.enum(books.map(book => book.id))).max(REFERENCE_TOTAL_ENTRIES)` (15) + `.refine(ids => new Set(ids).size === ids.length)`; whole payload `.strict()` | L1: `AI output failed validation: selections.0.bookIds.5 — Invalid option: expected one of "cmu1noiv…"\|…` (`L1-job.json:103,334`, `L1-events.json:75`) |
| Book-limit (per view) | same file `:53-58` (throw at `:57`) | `existingBooks.length + additions.length > REFERENCE_TOTAL_ENTRIES \|\| supplementary > SUPP_MAX_CITES (5)` → `AppError(…, 422)` | L4: `The additional-reference selection exceeds the book limits…` (`L4-job.json:108,329`, `L4-events.json:80`) |
| Book-limit (combined) | same file `:67-70` (throw at `:69`) | combined `allReferences.length > 15` or supplementary `> 5` | not triggered in §140 |
| Validation wrapper | `backend/src/modules/ai/llm/parse-validate.js:266-282` | turns ZodError into `AppError(status="AI_INVALID_OUTPUT")` with the `AI output failed validation:` message | L1 |

`z.enum` is built from `plans[].selectedBooks` — i.e. the assessed catalog pool for *this* request. An id outside that set (a hallucinated catalog id, or a real id from a different request's pool) is rejected at array index 5. L4's failure is a **count overflow**, not an unknown id: the model chose a legal but too-large set on top of authored entries.

### 2.2 Raw output

The full rejected JSON was **not persisted** by the harness. The only raw trace is §140 candidate log `/tmp/opencode/backend-phase2-candidate1.log:91`: `[ai/parse-validate] LLM bad payload: len=322 status=unknown head={"selections":[{"key":"suggested_additional_references","bookIds":["cmu1j2t6d01al9g8kdbhbzzku","cmu1n9c9007dof18ker…` (120-char cap), plus the Zod path `selections.0.bookIds.5`. The offending id's value is therefore unknown; its **index and class** (not in allowed set) are certain. L4's raw output was valid JSON; its guard message is verbatim in the job receipt.

### 2.3 Reproduction and pre-existing proof

| Evidence | Result |
|---|---|
| `git diff 205ea2bd..HEAD -- …/additional-reference-view.js` | **empty** — §140 did not touch either guard |
| `git diff 205ea2bd..HEAD -- …/generate-chunked.js` | only adds the `runSectionPasses` import; `renderAdditionalReferenceViews` call at `:991-993` unchanged |
| Executor position | view runs **once after** all section passes settle (`generate-chunked.js:981-1003`), never inside a section pass; `AI_SECTION_CONCURRENCY` cannot change its input set |
| Live c=1 strict (pre-fix) | `PRE-C1-STRICT` job `12c0dc4d…`, **done**, 9 groups; `phases[]` has no `section.*` entries → legacy sequential switch live |
| Live c=2 strict (pre-fix) | `PRE-C2-STRICT` job `b3bc3c70…`, **done**, 9 groups; two `section.*` entries → parallel wave live |
| Deterministic unit proof | strict-mode test with `bookIds:["b-0","invented-2026"]` throws `AI output failed validation`; same output under both `AI_SECTION_CONCURRENCY=1` and `2` produces identical sanitization/events (new test) |

**Honest caveat:** both live strict reproductions succeeded — the bad model output is nondeterministic and did **not** re-trigger on demand. The failure class is proven by the verbatim §140 receipts, the unchanged source diff, and deterministic unit tests; not by a fresh live failure.

### 2.4 Classification and blast radius

L1 = **hallucinated/unrecognized id** (index 5 outside the allowed enum); L4 = **count overflow** (legal ids, too many); no malformed-schema failure was observed in §140. Before the fix **the whole job aborted** — no proposal, all completed sections/citations discarded (`proposalCount: 0`, terminal `failed`). After the fix a bad selection degrades to a dropped candidate list or a skipped view; weekly citations, §112 judge, evidence gates and citation validation are untouched.

## 3. Task B — fix

Single file changed in production code: `backend/src/modules/ai/generation/additional-reference-view.js`.

- Prompt still uses the **strict** schema (model is still told the allowed ids and the 15-book cap). Only `responseSchema` loosens to `z.array(z.string())` in tolerant mode, so the bad ids can be removed after the answer instead of killing the job.
- `sanitizeSelectionBookIds` drops ids outside `books`, duplicates, and anything past `REFERENCE_TOTAL_ENTRIES`; emits the exact `book_selection_guard: dropped N unrecognized/extra book id(s)` event. Dropped ids never reach `chosen`/`additionsById`, so they cannot become citations.
- `additionsWithinLimits` truncates additions to the 15-total / 5-supplementary bounds **without removing authored entries**; over-limit views that are already authored past a bound skip the view with a `section failed` event instead of aborting.
- Structurally malformed output (`AI_INVALID_JSON` / `AI_INVALID_OUTPUT` / ZodError / 422) gets **exactly one** retry with the rejection text fed back; a second failure emits `book_selection_guard: section failed after one retry …` and returns with `result`/evidence unchanged. Transport errors (429, TTFB, abort) still propagate.
- `BOOK_SELECTION_GUARD=strict` (case-insensitive; only literal `strict`) uses the original schema, single attempt and original throws — fail-closed. Default/unknown value = `tolerant`.
- No schema/migrations/`ai_config`, no changes to §112 criteria, judge, rescue policy, `phases[]`, or the §140 executor.

## 4. Task C — clean A/B (live receipts in `ANALYSIS.json` and `*-job.json`)

All three runs: clone `bookguard141_full_clone` (reset from the same off-limits 9-group source before each run), `mode=full`, `auto=true`, oracle off inline, no proposal applied.

| Run | `AI_SECTION_CONCURRENCY` | Wall | Sections | `[llm-client]` | Judge calls | Coverage (cited/total weeks; CARE) | Groups | Guard events / retries | Status |
|---|---:|---:|---:|---:|---:|---:|---:|---|---|
| **A1** | 1 (legacy) | **109.6 s** | 107.2 s (no `section.*` phases) | 84.5 s / 22 calls | 9/32 | 8/13; 0 CARE weeks, `reasons=[]` | 9 | 0 / 0 | done |
| **A2** | 2 | **99.0 s** | 96.1 s (2 `section.*` phases) | 75.7 s / 27 calls | 14/32 | 7/11; 0 CARE weeks, `reasons=[]` | 9 | 0 / 0 | done |
| **A3** (A2 repeat) | 2 | **107.4 s** | 102.6 s (2 `section.*` phases) | 78.7 s / 27 calls | 14/32 | 11/11; 0 CARE weeks, `reasons=[]` | 9 | 0 / 0 | done |

- A2−A1 = **−10.6 s (−9.7 %)**; A2 vs A3 spread = 8.4 s (8.5 %), i.e. the measured delta is inside run-to-run variance. c=2 mean 103.2 s vs A1 109.6 s = **−6.4 s**.
- Success criterion met: no run aborted on book ids; all produced 9-group `done` proposals; guard/retry events zero. No 429 and no `parallel_strike` in any candidate log.
- Coverage is not strictly comparable as a ratio because full/auto generated a different number of weeks (13 vs 11); cited-week indices/statuses and `reason` codes are all `[]` in every run, and CARE weeks are 0 in all three. Judge-call counts differ with the generated content (9 vs 14/14), not with the guard.
- **Decision:** concurrency 2 does **not** save ≥30 s. Recommend keeping the default at `1`. This change does not flip that default.

## 5. Task D — undo

Single revertible commit: the commit that carries this report (exact id: `git log -1 --format=%H` on `fix/concept-match-judge-tier`; also written to `COMMIT_ID.txt` after commit). `git revert <id>` restores the strict schema, the throws and the original tests — **including** the strict guard — with no migration to unwind.

| Switch | Default | Effect |
|---|---|---|
| `BOOK_SELECTION_GUARD=strict` | `tolerant` | Exact pre-§141 fail-closed behavior |
| `AI_SECTION_CONCURRENCY=1` | 2 | Legacy sequential wave; no `section.*` phases, no strike |
| `AI_JUDGE_CONCURRENCY=1` | 3 | §139 judge kill switch (untouched) |
| `CITATION_RESCUE_POLICY=legacy` | adaptive | §139 rescue kill switch (untouched) |

Live proof: `switch-proof.cjs` against the shipped module — strict → `AI output failed validation: selections.0.bookIds.0 — Invalid input: expected "allowed-book"`, no event; unset → no throw plus `book_selection_guard: dropped 1 unrecognized/extra book id(s)`. Candidate `/proc/<pid>/environ` receipts (see `env-receipts.json`) show c=1/c=2 and strict/tolerant per run. `phases[]` shows zero `section.*` entries at c=1 and two at c=2. No drafts written, no proposal applied, no config changed.

**Exact unwind:** `git revert <commit-id>` → FF push → restart `:5000` → optionally set `BOOK_SELECTION_GUARD=strict`, `AI_SECTION_CONCURRENCY=1`. See §7 below.

## 6. Tests

| Suite | Result |
|---|---:|
| `ai-book-selection-guard.test.js` (new, 11 tests) | 11/11 — drop+event, truncate+event, dedupe, supplementary overflow, retry-once then section failure, retry success, strict fail-closed, combined limit, concurrency independence, purity |
| `ai-additional-reference-view.test.js` | 6/6 (3 strict-contract tests now pass `guardEnv:"strict"`) |
| `ai-phase2-section-passes.test.js` (§140) | 16/16 |
| `ai-phase1-latency.test.js` (§139) | 15/15 |
| topic-evidence / unified-chain / refusals / over-match / scaled-cap / no-reviewable / job-deadline / chunk-retry | 26, 9, 48, 13, 9, 14, 5, 3 all pass |
| week-gap | 22 pass / 8 fail = §140 baseline 8 |
| 3 file-by-file clean-HEAD comparisons | identical pass/fail counts |
| eslint on touched files | clean (exit 0) |

## 7. Deploy and unwind commands

Verified procedure (FF-only, no force):

```bash
cd /home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection
git add backend/src/modules/ai/generation/additional-reference-view.js \
        backend/tests/ai-additional-reference-view.test.js \
        backend/tests/ai-book-selection-guard.test.js \
        test-records/bookids-guard-fix
git commit -m "fix(ai): tolerate unusable book ids in additional-reference views"
git push Agaseeyyy HEAD:fix/concept-match-judge-tier
git push Agaseeyyy HEAD:main
cd /home/agaseeyyy/Documents/projects/personal/syllabus-system
git fetch Agaseeyyy && git merge --ff-only Agaseeyyy/main
# restart local backend with stdout/stderr redirected
kill <old-:5000-pid>
cd /home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend
nohup node server.js > /tmp/opencode/backend-main.log 2>&1 &
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:5000/api/v1/book-lookup/healthz
```

Prod auto-deploys from `Agaseeyyy/main`; confirm with `git log -1` on the VPS and `/api/v1/book-lookup/healthz` 200. Post-deploy verification is written to `DEPLOY-VERIFICATION.md` (generated after the commit so this commit stays single and revertible).

**Undo:**

```bash
cd /home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection
git revert <commit-id>                 # no migrations, no config, no draft writes
git push Agaseeyyy HEAD:fix/concept-match-judge-tier
git push Agaseeyyy HEAD:main
# inline, no redeploy needed:
BOOK_SELECTION_GUARD=strict AI_SECTION_CONCURRENCY=1
# restart :5000 as above; healthz must be 200
```

## 8. Caveats

- The two §140 failures were not re-triggered live; model output varies run to run. Root cause is established from verbatim receipts + unchanged-source diff + deterministic tests, not from a fresh live failure.
- The raw rejected JSON was never fully persisted (120-char console head only), so the exact hallucinated id value is unknown; its array index (5) and violation class are certain.
- Three live runs is a small A/B sample; judge verdicts rotate (§132/§137) and full/auto generates a different week count per run, so coverage ratios are not directly comparable.
- The one-retry path is exercised by unit tests; no live malformed-output retry occurred in A1–A3.
- `phases[]` still renders as one opaque UI step; mapping per-section entries into the UI remains deferred from §139.
