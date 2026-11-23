# §95 — Idempotent, markup-aware grading-criteria parentheses (2026-11-23)

Repo HEAD at start `4caf5f3c`; parent local `main` had advanced to `b4c5e3c4`
(two unpushed commits: `4f249ce0` docx spacing, `b4c5e3c4` nav sidebar). DB
`syllabus_catalog_prod_clone_20261103`. All DB access read-only. Draft
`cmwryejfv000190sew6arcwh3` was never written; the pending proposal
`prop_ed4dbea890388cf4ca1652bc` was never applied.

## Diff

One code commit, `668eb631` (rebased onto latest parent `main`):

- `shared/course-grading-rules.ts`
  - `isWrappedInParentheses()` keeps the strict balanced-depth scan, and now
    recognizes an already-wrapped run when the inner text is unbalanced across
    inline markup (`(((<span>(</span>…)))`) as long as no inner `)` closed the
    wrapper early. Such a run is left alone instead of getting another pair.
  - New exports: `normalizeGradingCriteriaParentheses(value)` (opt-in collapse
    to one pair; **not** called by the resolver/save path) and
    `withGradingCriteriaParenthesisCount(value, count)` (pure reconstruction
    of a historical pass count for fingerprint replay).
  - No change to percentages, labels, HTML, or any other grading rule.
- `backend/src/modules/ai/generation/proposal-service.js`
  - `hashSectionContentVariants()` now also fingerprints each criteria cell
    with 1..64 outer-pair counts (only when the cell already has a redundant
    run). Forward replay is retained but converges immediately. Dependencies
    only: the target hash and real-drift detection stay strict.
- Tests: `backend/tests/grading-criteria-format.test.js` (+7),
  `backend/tests/ai-update-endpoints-and-versioning.test.js` (+1).

## Idempotency proof (real draft Project cell, production functions)

Stored cell: `<strong>Project</strong> (((((((((<span></span><span>(</span>…)))))))))` (9 pairs).

| check | result |
|---|---|
| `format(cell)` pair count | 9 (was 10 with the old formatter) |
| `format(format(cell)) === format(cell)` | **true** |
| `format(cell) === cell` (bytes preserved, no collapse) | **true** |

Crafted cases also verified: plain and marked-up values, `(((...)))`,
`((((...))))`, `<span>`/`<strong>` around the inner opening parenthesis,
unwrapped values (one pair), internal `Continuous (40%) and exams (60%)`
(preserved), and empty/whitespace (unchanged). All satisfy
`format(format(x)) === format(x)`.

## Pending-proposal hash verification (read-only, production functions)

Stored hash: `baseline.dependencyHashes.grading_system = 914cef47d8ec2dbc`
in `groups[0]` of `prop_ed4dbea890388cf4ca1652bc`.

Exact pair-count → fingerprint sequence (reconstruction of the same inner
content with N outer pairs):

| pairs | hash |
|---|---|
| 1 | `2341ca12021abc5a` |
| 2 | `741501f93b054c50` |
| 3 | `119a5d5b12b282b9` |
| 4 | `e98b068235acaf25` |
| 5 | `58f72a767e62e2ed` |
| 6 | **`914cef47d8ec2dbc`** ← stored baseline |
| 7 | `dd23f142c6d04818` |
| 8 | `1f3757a287cb44db` |
| 9 | `72f3c439729d393a` ← current stored / once-resolved after fix |
| 10 | `5d6f8b84c5e5c1ed` |
| 11 | `4acab911528a6a55` |
| 12 | `d0f26d8f1bda15ad` |

- §94 diagnosis was taken at a 3-pair draft (`119a5d5b…`); the draft has since
  been saved three more times to 9 pairs (draft `updatedAt`
  `2026-11-23T13:20:48.228Z` vs proposal `baseUpdatedAt`
  `2026-11-22T14:50:30.638Z`). §94's forward-only variants covered 10–14 pairs
  and no longer contained the 6-pair baseline.
- After this fix `hashSectionContentVariants(current, entry)` produces **64**
  hashes (pair counts 1..64) and **contains `914cef47d8ec2dbc`** → the
  `grading_system` dependency guard accepts the proposal. Once-resolved hash
  is now `72f3c439729d393a` (no new pair added).
- Real edit `50% → 99%` in `grading_system` produces a variant set that does
  **not** contain the baseline → still 409. Target hash remains strict.

## One-time cleanup

**Not needed for correctness.** The formatter is now idempotent and preserves
the existing 9-pair bytes, so no save is required to stop the growth. The
redundant run is cosmetic only. The opt-in helper can collapse it if the user
later approves a cleanup; do **not** run it as part of §95:

```bash
cd backend && node -e "
const { prisma } = require('./src/shared/lib/db');
const { normalizeGradingCriteriaParentheses } = require('@syllabus-system/shared');
(async () => {
  const id = 'cmwryejfv000190sew6arcwh3';
  const s = await prisma.syllabus.findUnique({ where: { id } });
  const rows = s.contents.grading_system.map((row, i) => i === 2
    ? { ...row, criteria: normalizeGradingCriteriaParentheses(row.criteria) } : row);
  await prisma.syllabus.update({ where: { id }, data: { contents: { ...s.contents, grading_system: rows } } });
  await prisma.\$disconnect();
})();
"
```

## Gates

- `node --test tests/grading-criteria-format.test.js` → **15/15** (was 8/8).
- `node --test tests/ai-update-endpoints-and-versioning.test.js` → **54/54**
  (was 53/53; +1 fewer-passes baseline regression).
- `npx eslint` on the three changed backend files → exit 0.
- Grading-adjacent suites (`program-standard-fields`, `template-section-regression`,
  `template-managed-fields`, `template-policy-row-mappings`, `ai-linked-sections`,
  `request-strategy`) → 101 pass, 1 fail, 2 skip. The single failure
  (`template previews hide managed samples…`) is pre-existing and reproduces
  identically with the stale parent `shared/dist`; unrelated to this change.
- Full suite not run (no existing shared signature broken; only additive exports).
- Shared rebuilt with `npm run build` (tsup ESM/CJS/DTS all succeeded).

## Deploy

- Code commit `668eb631`; parent local `main` fast-forwarded; pushed to
  `Agaseeyyy/main` and `Agaseeyyy/feature/user-book-selection` (fast-forward,
  no force). Because parent `main` was two commits ahead of remote, basing §95
  on the latest main includes `4f249ce0` and `b4c5e3c4` in the push.
- Four visible refs converge on `668eb631`: worktree HEAD, parent local main,
  `Agaseeyyy/main`, `Agaseeyyy/feature/user-book-selection`. VPS via CI/CD
  (no direct access).
- One health check after push: backend `GET /api/v1/book-lookup/healthz` → 200;
  frontend `GET /` → 200.
- No `ai_config`, no migration, no draft write, no proposal apply, no force push.

## Rollback

`git revert 668eb631`. The docs commit may stay.

## Caveats

- The proposal's **target** (`learning_plan`) hash now mismatches: stored
  `8febed623afa13a1`, current `03bc09e30f920cb5` (raw = resolved). This is
  pre-existing real drift on the edited section (the draft was saved after
  generation); the target guard is deliberately left strict, so a full apply
  of this particular proposal would still 409 on `learning_plan`. Only the
  `grading_system` dependency drift is addressed here, per §94/§95 scope.
- The 64-count reconstruction is bounded by `MAX_CRITERIA_PAIR_RUN = 64`;
  a draft with more than 64 cosmetic pairs would fall outside the replay.
