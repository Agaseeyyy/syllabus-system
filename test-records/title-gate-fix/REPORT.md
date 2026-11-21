# §74 — subtopic-aware title gate (subtask report, 2026-11-21)

Repo `syllabus-system-book-selection`; base `97ebe24c0e42c7878c9350be53b98b9fb857d519`.
Code commits `61c0125c` (admission + diagnostics) and `c684af93` (judge the title on its own span).
Records commit `4817a9c9`. DB `syllabus_catalog_prod_clone_20261103`.

## 1. Diff summary

| File | Change |
|---|---|
| `backend/src/modules/ai/references/topic-citation-planner.js` | `weekRequirement()` retains the authored heading/bullet units as `topic.subtopicPhrases` (only for genuinely compound weeks). New `explicitlyNamesPhrase()` gate; shared `admissibleEvidence()` at all three evidence-removal points (`:1177` selected/discovery path, assisted `bundleFor`, week-gap `bundleFor`); `decide()`'s `title_not_explicit` refusal uses the same test. An admitted title is judged on its own verbatim span via `excerptRecords()` while `bundle.evidence` order/dedup fingerprint stays byte-identical. Bounded, deduped `{bookId,basis,reason}` gate diagnostics returned on the planner result (outside `summary`, preserving the kill-switch golden). |
| `backend/src/modules/ai/generation/reference-postprocess.js` | `buildUnsupportedSelectionQuestion` / `mergeUnsupportedSelectionQuestions` carry normalized, capped `gateDiagnostics`; both zero-match and partial call sites pass `planned.gateDiagnostics`. |
| `backend/src/modules/ai/generation/proposal-service.js` | `clarificationFromGroups` rehydrates `gateDiagnostics` so the reason survives a proposal reload. |
| `backend/tests/ai-week-subtopic-title-gate.test.js` | 7 new real-planner tests (stub model, stub DB). |

No change to discovery, scoring, quotas, judge schema, UI copy, `termGate`, quote anchoring,
verbatim containment, `include_anyway`, `ai_config`, migrations, or history.

## 2. Exact admission rule and decomposition source

- **Decomposition source:** the same units `weekRequirement()` already joins with `"; "` —
  `requirement.headingContext` plus each deduped `requirement.topics[].text` (the academic `<li>`
  lines built by `plan-topics.js`). No new parser: only the existing `contentTokens()`, `stem()`,
  `containsPhrase()`, `mentionsComponent()` helpers. A unit is "substantive" when
  `contentTokens(unit).length >= 2` (stopwords and short/generic tokens dropped). A single authored
  unit produces **no** subtopic list, so single-component weeks keep the old rule.
- **Admission (week scope, `catalog_title` only):**
  `containsPhrase(title, compoundPhrase)` (unchanged exact rule) **OR**
  `|{ stem(t) : t ∈ contentTokens(subtopicUnit), stem(t) ∈ contentTokens(title) }| >= 2` over the
  substantive units. In words: the title must explicitly contain at least two distinct substantive
  content terms of the authored week scope. "Evaluating research: methodology for people who need
  to read research" admits (evaluating + research); "Introduction to computing" does not (only
  computing); "Research" does not (single token); an unrelated title admits nothing.
- **Assessed unit is unchanged:** the judge still receives the full compound `phrase` and decides
  `partial_component` / `full_component` under week scope. Admission only lifts the pre-gate and lets
  the title become a judge case. An admitted title is judged **alone** (title + subtitle), not merged
  with ToC/description; other records are untouched.
- **Component scope:** `subtopicPhrases` is never attached; exact phrase + `full_component` only.
- **Unrelated titles:** still refused `title_not_explicit` at both the removal point and `decide()`.
- **Diagnostics:** `{bookId, basis, reason}` with `title_not_explicit` / `topic_term_absent`, bounded
  (24 planner / 12 metadata) and deduped, surfaced on the zero-match `unsupported_selection` question
  and its reload.

## 3. Tests / gates (verbatim)

Focused (9 suites incl. the new one):
```
1..234
# tests 238
# suites 0
# pass 238
# fail 0
# cancelled 0
# skipped 0
# todo 0
```
Full backend (`npm test`):
```
# tests 1788
# pass 1743
# fail 38
# skipped 7
```
Failure-name diff vs `test-records/retest-r12/final2-failures.txt` via `comm -23` / `comm -13`:
**zero new / zero missing**.

Backend eslint on the four changed files: `6 problems (6 errors, 0 warnings)` — byte-identical to
the HEAD baseline (verified by linting `HEAD:` copies): four `exampleContent` `no-undef` and one
`no-useless-assignment` in `reference-postprocess.js`, one `no-unsafe-finally` in
`topic-citation-planner.js`. **Zero new lint errors**; pre-existing ones were left untouched.

## 4. Offline reproduction (real draft, READ-ONLY)

Driver: `offline-replay.cjs` (from `/tmp/opencode/rerun-determinism/real-planner-replay.cjs`), real
Week 6–7 row of `cmwpebpk50002llsenicbemes`, real book `cmu1m3l4n05akf18klfmhrm7n`, stub model
returning `supported/partial_component` for any `catalog_title` case. No writes to the draft.

| | before (`offline-before.txt`) | after (`offline-after.txt`) |
|---|---|---|
| judge calls | 2 | 1 |
| judge bases | `["catalog_contents","catalog_description"]` | `["catalog_title"]` |
| sources | `[]` | `["cmu1m3l4n05akf18klfmhrm7n"]` |
| status | `unsupported`, gap `no_supported_evidence` | `complete`, gaps `[]` |

## 5. Live L1–L3

See `LIVE-PROOF.md`. In brief: TEST fixture `title_gate_fix_ita315_week67`, 4/4 runs used.
L1: all four runs reached `done` with a single `catalog_title` judge call (the gate fix is live),
but the configured provider returned `unsupported/related_only`, so no verified citation and the
`unsupported_selection` card remained; exact captured-prompt replays (`judge-*.txt`) return
`supported/partial_component`, so the gate/inputs are correct and the residual is provider variance.
L2/L3 controls are pinned by the unit tests; no budget remained for additional live runs. No applies;
no user draft written.

## 6. Deploy / equality / caveats

Verified after the fast-forward/push: feature HEAD = parent local `main` = `Agaseeyyy/main` = VPS
HEAD = `da45e6499b399aaccefa0cab02fd75660dd3deb2`. Automatic CI/CD auto-pulled the push; the VPS
pm2 `syllabus-system` process was restarted afterwards (id 3, pid 2002088, ONLINE) so the running
server picks up the code. Backend `healthz` 200, frontend 200 on the VPS. No `ai_config` change, no
migration, no history rewrite.

Caveats: (a) model output is non-deterministic across the SDK transport — four live attempts refused
a title that raw replay accepts; no rule was weakened to force acceptance. (b) One fixture/subject.
(c) L2/L3 live runs were not possible inside the 4-run cap. (d) Six pre-existing lint errors remain.
