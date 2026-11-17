# Expanded test batch 2 — working notes

Branch `feature/user-book-selection`, HEAD `486f1fc8` (same code as deployed prod).
DB `syllabus_catalog_prod_clone_20261103` (guard verified before every DB read; SELECT-only
except the S3 applies, restored byte-for-byte after).
Backend :5000 = PID 741192, log `/tmp/opencode/retest-r12/backend-c23.log` (ground truth).
Provider: deepseek-v4-1-flash-1017 via https://api.mistral.ai/v1 (provider openai.chat).
Draft `cmweqs6rl0002u9senxnps20m` (IT 1211 / Networking 2, 15 Learning Plan rows, 78 PROPOSED at start).
Cookie refreshed via repo-root `.refresh-login.mjs` copy before each phase; curl used
`-H "Cookie: ..."`, never `-b`.

## S1 — Concurrency + poll resilience (gap 7)

### S1.1 Two parallel submissions (cc-1 / cc-2)
Both launched simultaneously against draft `cmweqs6rl0002u9senxnps20m`, canonical case:
instruction `Add the selected books to Weeks 5-6 of the Learning Plan.`,
books `cmua6pvec021hfu8kj5qnmfaw,cmu1j0cma018b9g8k0cl0vf4b,cmu7buefd025n7q8k2gc8hutj`,
exclusive true, segment, learning_plan.

| tag | jobId | terminal | elapsed | proposal | clarification |
|---|---|---|---|---|---|
| cc-1 | `cc251b75db36a35c7301a42c` | done | 30s | `prop_a2f6b573af043e411c514e2d` (PROPOSED) | unsupported `[cmu1j0cma…]` |
| cc-2 | `84e6db8e8f9e37fec1d7f844` | done | 30s | `prop_e28430706519268b8a25ab83` (PROPOSED) | unsupported `[cmu1j0cma…]` |

Both reached terminal `done`, each created one PROPOSED proposal. Both canonical:
supported `[cmu7buefd…, cmua6pvec…]`, unsupported `[cmu1j0cma…]`, reason
`requested_addition_count_unmet`.
Hydration: the pending endpoint orders `createdAt desc` (take 5), and the UI hydrates
`proposals[0]` — i.e. the NEWEST (cc-2, createdAt 07:57:35.197 vs cc-1 07:57:34.944).
The older cc-1 is API-reachable but banner-invisible. **Latest-only hydration limitation
confirmed unchanged** (`listPendingAiUpdates` → `orderBy createdAt desc`; frontend
`pending.proposals[0]`).

### S1.2 Stale-accept (two PROPOSED pending, accept the OLDER)
Accepted the OLDER proposal `prop_a2f6b573af043e411c514e2d` (cc-1) via
`POST /api/v1/syllabus/cmweqs6rl0002u9senxnps20m/ai-updates/prop_a2f6b…/apply` `{groupIds:["group_1"]}`.

- **HTTP 200** — NOT a 409/410. Both proposals were generated against the *same, unchanged*
  draft (`baseUpdatedAt` 2026-11-15T04:52:23.033Z, draft `updatedAt` unchanged), so the older
  proposal was **not stale**. Its requestId was IDENTICAL to the draft baseline, so its
  section fingerprint matched current bytes (`verifyBaselines` passed) and the apply proceeded.
- receipt.diffSummary: `addedCount:0, modifiedCount:0, deletedCount:0` — a zero-delta apply
  (the two supported books were already in Weeks 5-6; the unsupported third was never in the
  operation). The only `contents` difference vs the original baseline was the server-owned
  `_referenceMapping` on learning_plan row 3 (generation side-effect, 9483→6907 bytes) — no
  user-visible citation text changed.
- **Honest finding:** "accept the older of two PROPOSED proposals → 409/410" is only true when
  the draft has actually moved since generation. With an untouched draft it applies cleanly
  (200). The 409/410 surfacing was verified separately below.

### S1.2b 409/410 surfacing (fix 1fe7404b) — verbatim
Accepted an expired proposal `prop_5841a75e6e8515fe96024caa`:
```
HTTP 410
{"success":false,"message":"Proposal has expired. Please generate a new suggestion."}
```
This is the refusal the frontend fix `1fe7404b` renders as a visible sonner toast with the
server message as description (frontend behaviour; unit-covered in
`use-draft-syllabus-ai-coordination.test.tsx`). API-level refusal confirmed verbatim.

### S1.3 Poll-500 injection (defect 5, fix 3d4e65fd)
The generation poll runs inside the Next.js server action `getSyllabusGenerationJob`, which
calls `getSession()` each tick → browser `GET /api/auth/get-session` every ~2s. Injected ONE
failure with `page.route("**/api/auth/get-session")` → `route.abort("failed")` on the first
call, then `unroute` so polling resumes (job 1 `002e3c35492918c25de04cbc`).

| observation | value |
|---|---|
| injection | aborted get-session #1, then unrouted |
| server job terminal | **done** (reasonCode null) |
| composer recovery | review banner present, **no reload needed** (automatic) |
| error toast | none |
| stuck spinner | none |
| page errors | only the injected `net::ERR_FAILED` resource (expected) |

**PASS** — polling survived a one-shot transient failure; composer recovered automatically;
job completed server-side; no permanent stuck state, no unhandled error toast.

## S2 — move_to_additional end-to-end (gap 3)

### S2.1 Fresh canonical generation (mv-1)
job `790ef52581d184c311fb07e2`, terminal `done`, proposal `prop_4b6c63cd57023b8690998fdf`.
Clarification full-object SHA-256 **`f423d4d416076ce48be85819781741625a4907090e3c2c03a55b4c5be9371afb`**
(matches known-good; computed exactly as `ai-model-canary.js` — sha256 of the whole
clarification object). Tuple: supported `[cmu7buefd…, cmua6pvec…]`, unsupported `[cmu1j0cma…]`,
reason `requested_addition_count_unmet`.

### S2.2–2.4 UI Move → follow-up
Playwright (repo-root `playwright`, headless, 1440×900): open editor → SAM panel renders the
clarification card verbatim:

> Not all selected books could be included
> The proposal contains 2 verified citations. Cisco data center fundamentals was not supported
> by evidence for the requested week, so it was left out.
> Choose what to do:
> [Don't include] [Move to Suggested Additional References]
> With "Don't include", the proposal already excludes this book, so you can apply it directly.

Clicked **Move to Suggested Additional References** → new proposal
`prop_ed3261ffdff960f0cf925e24` (requestId `0aa775c3-d848-4ba0-8e0a-fad134b6886c`).

- target section = `suggested_additional_references`, operation `REFINE`.
- `citationRequest`: `{countMode:"add", requestedCount:1}` — adding exactly ONE book.
- change value: `Maloo, Somit. 2023. Cisco data center fundamentals. Cisco Press. …` — the
  unsupported book `cmu1j0cma018b9g8k0cl0vf4b` is the only line inserted.
- **Outcome (a): clean additional-reference insert**, no refusal.
- `requiresClarification:false`, clarification `null` → **the same question did NOT re-render**
  (`clarRereRender:false`, body scan for "Move to Suggested Additional References" after the
  follow-up = false). **Bounded to one answer; no loop.**

Book-id assertion: the hook answers with `onAnswer("move_to_additional", question.bookIds)`
where `question.bookIds = ["cmu1j0cma018b9g8k0cl0vf4b"]`, then `runGenerate(instruction,
{selectedBookIds: bookIds})` builds `Add Cisco data center fundamentals to the Suggested
Additional References section.`. The follow-up proposal inserting exactly that book confirms
`bookIds === [cmu1j0cma018b9g8k0cl0vf4b]` end-to-end (no other book appears in the change).
(Exact request-body capture of the RSC server action for this path timed out; the DB proposal
content is the direct evidence.)

## S3 — Apply with genuinely NEW lines + apply-after-exclude (gap 5)

### S3.1 New-line week — HONEST-REFUSAL (not achievable on this fixture)
Goal: a week whose references cell lacks the 2 supported books but whose assessor supports them.
Draft reference state (rowIndex → time_frame → cites):
0 W1 Shin · 1 W2-3 Tomsho · **2 W4 (empty)** · 3 W5-6 R&S+PT · 4 W7 R&S+PT · **5 W8 (empty)** ·
6 W9 R&S+PT · 7 W10 empty · 8 W11-12 PT · 9 W13 PT · 10 W14-15 Minella · 11 W16 PT · 12 W17 Tomsho ·
**13 W18 (empty)** · 14 W19 empty (CARE).
The supported books (Packet Tracer `cmua6pvec…`, Routing & Switching `cmu7buefd…`) are cited ONLY
in Weeks 5-6, 7, 9 (both), 11-12/13/16 (PT only), and are supported by assessor evidence ONLY for
those networking-switching topics. Attempts on the empty, never-cited weeks:

| target | jobId | result | verbatim reason |
|---|---|---|---|
| Week 4 | `f15dc7f5832a3eedf1bc0a18` | failed | "…2 citations were requested but only 0 could be matched… The evidence review recorded: provider unavailable." |
| Week 8 | `4b1e3ffa87cd280f162f6dc3` | failed | "…The evidence review recorded: no supported evidence." |
| Week 18 | `71fbc3d753a1fd209c80dda3` | failed | "…The evidence review recorded: provider unavailable." |

**Verdict: HONEST-REFUSAL.** The assessor does not support these books for any week that lacks
them; weeks that lack them fail closed (provider unavailable / no supported evidence). A genuine
"insert 2 new citation lines" apply cannot be produced on this fixture without fabricating
support. Recorded, not forced.

### S3.3 Apply-after-exclude (performed, restored)
Used proposal `prop_2e65c95084e9f2d775e15906` (fil-b2, Weeks 5-6, same clarification).
1. Pre-apply cell: Weeks 5-6 references 404 bytes, SHA `a3f0700d57a0612678104b82deb5a1acb53698d6f7827b41b51593dbfbb83e99`.
2. `PATCH …/ai-updates/prop_2e65c95084e9f2d775e15906/clarification` → **HTTP 200** `{"resolved":true}` ("Don't include" persisted, per C2).
3. `POST …/apply {groupIds:["group_1"]}` → **HTTP 200**, status APPLIED, receipt diffSummary
   `addedCount:0, modifiedCount:0, deletedCount:0`.
4. Applied cell: still 404 bytes, SHA `a3f0700d…`, byte-identical to pre-apply. Contains
   Packet Tracer + Routing & Switching; does **NOT** contain `cmu1j0cma018b9g8k0cl0vf4b`
   ("Cisco data center fundamentals" absent). Supported books' treatment unchanged.

### S3.4 Restore (C7 precedent, byte-for-byte)
`PATCH /api/v1/syllabus/cmweqs6rl0002u9senxnps20m` with full baseline contents → HTTP 200.
Verification: contents SHA-256 **identical to baseline** after stripping the server-owned
`_referenceMapping` (that field is generation metadata, 9483→6907 bytes, pre-dating the apply).
`updatedAt` advanced to the restore time (server-managed; the API cannot set a past timestamp —
recorded honestly, not claimed byte-identical on the timestamp column).

## S4 — Exclusive OFF positive contrast (gap 4)
`node run-case-b2.js --tag nonex-1 … --exclusive false --mode segment --keys learning_plan`
Job `cd92f78b0ca1c43ba4ea7aac`, terminal `done` (30s), proposal `prop_778d4c66d3c4ecda7f47a8b5`.
- clarification full-object SHA `f423d4d416076ce48be85819781741625a4907090e3c2c03a55b4c5be9371afb`
  — **identical to exclusive=true**. Same tuple, same reason.
- `groups[0].metadata.operations = []` and `proposedDiff = []` — **no unselected eligible books
  were added**.
**Verdict: PARTIAL — contrast still-unproven.** With exclusivity OFF the run behaves exactly like
the ON path for this case: the unsupported selected book is honestly refused and no unselected
catalog books are pulled in. This is the first explicit OFF-path observation in the records, but
it does not demonstrate the positive "unselected books included alongside selected ones" contrast.

## S5 — Filipino UI rendering + search fail-closed (gaps 6 + 8)

### S5.1 Filipino generation + UI
job `0d0871e5ca0f217a4ced4bde`, terminal `done`, proposal `prop_2e65c95084e9f2d775e15906`.
Clarification SHA **`f423d4d…`** (matches) — the canonical tuple holds on a Filipino instruction.
Playwright (`fil-ui.png`): the clarification card renders correctly —
region prose + both buttons **"Don't include"** / **"Move to Suggested Additional References"**;
no leaked reviewer prose (no `citationRequest`/`requestedCount`/`bookIds[`), no encoding
artifacts (no `Ã`/`â€`/replacement chars). **PASS.**

### S5.2 Search fail-closed — FAIL (fail-OPEN), and select-submits-id PASS
Books tab search (`Search CSPC Library, OpenAlex, and OAPEN together`).
- **Distinct IDs:** query `cisco` → 8 cards, **8 distinct `data-book-id` values**
  (`cmu1j0cma018b9g8k0cl0vf4b`, `cmtsgcrac001acz8ketdqhcw0`, `cmu7bueld027c7q8kw8j6rzb1`,
  `cmtxbnsp200t40g8kfhhcofsx`, `cmuvx2pat0di5py8kp45dfenh`, `cmu1j7xyf01fx9g8k9cfq6407`,
  `cmuvx1wbp0535py8k9iusk8pe`, `cmu1l7k5a02wwf18k5aalte5c`). PASS.
- **Select → submit exact id:** selected card #3 `cmu7bueld027c7q8kw8j6rzb1`, added as source
  (toast confirms the title), generated; captured request body
  `"selectedBookIds":["cmu7bueld027c7q8kw8j6rzb1"]`. Exactly the selected id. PASS.
- **Nonsense → zero:** **FAILS / fail-open.** The API returns 8 books for every garbage query.
  Measured top-8 cosine similarities (min floor `BOOK_MIN_SIMILARITY` default **0.25**):
  - `zzqqxx99887766nonsense` → 0.311, 0.308, 0.284, 0.280, 0.276, 0.272, 0.264, 0.264 (all ≥0.25)
  - `zzzzzzzzzzzzzzzzzzzzzzzzzzzzzz`, `qqqq…`, and hex gibberish → each 8 books.
  `cisco` for comparison → 0.842, 0.501, … (0.842 clearly relevant).
  Keyword+vector hybrid returns the vector "nearest" set with no relevance cliff; the 0.25 floor
  is too low to reject nonsense (dense embeddings of garbage still score 0.26–0.31). **Gap 8 is
  NOT closed — search fails open with plausible-but-irrelevant books.**

## Counts / environment
- PROPOSED: 78 at start → **86** at end (details in the handoff §40).
- Transport retries: **0** across all jobs (no `transport-retries.txt` entries written).
- Draft: restored to baseline content (excl. server-owned `_referenceMapping`); `updatedAt`
  2026-11-17T08:24:51.807Z.
- Applies: only S3 (prop_2e65c950…) + the accidental S1.2 older-proposal apply (flagged) +
  the S5 submit full-mode job (proposal only, no apply). All restored.
