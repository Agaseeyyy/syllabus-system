# Handoff 150 — unified exclusivity + generated-cell repair

State: two revertible commits on `fix/concept-match-judge-tier`, pushed FF to `Agaseeyyy/main`; parent `main` FF'd and `:5000` healthy (200). No new env flag; previous kill switch stays removed. Full evidence: `test-records/exclusivity-unified/REPORT.md`.

## What shipped

1. `2bea8adf` — exclusive runs no longer open the week-gap/relaxed rescue (§149's necessary leak); one `bookAllowedBySelection` predicate covers every pool; the fresh-generation persistence boundary now rejects NEW non-selected reference lines in **every** reference-bearing section (free-text + LP cells) with a named-line 422, retaining prior/restyled lines; one job event echoes the effective flag and selected ids.
2. `aa710596` — generated rows past the saved baseline get one bounded re-ask for only the blank core cells; otherwise an always-logged field-specific 422 names section/index/field. Populated-baseline repair unchanged.

## Numbers

- Exclusive full/auto: **0 non-selected** (6 LP + 3 suggested lines, all selected); coverage 2/13 rows (15.4%).
- Exclusive LP-only: **0 non-selected**; control exclusive-false: **7 non-selected / 15 LP lines**, coverage 11/15 (73.3%).
- Live empty-cell receipt: R3 job `5b312afe6c070617b3cd6601` failed `EMPTY_GENERATED_CELL` at `learning_plan[8].desired_learning_outcomes` after one repair re-ask returned invalid JSON; logged and refused, no blank saved.
- Focused tests 101/101; broader sweep has 2 base-identical pre-existing failures.

## Where to look

- Planner gate: `backend/src/modules/ai/references/topic-citation-planner.js:1264`, pools `:1389/:1625`.
- Output guard: `backend/src/modules/ai/generation/fresh-generation-proposal.js:210-262`, call `:451`.
- Cell repair: `backend/src/modules/ai/generation/blank-cell-repair.js`, wired at `backend/src/modules/ai/ai.service.js:266`.
- Live artifacts (payloads, polls, jobs, cleanup receipt): `test-records/exclusivity-unified/`.

## Known caveats

- Coverage intentionally drops in exclusive runs (honest refusals when selected books lack evidence).
- The instructor records are passed as `exclusiveSelectedBooks`, not `options.selectedBooks` (different planner contract; overloading would skip priority assessment).
- The original user 422 row/field is still unproven; the live R3 row/field is captured for the same mechanism.

## Undo

```
git revert aa710596
git revert 2bea8adf
```
