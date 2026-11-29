# Handoff §135 — why the assessor invents extra JSON keys, and whether constrained output prevents it (READ-ONLY)

**Full report:** `test-records/why-invented-keys/REPORT.md` (+ untracked harness `matrix.cjs`, `matrix-*.json`, `matrix-log.txt`, `raw-A1.json`…`raw-T4.json`). No code/config/`.env`/dist change, no restart, no DB/draft write, no applies. Repo `/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection`, HEAD **`07c30b94`** (verified in both worktrees and `Agaseeyyy/main` after `git fetch Agaseeyyy`). DB `syllabus_catalog_prod_clone_20261103`; `aiConfig.default` = `deepseek-v4-1-flash-1017` via `https://api.mistral.ai/v1`, provider `mistral.chat` (key masked, never printed). Local `EVIDENCE_ORACLE_ENABLED=true` left untouched. Backend `:5000` untouched.

## Result

- **Semantic cause:** no literal `alt`/`alternat`/`subjective` in the prompt, but it says "Reason must be a **short** nonempty string" (`evaluate-topic-evidence.js:180`) and "Copy a **short** exact supporting phrase into quote" (`:177`), and asks for two alternative explanation contents with one field ("In reason, name the specific shared constituent concept … **or say why only the general field matches**", `:174`). That primes `reason_short`/`reason_alt`; `subjectiveCoverage` is a malapropism of `substantiveCoverage` under repeated "Assess…" framing. The week-scope branch alone lacks the terse "Return only the fields in the output schema" clause present at `:172`.
- **Historical classification:** `reason_short` and `reason_alt` appeared **IN ADDITION** to all seven required keys (verbatim `receivedKeys` diagnostics; Nov 7 2026 live batch `a91fa61d`, 8/8 decisions, "full verdict + 193-char reason"). `subjectiveCoverage` is a substitution/blend — and **already tolerated at HEAD** by the alias block at `:200-204` (blame `9d86d862`, Nov 8). The narrow `^reason_` strip in discarded `230289ac` was one episode behind.
- **Decoding defect:** production validates with `.strict()` (`:156-167`) but generates with plain `streamText` and the schema **as prompt text only** (`llm-call.js:108-149`); no `response_format` because the URL is Mistral, not DeepSeek (`llm-client.js:146-175`). Strict validation without strict generation.
- **Controlled matrix:** **24/24 calls, 227 decisions, 0 invented keys, 0 invalid decisions**; 58,204 tokens (41,384 in / 16,820 out), 75,090 ms. A (no rf, temp 0.1) 50 decisions; B (no rf, temp 0) 40; C (`json_object`) 40; D (`json_schema`, strict) 40; corrected stress T1–T4 (accessibility / e-portfolio / final integration, long evidence, brief-reason pressure) 36. **Mistral accepted `json_schema` on the first call** — no rejection error. `ai@7.0.161` exports `Output`/`generateObject`; the SDK fallback was prepared but never needed. S1–S3 mis-specified attempts disclosed in the report.
- **Verdict:** episodic model-side formatting drift, primed by prompt wording, made fatal by strict validation over unconstrained decoding, hidden by a wrong gap label and no raw logging. Constrained decoding is the **primary remedy** (58/58 constrained decisions clean here) but a rare cluster cannot be disproved by this sample — keep tolerant normalization, one bounded re-ask, raw logging.

## Recommended fix (NOT implemented)

1. **`llm-call.js:88-102,108-149` + `evaluate-topic-evidence.js:187`** — send the Zod schema as `response_format:{type:"json_schema",json_schema:{name:"assessor_decisions",strict:true,schema:…}}` through the existing `extraBody` injector; gate with `schemaOptions.structuredOutput` so other calls are unaffected.
2. **`evaluate-topic-evidence.js:196-236`** — strip only unknown non-content `^reason_` keys, then one bounded re-ask of rejected ids with Zod feedback inside the existing call allowance; keep content fields strictly validated.
3. **`evaluate-topic-evidence.js:75-106`** — add a bounded redacted `rawJson` preview so the next invented key name survives.
4. **`topic-citation-planner.js:578,951,1160,1647,1983,2083-2088`** — forward-port only the *label* half of `230289ac`: `invalid_assessor_decision` distinct from `provider_unavailable`.

Exact quotes, matrix table, historical samples and diff sketch are in the full report.

## Evidence limits

0 extra keys in 227 decisions does not disprove the historical clustering rate (8/8, 0/0/10, 10 in one §133 run). No raw JSON survives for the live `reason_alt` batch; `subjectiveCoverage` in-addition vs instead-of is unrecoverable. S1/S2 used the standard 10-case prompt and S3 dropped the case payload — corrected evidence is T1–T4. An initial harness misconfiguration produced 17 local SDK errors with **zero provider tokens** and is excluded from the 24 calls.

**Next free section: §136.**
