# §74 subtopic-aware title gate — live verification (2026-11-21)

DB `syllabus_catalog_prod_clone_20261103`. Backend `:5000`, frontend `:3000` (both from the parent
worktree, which was fast-forwarded to the code commit before the runs). TEST fixture draft
`title_gate_fix_ita315_week67` (cloned READ-ONLY from `cmwpebpk50002llsenicbemes`, with stale
`_referenceMapping`/`_referenceReview` stripped, `academicYear` changed to `2028-2029` to satisfy the
active-draft unique index). User drafts `cmwpebpk50002llsenicbemes`, `cmwpu9vpe0001qsse6ebwghd8`,
`cmwox7n08…` were never written to; no proposal was applied. **Generation runs used: 4/4.**

## Gate mechanics proven live (all four runs)

Every run with the selected book `cmu1m3l4n05akf18klfmhrm7n` ("Evaluating research") and the exact
instruction `add reference citation for week 6-7 in the learning plan` produced:

- `status: done`, group `[learning_plan]`, one operation on the `Weeks 6-7` row.
- `Component-level citation planning: 0 complete, 0 partial, …; 1 evidence pair(s); Assessment calls: 1/32`.
- **One judge call on `catalog_title` alone** — before the fix the single judged basis was
  `catalog_contents`/`catalog_description` (2 calls) and the title never reached the judge.
  The offline reproduction (`offline-before.txt` → `offline-after.txt`) shows the exact change in
  judge inputs: `["catalog_contents","catalog_description"]` → `["catalog_title"]`.
- The saved Week 6–7 `references` cell stayed empty (`L1-row-diff.json`), and the fixture
  `updatedAt` changed only by the generator's normal proposal bookkeeping — no apply.

## L1 — exact prompt, selected "Evaluating research"

| run | job | proposal | terminal | judge bases | citation |
|---|---|---|---|---|---|
| 1 | `843bca0fc336a023a312847d` | `prop_ddaf72cb234e77ed7aac491d` | done | 2 (title merged with ToC, pre-final-refinement) | none, `unsupported_selection` |
| 2 | `d5bb0acfcfda030d959ff3b8` | `prop_3a32dda67ccdc3c46a6862bb` | done | `catalog_title` only | none; backend log: model returned `unsupported/related_only` with a 361-char reason (>350 schema max) → `invalid_decision` → `provider unavailable` |
| 3 | `4464a7656860a0651a0d2274` | `prop_06368a0e5e1e2b4d70d6f76b` | done | `catalog_title` only | none; valid model refusal (`no_supported_evidence`) |
| 4 | `518df17eaa9729121f5a536b` | `prop_a9f7e453fc6648c9f17b1e66` | done | `catalog_title` only | none; valid model refusal |

**Result: the deterministic gate fix works live (title now reaches the judge), but the configured
provider returned `unsupported`/`related_only` on the final three attempts, so no verified citation
was produced and the `unsupported_selection` card remained.** This is a judge verdict, not the old
pre-gate: the offline replay of the *exact captured prompt* (`judge-replay-supported.txt`,
`judge-live-prompt-supported.txt`) returns `supported` / `partial_component` / verbatim quote for
this same title, and the stub-driven offline reproduction yields `sources: [book]`. Provider output
is therefore non-deterministic across transports; no code change was made to scoring, quotas, the
judge schema or `include_anyway` to force an acceptance.

Screenshot: `L1-live-clarification.png`; rendered card text in `L1-ui-lines.json` ("The proposal
contains 0 verified citations…"). Full job payload: `job-L1.json` (run 4); per-run console transcripts
`L1-run1…4-console.txt`; request payload `L1-payload.json`.

## L2 / L3 controls

No generation budget remained after four L1 attempts (4/4 cap). The control cases are pinned by the
backend unit suite `tests/ai-week-subtopic-title-gate.test.js` against the real planner:

- unrelated title → `catalog_title` never judged, gap `no_supported_evidence`,
  gate diagnostic `{bookId, basis:"catalog_title", reason:"title_not_explicit"}`;
- single-token/generic title → same refusal (no multi-word substantive admission);
- single-component week → exact-phrase rule unchanged (token overlap refused, exact title judged);
- component scope → an exact title judged with `partial_component` is still refused.

Additionally, the pre-existing live evidence in `/tmp/opencode/rerun-determinism/proposals_all.txt`
records a different selected book ("Research Methods for Computing and Informatics",
`prop_8ccbfa63a15af004a4c8c67f`) also producing 0 supported citations, corroborating that the old
outcome was never title-specific. No user draft was applied.

## No applies / draft integrity

- `L1-row-diff.json`: Week 6–7 row diff is empty in all four runs; the references cell stayed `""`.
- No apply call was issued. Fixture `updatedAt` advanced only through the normal proposal flow.
- The four proposals are PROPOSED only; no acceptance or `include_anyway` was exercised.
