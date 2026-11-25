# Handoff §134 — why assessor decisions are discarded and mislabeled `provider_unavailable` (READ-ONLY)

**Full report:** `test-records/invalid-decision-rootcause/REPORT.md` (+ untracked harness `harness.cjs`/`harness2.cjs` and verbatim `raw-c01.json`…`raw-c12.json`). No code/config/`.env`/dist change, no restart, no DB/draft write, no applies. Repo `/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection`, HEAD **`09c399a3`** (verified in both worktrees and `Agaseeyyy/main` after `git fetch Agaseeyyy`). DB `syllabus_catalog_prod_clone_20261103`; `aiConfig.default` = `deepseek-v4-1-flash-1017` via `https://api.mistral.ai/v1` (key masked, never printed). Local `EVIDENCE_ORACLE_ENABLED=true` left untouched. Backend `:5000` untouched.

## Result

- **Not an outage.** `provider_unavailable` is the end of a label chain: strict decision schema fails (`evaluate-topic-evidence.js:156-167,230-235`) → `{verdict:"unavailable", reason:"invalid_decision"}` → planner `sawUnavailable` (`:951/1160/1647/1983`) → gap `provider_unavailable` (`:2083-2088`) → rendered `review could not be completed (invalid decision)` (`:747`).
- **Direct trigger:** deepseek-flash intermittently appends an extra, model-invented key to an otherwise complete decision (`reason_short` → `reason_alt` → `subjectiveCoverage`). `.strict()` fails closed; no tolerant normalization, no bounded repair retry, and **no verbatim raw-payload logging** (only 96-char previews of known fields + keys at `:75-106`, 120-char head at `parse-validate.js:18-26`). Discarded commit `230289ac` documents exactly this; its narrow `reason_*` strip **failed live** (`handoff-zcode.md:70`: model then invented `subjectiveCoverage`).
- **12/12 controlled real-model calls** with the exact assessor prompt: **96 decisions, 0 malformed keys**; only failure was c06 at `maxOutputTokens=500` → truncated envelope `AI_INVALID_JSON` (`finishReason=length`), a different class unreachable with production `max(1500, n*350)`. No dependence observed on verdict class, batch size (correct 1-case c11, 5-case c12, 10-case baselines), long evidence, temperature (0 vs 0.4), or JSON mode (off in production vs `response_format=json_object` on). Cost/latency: **45.9 s, 27,820 tokens** (19,935 in / 7,885 out) across 12 sequential calls.
- **Blast radius:** judging is **one batched call per week** (`topic-citation-planner.js:1254`, `citation-assessment-run.js:77-93`), but decisions are validated independently (no batch poisoning). §133's 10-of-11 loss was **10 invalid readings spread across ~10 weeks in one run**; weeks whose only candidate died became empty, six others still cited from surviving candidates. No relaxed pass / assume-context / week-gap rescue in full-3.
- **Why now:** latent since strict validation landed Nov 6 (`6505c7ab`); existing partial tolerance for key typos came Nov 8 (`9d86d862`) and reason-length repair Nov 21 (`925cef62`); model config stable since Nov 17 (`ee3b8cf6`, DB today). Rare, episodic, clustered within runs (§133: 0/0/10 invalid decisions), not a prompt-version regression.

## Recommended fix (NOT implemented)

1. Forward-port only the **label half** of `230289ac`: `invalid_assessor_decision` distinct from `provider_unavailable` (`topic-citation-planner.js:578,951,1160,1647,1983,2083-2088`).
2. `evaluate-topic-evidence.js:196-236`: strip only unknown `reason_*` keys before `safeParse`, then **one bounded re-ask** of rejected ids with Zod feedback inside the existing 32-call/4-minute allowance. Per-decision rejection never throws, so the retry belongs here, not in `llm-call.js:257-260`.
3. `evaluate-topic-evidence.js:75-106`: log a bounded redacted `rawJson` preview of the rejected object so the exact invented key survives next time.
4. Keep content fields strictly validated; never accept a malformed verdict as supported.

Exact quotes, matrix, verbatim samples and diff sketch are in the full report.

## Evidence limits

0 extra keys in 12 calls does not disprove the historical rate. c03/c04/c05/c10 used the 10-case prompt (harness v1 captured options once); correct batch-size evidence is c11/c12. Exact raw text for §133's full-3 run is unrecoverable because production never logs the rejected payload.

**Next free section: §135.**
