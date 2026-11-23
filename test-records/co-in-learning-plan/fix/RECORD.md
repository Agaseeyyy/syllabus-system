# CO-in-learning-plan — generation-path fix record

Fix for CO codes/statements leaking into learning-plan `desired_learning_outcomes`
(DLO). Diagnosis: `../REPORT.md`. READ-ONLY regarding user drafts — fresh disposable
clones only, no proposal applied, no `ai_config`/settings change, no migration of
existing drafts.

## Role-driven rule (one code commit)

Template field roles decide the contract, never a column label, section label,
course code, or a copied CO list:

- `learning_outcome` (the DLO column) → measurable topic-level weekly/block objectives
  grounded in the current topic/outline. Do NOT copy, prefix, or restate CO codes or
  statements; COs are context for topic selection/alignment only.
- `course_outcome` / `outcome_code` / alignment tables → keep writing the exact CO
  statement/code.
- Milestone rows in a `learning_outcome` column → topic-level milestone outcomes that
  integrate the earlier weeks' topics; CO code lists are for genuine alignment cells
  only, unless the template role says otherwise.

Implementation: `collectOutcomeFieldRoles(structure)` discovers fields by role;
`buildTopicOutcomeRoleRule(structure)` is the single shared fragment used by
`getSyllabusPrompt`, `getRevisionPrompt`, and the bounded operation planner/value
prompts. Contradictions removed: DLO is no longer named as an alignment-table field,
verbatim-CO copy and edit-run "ALIGN BY CODE" are scoped to CO/alignment cells, the
milestone CO-code rule is alignment-only, `"learning-plan outcomes"` is gone from the
authoritative-context CO-reuse rule, and the two stray "outcome/alignment" rule sites
carry the same role caveat. No post-processing sanitizer was added: prompt-only
generation was sufficient in every live run below.

## Gates

- New `backend/tests/ai-outcome-role-prompt.test.js`: **6/6** passed (role rule present;
  old verbatim-CO instruction absent; CO/alignment still requires exact statement/code;
  renamed column/section labels do not change the rule; topic-outcome milestone rows do
  not require CO codes; revision + operation paths share the rule).
- Focused suites: `ai-update-generation-pipeline`, `ai-fresh-intent`,
  `ai-generation-guards`, `ai-document-operations`, `ai-prompt-relevance`,
  `ai-prompt-clarification-descriptor`, `ai-m8-regenerate-preservation`: **112/114**.
  The 2 failures (`newRows`/`refIds` citation-request fixture) reproduce unchanged on
  the clean parent `main` worktree and are pre-existing.
- Additional generation/prompt suites (`ai-catalog-assisted-generation`,
  `ai-coordinated-generation`, `ai-full-generation-performance`, `ai-row-quality`,
  `template-example-hydration`): **66/68**, same 2 pre-existing failures reproduce on
  clean parent `main`.
- `npx eslint` on the three changed source files + new test: **exit 0**.
- No full suite (no shared schema/contract change; prompt strings only).

## Live verification (fresh clones, clean DLO baselines, no applies)

Temp backend on `PORT=5001` from this worktree, same DB `syllabus_catalog_prod_clone_20261103`,
`withBookLookup:false`, neutral instructions. Clone A = IT 101 (CO-prefix paragraphs
stripped from all 11 affected DLO rows → 0 baseline CO matches); clone B = ITA 315
(9 COs); clone C = IT 4113 (12 COs). Cookies via QA role-button login; no user draft touched.

| Run | Course / mode | jobId | proposalId | LP rows | rows w/ CO code | rows w/ verbatim CO | CO section |
|---|---|---|---|---|---|---|---|
| L1 | IT 101 full/auto | `dfcc4a0c63fc16629973e129` | `prop_a5724afcf04e86352fc7b61b` | 13 | 0 | 0 | 8 COs generated |
| L2 | IT 101 segment `learning_plan` | `9d227e39cdd1e769b3e7e2c8` | `prop_3debd23569f6499b21eb3a33` | 13 | 0 | 0 | n/a (context) |
| L3 | ITA 315 segment | `d7731514424beebac82bd4a6` | `prop_5253e6a7965de7288a74bfaa` | 13 | 0 | 0 | 9 COs in context |
| L4 | IT 4113 segment | `de4e4521cd54a38d3b649883` | `prop_20aa10672b6a3aab6b9694e4` | 10 | 0 | 0 | 12 COs in context |
| L5 | IT 4113 full/auto | `9e99541449d57d6de496d019` | `prop_fba4e9af768399171f552f8d` | 10 | 0 | 0 | 12 COs generated |

All five terminal `done`; no `reasonCode`, no remaining CO match by code or by
byte-normalized verbatim CO statement. Verbatim DLO samples (L1 full, clean baseline):

```
row 1: Recognize the institutional VMG and the course grading policies. Describe the scope of the computing industry and the IT profession. Identify personal baseline skills and knowledge gaps in computing.
row 2: Identify the functional units of a computer system. Describe the hardware architecture of a personal computer. Examine industry standards applied to computing equipment.
row 3: Apply number-system conversion rules to binary, octal, decimal, and hexadecimal values. Describe character, image, and numeric encoding schemes. Perform bit and byte arithmetic with correct notation.
```

L1 generated CO section still populated correctly, e.g.
`CO1: Apply recognized computing standards and best practices in documenting computer systems and laboratory outputs.`

**L6 (genuine alignment/CO column) — allowed, verified inside L1 and L5 full proposals
(no extra generation run):** `alignment_assessment_tasks` has 8 rows (L1) / 12 rows
(L5) and contains both CO codes and verbatim CO statements in its `course_objective`
cells; the CO section likewise keeps exact CO statements. So the fix narrows only
topic-outcome cells and preserves legitimate CO/alignment content.

Total generation runs: 5 (budget 6). No apply to any clone or user draft.

## Deploy / rollback

- Code commit `8ee3e8d2211af7ffedf5a79e8c051c80bcc8414f` (rebased onto parent local
  `main` tip `9fbd41db`); parent `main` FF'd and pushed without force to
  `Agaseeyyy/main` and `Agaseeyyy/feature/user-book-selection`. All four visible refs
  converge on `8ee3e8d2` (verified after `git fetch Agaseeyyy --prune`):
  `main`, `feature/user-book-selection`, `Agaseeyyy/main`,
  `Agaseeyyy/feature/user-book-selection`.
- VPS relies on automatic CI/CD. One health check after backend reload:
  `GET /api/v1/book-lookup/healthz` → **200**, `GET http://localhost:3000/` → **200**.
- No `ai_config` change, no migration, no user-draft change, no force push.
- Rollback: `git revert 8ee3e8d2`; record/handoff commits may stay. Reverting restores
  the previous prompt rules, so existing CO-prefixed DLO drafts are unaffected either way.
