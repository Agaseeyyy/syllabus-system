# §134 — Why assessor decisions are discarded and mislabeled `provider_unavailable` (READ-ONLY root-cause investigation)

**Scope:** read-only. No code/config/`.env`/dist change, no backend restart, no DB or draft write, no applies, no user-draft access. Backend `:5000` from the parent checkout was left untouched. Local `EVIDENCE_ORACLE_ENABLED=true` was left untouched.

**Repo state verified:** `git fetch Agaseeyyy`; `Agaseeyyy/main` = `09c399a3d8cc2f91f186da1213cc017fb8f4d89e`; this worktree `fix/concept-match-judge-tier` = `09c399a3`; parent checkout `main` = `09c399a3`. Discarded branch `discard/reason-alt-fix` = `230289ac` exists locally. DB `aiConfig.default` (masked): model `deepseek-v4-1-flash-1017`, baseUrl `https://api.mistral.ai/v1`, provider `mistral`, key present (never printed).

**Controlled calls:** **12/12** real model calls (budget ≤12), all against the real Mistral endpoint with the real assessor prompt. Total **45,941 ms** (~46 s wall, sequential), **27,820 tokens** (19,935 input + 7,885 output). No dollar price table is available; cost is reported in tokens. Artifacts: `harness.cjs`, `harness2.cjs` (untracked by instruction), `raw-c01.json` … `raw-c12.json` (verbatim raw text), `harness-log.txt`, `harness2-log.txt`.

---

## 1. The schema and the parsing path (verbatim)

### 1.1 Decision schema — `backend/src/modules/ai/references/evaluate-topic-evidence.js:156-170`

```js
156:  const decisionSchema = z.object({
157:    id: z.number().int().min(0).max(cases.length - 1),
158:    verdict: z.enum(["supported", "unsupported"]),
159:    quote: z.string().max(600).optional(),
160:    ...(!termGate ? {
161:      sameInstructionalMeaning: z.boolean(),
162:      substantiveCoverage: z.boolean(),
163:      coverageRelation: z.enum(["full_component", "partial_component", "related_only", "none"]),
164:      reason: z.string().min(1).max(350),
165:    } : {}),
166:  }).strict();
167:  const schema = z.object({ decisions: z.array(decisionSchema).max(candidates.length) }).strict();
168:  // Keep the complete schema in the model request. Parse only the envelope at
169:  // the transport boundary so a malformed decision cannot discard its siblings.
170:  const responseSchema = z.object({ decisions: z.array(z.unknown()).max(candidates.length) }).strict();
```

Key facts: **`.strict()` on both the decision and envelope**; `quote` is optional; in week scope all six other fields are mandatory; `related_only` is a *coverageRelation* value, **not** a verdict. The appended JSON Schema (`llm-call.js:113-115`) repeats this with `"additionalProperties": false`.

### 1.2 Transport prompt injection and request options — `backend/src/modules/ai/llm/llm-call.js:83-150`

```js
108:  const result = streamText({
109:    abortSignal: signal,
111:    model: hasTools ? atomicToolStream(model) : model,
112:    system: systemPrompt,
113:    prompt: schemaOptions?.noCoercion && zodSchema
114:      ? `${syllabusPrompt}\nOUTPUT JSON SCHEMA (copy property names exactly; return only JSON):\n${JSON.stringify(z.toJSONSchema(zodSchema, { unrepresentable: "any" }))}`
115:      : syllabusPrompt,
142:    temperature,
143:    maxOutputTokens: effectiveMaxTokens,
149:    maxRetries: 0,
```

Assessor options at `evaluate-topic-evidence.js:184-188`:

```js
184:    zodSchema: schema,
185:    responseSchema,
187:    schemaOptions: { noCoercion: true, skipContentNormalization: true },
188:    tools: {}, maxTokens: Math.max(1500, candidates.length * (!termGate ? 350 : 200)), temperature: 0, useThinking: false, signal,
```

No `response_format` is set in the assessor call. `llm-client.js:146-155,118-123` adds `response_format: {type:"json_object"}` **only** when `AI_JSON_MODE=on` or the URL contains `api.deepseek.com`; the configured Mistral URL does neither, so **JSON mode is OFF in production**. `streamText` (not `generateObject`/`generateText`) is used (`llm-call.js:1-10`). Model body gets `extraBody: { reasoning_effort: "none" }` (`llm-call.js:98-102`).

### 1.3 JSON extraction and validation — `backend/src/modules/ai/llm/parse-validate.js`

- `:70-88` `extractJsonText()` strips Markdown fences and slices from first `{` to last `}`.
- `:90-105` `parseJsonLeniently()` retries after escaping raw control chars; on failure logs `head=` **only the first 120 characters** and throws `AI_INVALID_JSON`.
- `:228-264` `parseAndValidate()` parses with `responseSchema` (the **loose envelope**), with `noCoercion` making the parse strict about shape but not about decision keys.
- `:266-276` `validationFailure()` logs the same 120-char head and throws `AI_INVALID_OUTPUT`.

Per-decision validation happens later and independently at `evaluate-topic-evidence.js:196-236`, after two normalizations:

```js
196:  for (const [decisionIndex, rawDecision] of response.decisions.entries()) {
198:    if (rawDecision && typeof rawDecision === "object" && !Array.isArray(rawDecision)) {
200:      if (normalizedRaw.subjectiveCoverage !== undefined || normalizedRaw.substantive_coverage !== undefined) { ... }
205:      if (normalizedRaw.same_instructional_meaning !== undefined) { ... }
209:      if (normalizedRaw.coverage_relation !== undefined) { ... }
221:    if (... typeof normalizedRaw.reason === "string" && normalizedRaw.reason.length > MAX_REASON_LENGTH) {
224:      normalizedRaw = { ...normalizedRaw, reason: truncateReason(normalizedRaw.reason) };
230:    const parsed = decisionSchema.safeParse(normalizedRaw);
231:    if (!parsed.success) {
232:      invalidDecisions++;
233:      if (invalidDecisions <= TOPIC_EVIDENCE_BATCH_SIZE) logInvalidDecision(rawDecision, parsed.error.issues, batchId, decisionIndex);
234:      if (rawDecision && candidates.some(item => item.id === rawDecision.id)) results[rawDecision.id] = { verdict: "unavailable", reason: "invalid_decision" };
235:      continue;
```

### 1.4 Every rejection point for a valid-looking decision

| # | Point | File:line | Effect |
|---|---|---|---|
| 1 | Stream/provider failure, busy/context-limit text | `llm-call.js:47-61,179-198`; `citation-assessment-run.js:100-105` | `model_unavailable`/error → later **also** `provider_unavailable` |
| 2 | Envelope JSON unparseable (e.g. truncated output) | `parse-validate.js:90-105` | whole call throws `AI_INVALID_JSON` → envelope retry, not per-decision |
| 3 | Envelope strict shape (`decisions` array, max items) | `parse-validate.js:228-240`, `evaluate-topic-evidence.js:170` | whole call fails validation |
| 4 | **Decision strict schema** (unknown key, missing field, bad type, bad enum, id out of range, reason >350) | `evaluate-topic-evidence.js:156-167,230-235` | `{verdict:"unavailable", reason:"invalid_decision"}` |
| 5 | Duplicate/absent id | `:190-191,238` | skipped (no result) |
| 6 | Boolean/coverage gate | `:249-259` | `unsupported` (honest refusal) |
| 7 | Quote not verbatim/too short/topic-unanchored | `:123-139,260-269` | `unsupported/quote_unverified` (one re-quote pass) |

**Observability gap:** `logInvalidDecision()` (`:75-106`) records only the *types, lengths and 96-char previews of known fields*, plus `receivedKeys` and Zod issue codes. It does **not** store the raw rejected JSON text. `parse-validate.js:18-26` likewise logs only a 120-char head. That is why the exact extra key for the §133 full-3 run cannot be recovered from surviving artifacts, and why the trigger had to be inferred from discarded commits and older transcripts.

---

## 2. The prompt (verbatim quotes)

System prompt, `evaluate-topic-evidence.js:171-177` (exact clauses):

> "Assess whether each excerpt establishes instructional treatment of the scheduled week's topic scope... Return only the fields in the output schema." ... "Return sameInstructionalMeaning and substantiveCoverage separately. ... **In reason, name the specific shared constituent concept and where the excerpt evidences it, or say why only the general field matches.**" ... "Copy a short exact supporting phrase into quote, without paraphrasing, at most 200 characters. **Return one decision for every supplied id as JSON.**"

User payload, `:178-183`:

```js
178:    syllabusPrompt: JSON.stringify({ outputRules: termGate
179:      ? "Use only decisions with id, verdict, and optional quote; no other keys."
180:      : "Use only decisions with id, verdict, optional quote, sameInstructionalMeaning, substantiveCoverage, coverageRelation, and reason; no other keys. Reason must be a short nonempty string of at most 350 characters.",
181:      formatExample: { decisions: [{ id: candidates[0].id, verdict: "unsupported", ...(!termGate ? {
182:        sameInstructionalMeaning: false, substantiveCoverage: false, coverageRelation: "none", reason: "The required instructional treatment is absent.",
183:      } : {}) }] }, cases: candidates }),
```

and the transport appends `OUTPUT JSON SCHEMA (copy property names exactly; return only JSON): {... "additionalProperties": false}` (`llm-call.js:113-115`).

**Invitations to extra keys:** the week-scope system prompt mentions `reason` repeatedly (including "name ... in reason", "in reason, name ..."), and the user payload calls it "a short ... reason" — a natural prime for a second field such as `reason_short` / `reason_alt`. The `formatExample` uses an `unsupported` row with a full reason while the model is asked to emit mostly `supported` rows, so the model must synthesize reasons for rows the example does not illustrate. `related_only`, `partial_component`, etc. are enum values shown in the JSON Schema but not in the example; the model sometimes promotes them to verdict-like values (historical `verdict:"partial"` / `verdict:"certain"`). No explicit "return JSON only, no prose" appears in the system prompt (only in the appended schema line), and JSON mode is off.

---

## 3. Raw-response matrix (12 controlled calls)

Cases are realistic week-scope `(topic, evidence)` pairs drawn verbatim from the §133 draft report (`test-records/reliability-test-draft/REPORT.md`): orientation, hardware, data representation, networking, pseudocode, malware, automata-only, accessibility, reflection, integration. `V` = every decision passed the same normalization + strict schema; `I` = rejected.

| Call | Variant | Cases in prompt | Raw decisions | Result | ms | tokens (in/out) |
|---|---|---:|---:|---|---:|---|
| c01 | baseline, temperature 0, maxTokens 3500, JSON mode off | 10 | 10 | 10 V (8 supported, 2 unsupported) | 6,132 | 2,460 (1,689/771) |
| c02 | baseline repeat | 10 | 10 | 10 V (8/2) | 4,079 | 2,435 (1,689/746) |
| c03 | "single case" (harness v1 **kept the 10-case prompt — not usable for batch-size inference**) | 10 | 10 | 10 V (8/2) | 3,473 | 2,420 (1,689/731) |
| c04 | "3 cases" (same harness-v1 caveat) | 10 | 10 | 10 V (8/2) | 3,737 | 2,439 (1,689/750) |
| c05 | "long evidence" (same caveat; long cases were not in the prompt) | 10 | 10 | 10 V (8/2) | 3,239 | 2,508 (1,689/819) |
| c06 | token pressure: `maxOutputTokens=500` | 10 | truncated | **I — envelope `AI_INVALID_JSON`**, `finishReason=length` | 3,169 | 2,189 (1,689/500) |
| c07 | temperature 0.4 | 10 | 10 | 10 V (8/2) | 3,205 | 2,429 (1,689/740) |
| c08 | `AI_JSON_MODE=on` (`response_format=json_object`) | 10 | 10 | 10 V (8/2) | 4,079 | 2,508 (1,689/819) |
| c09 | baseline third repeat | 10 | 10 | 10 V (8/2) | 5,226 | 2,416 (1,689/727) |
| c10 | "long evidence" repeat (harness-v1 caveat) | 10 | 10 | 10 V (8/2) | 3,737 | 2,443 (1,689/754) |
| c11 | **correct 1-case prompt** | 1 | 1 | 1 V (supported) | 2,347 | 1,348 (1,268/80) |
| c12 | **correct 5-case long-evidence prompt** | 5 | 5 | 5 V (3 supported, 2 unsupported) | 3,518 | 2,225 (1,777/448) |

Totals across the 11 parseable responses: **96 decision objects — 0 extra-key/malformed decisions** (**76 `supported`, 20 `unsupported`**). `coverageRelation` distribution: `partial_component` 62, `full_component` 14, `none` 19, `related_only` 1. Keys observed across all 96 decisions: `id` 96, `verdict` 96, `sameInstructionalMeaning` 96, `substantiveCoverage` 96, `coverageRelation` 96, `reason` 96, `quote` 88 — **no `reason_*` or any other extra key**.

**Verbatim raw samples (truncated to 800 chars as requested; full text in `raw-cXX.json`):**

c01 head:

```
{"decisions":[{"id":0,"verdict":"supported","quote":"we can define computing to mean any goal-oriented activity requiring, benefiting from, or creating computers","sameInstructionalMeaning":true,"substantiveCoverage":true,"coverageRelation":"partial_component","reason":"Explicitly defines the computing discipline, a constituent concept of the week's scope (computing discipline and professional roles)."},{"id":1,"verdict":"supported","quote":"Computer architecture is concerned with the operational methods of the hardware; with the services provided by operating system software","sameInstructionalMeaning":true,"substantiveCoverage":true,"coverageRelation":"partial_component","reason":"Evidences hardware organization/architecture, a constituent concept of computer system components and hardwa
```

c06 tail (the only malformed output — truncated by output-token pressure, **not** an extra key):

```
ituent concepts of networking principles."},{"id":4,"verdict":"supported","quote":"Algorithms, pseudocode, and flowchart. Problem solving through flowcharts and algorithms","sameInstructionalMeaning":true,"substantiveCoverage":true,"coverageRelation":"partial_component","reason":"Explicitly teaches pseudocode and flowcharting for problem solving, constituent concepts of the week's scope."},{"id":5,"verdict":"supported","quote":"The evolution of malware -- Internet-based threats","sameInstructionalMeaning":true,"substantiveCoverage":true,"coverageRelation":"partial_component","reason":"Evidences cybersecurity awareness through internet-based threats and malware, a constituent concept of the week's scope."},{"id":6,"verdict":"unsupported","sameInstructionalMeaning":false,"substantiveCoverage
```

c11 (complete verbatim, 420 chars):

```
{"decisions":[{"id":0,"verdict":"supported","quote":"Computer architecture is concerned with the operational methods of the hardware","sameInstructionalMeaning":true,"substantiveCoverage":true,"coverageRelation":"partial_component","reason":"Excerpt explicitly addresses hardware organization/operational methods of hardware, a substantive constituent concept of computer system components and hardware organization."}]}
```

c12 head:

```
{"decisions":[{"id":0,"verdict":"supported","quote":"we can define computing to mean any goal-oriented activity requiring, benefiting from, or creating computers","sameInstructionalMeaning":true,"substantiveCoverage":true,"coverageRelation":"partial_component","reason":"Explicitly defines computing as a discipline, evidencing the 'computing discipline' constituent concept of the orientation week scope."},{"id":1,"verdict":"supported","quote":"3. Fundamentals of computer networks -- 3.1 Models of computer networks -- 3.2 Types of computer network -- 3.3 Data communication media technology -- 3.4 Network topology","sameInstructionalMeaning":true,"substantiveCoverage":true,"coverageRelation":"partial_component","reason":"Evidences networking principles via models of computer networks, types o
```

---

## 4. Trigger analysis (counts)

| Hypothesis | Test | Count | Result |
|---|---|---|---|
| Verdict class invites the slip | 96 decisions: 76 supported / 20 unsupported; `related_only` appeared once as `coverageRelation` | 0 invalid in either class | **No verdict-class dependence observed.** Historical rejected verdicts were often `supported` (`230289ac`, Nov 7/19 transcripts), so the slip is not a refusal-only artifact. |
| Batch size | correct 1-case (c11), correct 5-case (c12), 10-case baseline (c01/c02/c09) | 1/1, 5/5, 30/30 valid | **No batch-size dependence observed.** c03–c05/c10 were invalid as batch-size tests because harness v1 kept the 10-case prompt; disclosed above. |
| Long evidence quotes | c12 with 5 concatenated excerpts (~1,777 input tokens) | 5/5 valid | **No long-quote dependence observed.** |
| Output token pressure | c06 `maxOutputTokens=500` vs production formula `max(1500, n*350)` = 3500 for n=10 | 1/1 malformed (truncated JSON) | **Real failure mode, but different class**: truncated envelope → `AI_INVALID_JSON`, not `invalid_decision`. Not reachable with the production token budget in this batch. |
| Temperature | c01/c02/c09 (0) vs c07 (0.4) | 30/30 vs 10/10 valid | **No temperature dependence observed.** Production is greedy (`temperature: 0`). |
| JSON mode / structured output | off (c01–c07/c09–c12) vs on (c08, `response_format=json_object`) | 0 invalid in both | **No dependence observed.** Production default is OFF because Mistral URL ≠ DeepSeek URL; prompt-only schema guidance is the only constraint. |
| Extra `reason_*` key (historical trigger) | 96 model decisions inspected key-by-key | **0 occurrences** | **Not reproducible on demand** in 12 calls; consistent with a rare/episodic model formatting slip (base rate seen in history: 8/8 in one 2026-11-07 batch, 64 decisions in an earlier G4 run, ~1 in 3 §133 runs). |

**Request options quoted verbatim from the harness records:** `stream: true` (AI SDK `streamText`), `temperature: 0` (0.4 only in c07), `maxOutputTokens: max(1500, cases*350)` (3500 for 10 cases, 500 only in c06), `maxRetries: 0`, `response_format: null` (json_object only in c08), `extraBody: { reasoning_effort: "none" }`, `useThinking: false`.

---

## 5. Blast radius: why one run lost 10 of 11 rows

1. **Batching is per-week, not one call for the whole run.** `topic-citation-planner.js:1254`: *"One judge call per staged week on the unified route (the §113 batchWave mechanic)."* `:980` sets `waveSize = batchWave ? item.queue.length : Math.min(MAX_CONCURRENT_CITATION_CALLS, item.queue.length)`. `citation-assessment-run.js:77-93` then packs up to `TOPIC_EVIDENCE_BATCH_SIZE = 10` `evidenceCase` items into **one** `evaluateTopicEvidence` call:

```js
81:   while (batch.length < TOPIC_EVIDENCE_BATCH_SIZE && pending[0]?.evidenceCase && ... ) batch.push(pending.shift());
89:   ? evaluateTopicEvidence(batch.map(item => item.evidenceCase), options => callWithinBudget(first.callModel, options), { termGate: false, scope: first.scope })
93:   if (first.evidenceCase) batch.forEach((item, index) => item.resolve(result[index]));
```

2. **A bad decision does not poison its siblings by design.** `:230-235` `safeParse` is per decision and `continue`s; `:190-191` counts ids; the summary at `:308` says *"other decisions were validated independently"*. So the 10-of-11 loss cannot be explained by one malformed object invalidating a shared batch.

3. **It is fail-closed per candidate.** Each invalid decision becomes `{verdict:"unavailable", reason:"invalid_decision"}`. Planner `topic-citation-planner.js:951/1160/1647/1983` maps `unavailable` to `item.sawUnavailable = true`; `:2083` makes `unavailable = sawUnavailable || ...`; `:2088` labels the gap **`provider_unavailable`**; `:747` renders `review could not be completed (invalid decision)`.

4. **Why 10 rows then:** §133's full-3 table (`test-records/reliability-test-draft/REPORT.md:87-101`) shows **10 invalid readings spread across ~10 different weeks** (Week 1, Weeks 2-3, Weeks 4-5, Weeks 6-7, Week 9, Weeks 11-12, Weeks 13-14, Weeks 15-16, Week 17 ×1, Week 18 ×2), not 10 in a single batch. Most weeks had 1–3 candidates; when the single/only surviving candidate for that (week, book) pair failed validation, the week had no support left. Six weeks still cited other candidates; only four weeks (rows 0, 4, 8, 9) became empty. So the slip was **run-wide but intermittent at the decision level**, recurring across many weekly calls in that run, and the label converted every one of those losses into an apparent outage.

5. No rescue: §133 records that full-3 had no relaxed pass, no assume-context, and week-gap attempted only 1 week — the four failed weeks got zero fallback.

---

## 6. History findings

- **Discarded commit `230289ac` exists locally** (`discard/reason-alt-fix`, Nov 7 2026 16:51 +0800). Exact message: *"fix(ai): strip redundant reason_* decision keys; label invalid decisions apart from outages — deepseek-flash intermittently appends a second reason field (reason_short, now reason_alt) to an otherwise complete assessor decision, and the strict schema discarded the whole verdict — 8 decisions in the last live run, four weeks lost to a gap labeled provider_unavailable. ... Malformed decisions also carry their own gap reason (invalid_assessor_decision) instead of masquerading as a provider outage. Scoped suites 147/147."* Diff: in `evaluate-topic-evidence.js` it strips `key.length > "reason_".length && key.startsWith("reason_")` before `safeParse`, logs `strippedRedundantKeys`; in `topic-citation-planner.js` it adds `invalidDecision` to `componentResults` (`:578`), sets it at `:951/:1160/:1983`, and changes `:2088` to `sawUnavailable ? (invalidDecision ? "invalid_assessor_decision" : "provider_unavailable")`. Tests in `backend/tests/ai-topic-evidence-evaluation.test.js` were updated from `reason_short` fixtures to a missing-required-field fixture plus a new `reason_alt` strip test. **It was discarded, not forward-ported.**
- **Live trial of that fix did NOT work** (`handoff-zcode.md:70`): *"Strip of `reason_*` extra keys pre-validation. Live: 1/11 vs baseline 4/12, no improvement; the model then invented `subjectiveCoverage` (a misspelled NON-reason field) which the strip can't catch. Class is too broad for key-stripping."* `handoff-zcode.md:101` records the pattern: *"a NEW invented key each run (`reason_short` → `reason_alt` → `subjectiveCoverage`); strict zod validation discards the whole verdict; 1-4 weeks lost per occurrence."*
- **Nov 7 2026, 07:59:40** — `test-records/preserved-2026-11-21/tmp-opencode/empty-refs/transcript.txt:11898-11909`: *"ROOT CAUSE CONFIRMED: the model (deepseek-flash) emitted an extra `reason_alt` key on all 8 decisions in the batch — `unrecognized_keys: ["reason_alt"]`, issueCount 1 per decision... All 8 decisions in that batch → `unavailable/invalid_decision` → the 4 rows whose only pairs were in that batch (rows 1,2,7,10) → `sawUnavailable` → `provider_unavailable` gaps."* Batch id `a91fa61d`.
- **Nov 6–23 2026** — numerous `invalid_decision` diagnostics with `unexpectedKeys:["reason_short"]` are preserved in test logs (e.g. `test-records/controller-test/full-backend.tap`, `test-records/weekgap-parallel/full-deployed.log`, `test-records/retest-r12/*`). Verbatim representative line:

```
[ai/references] invalid_decision {"batchId":"cf476cc0-b596-4722-a011-2053a79d1b4c","decisionIndex":1,"caseId":1,"receivedType":"object","receivedKeys":["id","verdict","quote","sameInstructionalMeaning","substantiveCoverage","coverageRelation","reason","reason_short"],"issues":[{"code":"unrecognized_keys","path":[],"unexpectedKeys":["reason_short"]}],"issueCount":1,"received":{"id":{"type":"number","value":1},"verdict":{"type":"string","length":9,"preview":"supported"},"quote":{"type":"string","length":47,"preview":"CPU instruction execution and memory transfers."}, ...}}
```

  This is a **test fixture replay** (the CPU quote is synthetic), not a live event; it proves the code path, not the nightly rate. `handoff-topic-level-citations-review.md:506,527` records four live schema-failed batches with extra `reason_short`, and later *"Five response warnings /46 malformed decisions (10+10+10+10+6) remained unavailable ... logs report counts but do not retain the specific schema issues, so do not claim these 46 were definitely `reason_short`"* — the same observability gap as §1.4.
- **§133 (Nov 25 2026)** — `test-records/reliability-test-draft/REPORT.md:101,123-138`: invalid-decision counts **0 / 0 / 10** across three full runs; verbatim fallback `{"verdict":"unavailable","reason":"review could not be completed (invalid decision)"}`; trigger inferred from `230289ac` because raw payloads were not logged.

---

## 7. Why now / why intermittently

- **Not a new prompt regression.** `git log --follow` on `evaluate-topic-evidence.js`: `6505c7ab` (Nov 6, introduced), `9d86d862` (Nov 8, added alias normalization for `subjectiveCoverage`/`same_instructional_meaning`/`coverage_relation` — a *partial* tolerance already, but unknown keys still fail), `925cef62` (Nov 21, over-long `reason` repair), `89ce3368` (Nov 25, concept-match tier). None added or removed the `reason_*` field name or the "no other keys" rule. The failure is latent since the strict schema was introduced (Nov 6) and was already observed in Nov 6–7 runs.
- **Model-specific, but not model-version-specific.** The trigger is documented as *deepseek-flash* inventing a second reason field (`reason_short` → `reason_alt`) and later a misspelled boolean key (`subjectiveCoverage`). Current config `deepseek-v4-1-flash-1017` via Mistral (recorded in job events by `ee3b8cf6`, Nov 17; DB `aiConfig.default` today) keeps the same behavior class. JSON mode is OFF on Mistral, so only prompt + JSON Schema constrain output.
- **Intermittent and clustered.** Our 12 calls (102 decisions including c11/c12) produced 0 extra keys; history shows whole batches of 8/10/64 invalid at other times, and §133 saw 0/0/10 across three runs. This is a low-rate model formatting slip that clusters within a run (same relay/model turn pattern), not a deterministic function of verdict, batch size, temperature or JSON mode. Greedy `temperature: 0` makes a given prompt repeat the same shape, which explains both long clean stretches and occasional run-wide slips.
- **Amplified by fail-closed code.** Any unknown key, even on an otherwise complete `supported` decision, is discarded with no repair, no retry feedback, and no raw log — then mislabeled as an outage.

---

## 8. Root cause statement

The `provider_unavailable` labels are not provider outages: `deepseek-v4-1-flash-1017` via Mistral intermittently emits assessor decisions with an extra, model-invented key (historically `reason_short`, `reason_alt`, later `subjectiveCoverage`) or other schema drift, and `evaluate-topic-evidence.js:156-167,230-235` validates each decision with `.strict()` and fails closed to `{verdict:"unavailable", reason:"invalid_decision"}` with no tolerant normalization, no bounded retry, and no verbatim raw-payload log. `topic-citation-planner.js:951/1160/1647/1983` then sets `sawUnavailable`, `:2083-2088` maps it to `provider_unavailable`, and `:747` renders `review could not be completed (invalid decision)`. Because week-scope judging is one batched call per week with per-decision independence, a slip that recurs across many weekly calls in one run can remove the only candidate for ~10 of 11 weeks without any provider failure at all; the trigger is a rare, non-deterministic model formatting behavior (not a verdict-class, batch-size, temperature or JSON-mode effect in our 12-call sample), and the mislabel plus missing raw logging made it look like an outage and hid the exact key.

---

## 9. Recommended fix (NOT implemented) — diff sketch

Priority order: **(a) honest label**, **(b) tolerant normalization + one bounded repair round**, **(c) raw-payload logging**, **(d) keep validation strict on content-bearing fields**.

1. **`backend/src/modules/ai/references/topic-citation-planner.js:578,951,1160,1647,1983,2083-2088`** — forward-port the *label half* of `230289ac`: carry `invalidDecision` alongside `sawUnavailable` and emit `invalid_assessor_decision` (reserve `provider_unavailable` for `model_unavailable`/transport errors from `citation-assessment-run.js:100-105`). Also render a distinct reading reason at `:747`.

```diff
@@ topic-citation-planner.js:2088
- reason: ... : sawUnavailable ? "provider_unavailable" : ...
+ reason: ... : sawUnavailable ? (invalidDecision ? "invalid_assessor_decision" : "provider_unavailable") : ...
```

2. **`backend/src/modules/ai/references/evaluate-topic-evidence.js:196-236`** — do **not** repeat the narrow `^[a-z_]` strip from `230289ac` alone (it failed live on `subjectiveCoverage`). Add a bounded two-stage repair: (i) strip only *unknown* keys with no semantic content (`/^reason_/` plus a small allow-list of known aliases already handled at `:200-212`), then re-run `safeParse`; (ii) if any decision still fails, make **one** re-ask to the same `callModel` for only the rejected ids, feeding back the exact Zod issue paths/unexpected keys, inside the existing 32-call/4-minute `callWithinBudget` allowance. `llm-call.js:257-260` already feeds validation errors back for *envelope* failures, but per-decision rejection never throws, so this retry must live in `evaluateTopicEvidence`, not in `llm-call`.

```diff
@@ evaluate-topic-evidence.js:198  (after existing alias normalization)
+ const allowed = new Set(["id","verdict","quote","sameInstructionalMeaning",
+   "substantiveCoverage","coverageRelation","reason"]);
+ for (const key of Object.keys(normalizedRaw)) {
+   if (!allowed.has(key) && /^reason_/.test(key)) delete normalizedRaw[key]; // values never read
+ }
@@ evaluate-topic-evidence.js:230  (inside !parsed.success)
   invalidDecisions++;
+ if (!retried && !signal?.aborted) { retried = true; /* one bounded re-ask for rejected ids,
+   prompt: "unrecognized_keys: ...; return ONLY the allowed keys" */ }
```

3. **`backend/src/modules/ai/references/evaluate-topic-evidence.js:75-106` (`logInvalidDecision`)** — add a bounded, redacted `rawJson` preview (`JSON.stringify(rawDecision).slice(0,2048)` through the existing `preview()` scrubbing) so the next occurrence names the exact invented key; keep the existing 8,192-byte line cap and 10-diagnostics-per-batch cap. `parse-validate.js:18-26` similarly caps at 120 chars — leave that, but the decision-level log must retain the full rejected object.

4. **Do not loosen content validation** on `verdict`, booleans, `coverageRelation`, `reason` or `quote` (`evaluate-topic-evidence.js:156-166`); the repairs must drop only non-content keys or obtain a fresh conforming answer. Keep the bounded retry exempt from `budget_exhausted`/`model_unavailable`.

---

## 10. Evidence limits

- 12 calls is a small sample: 0/102 malformed decisions here does **not** disprove the historical rate (§133 observed 10 invalid in one run and 0 in two others). The slip could not be forced by verdict class, batch size, long quotes, temperature or JSON mode.
- c03/c04/c05/c10 used the 10-case prompt because harness v1 captured options only once; they are reported as-is, and batch-size/long-evidence conclusions rely on the corrected c11/c12 calls.
- `EVIDENCE_ORACLE_ENABLED=true` locally was left untouched; no oracle flag was changed in the harness, and the harness bypasses the backend process entirely.
- Raw rejected text from the actual §133 full-3 run is unavailable (no raw logging in production code); the exact extra key for that run remains unconfirmed — `reason_short`/`reason_alt`/`subjectiveCoverage` are the documented classes.
