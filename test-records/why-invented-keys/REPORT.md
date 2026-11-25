# §135 — Why the assessor invents extra JSON keys, and whether constrained output prevents it (READ-ONLY)

**Scope honored:** no code/config/`.env`/dist/draft/DB changes, no backend restart, no applies, no user-draft access. Backend `:5000` from the parent checkout was untouched. `EVIDENCE_ORACLE_ENABLED=true` locally was left untouched. All generated scripts/raw captures live untracked in `test-records/why-invented-keys/`. Keys are masked (`AIza<MASKED>`, LLM keys never printed).

**Repo state verified:** `git fetch Agaseeyyy`; `Agaseeyyy/main` = `07c30b94`; worktree `fix/concept-match-judge-tier` = `07c30b94`; parent checkout `main` = `07c30b94`. Discarded branch `discard/reason-alt-fix` = `230289ac` exists locally. DB `aiConfig.default` resolved to `{"modelId":"deepseek-v4-1-flash-1017","baseUrl":"https://api.mistral.ai/v1","provider":"mistral.chat"}` (key never printed).

**Controlled calls:** **24/24** real provider calls (budget ≤24), **227 decision objects** (226 usable — one mis-specified call returned a single no-evidence refusal; disclosed below), **0 invented keys, 0 invalid decisions**. **58,204 tokens** (41,384 input + 16,820 output), **75,090 ms** cumulative (~75 s of sequential model time). No dollar price table is available; cost is reported in tokens.

---

## 1. Semantic analysis of the invented keys

### 1.1 Schema (the exact allowed set) — `backend/src/modules/ai/references/evaluate-topic-evidence.js:156-170`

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
170:  const responseSchema = z.object({ decisions: z.array(z.unknown()).max(candidates.length) }).strict();
```

Confirmed: week-scope keys are exactly `id, verdict, quote?, sameInstructionalMeaning, substantiveCoverage, coverageRelation, reason`. There is **no** `reason_short`, `reason_alt`, or `subjectiveCoverage`. `related_only` is a **`coverageRelation` enum value**, not a verdict.

### 1.2 Every prompt occurrence of the five keywords (`evaluate-topic-evidence.js`)

`short` — **zero** `alt` / **zero** `alternat` occurrences anywhere in the file:

| Line | Verbatim occurrence | Where |
|---|---|---|
| `:11` | `// A quote shorter than this cannot meaningfully anchor an acceptance` | code comment |
| `:15` | `// ... Short function words matter because` | code comment |
| `:45` | `// Three characters is the floor: short function words are stopworded above,` | code comment |
| `:177` | `Copy a short exact supporting phrase into quote, without paraphrasing, at most 200 characters.` | **system prompt** |
| `:180` | `Reason must be a short nonempty string of at most 350 characters.` | **user payload** |
| `:278` | `... copy the exact shortest span from the supplied excerpt ...` | re-quote system prompt |

`reason` (prompt-bearing lines; code-only at `:7,8,10,59,62-68,84,109,150,164,186,214,221-228,234,245-246,268`):

| Line | Verbatim occurrence |
|---|---|
| `:174` | `... name the shared concept in reason.` |
| `:174` | `In reason, name the specific shared constituent concept and where the excerpt evidences it, or say why only the general field matches.` |
| `:175` | `In reason, name any missing subject or task before explaining the verdict.` |
| `:177` | `... accept a candidate that explicitly evidences at least one of them, naming that concept in reason.` |
| `:180` | `... coverageRelation, and reason; no other keys. Reason must be a short nonempty string of at most 350 characters.` |
| `:182` | `formatExample: { decisions: [{ ..., reason: "The required instructional treatment is absent." }] }` |

`coverage` (prompt-bearing; code-only at `:61,84,162-163,200-211,218,228,243,247,249,255-257`):

| Line | Verbatim occurrence |
|---|---|
| `:172` | `Use unsupported when meaning, substantive treatment or full coverage is not established. Return only the fields in the output schema.` (termGate branch **only**) |
| `:174` | `Return sameInstructionalMeaning and substantiveCoverage separately. ... Classify coverageRelation as full_component when ...` |
| `:175` | `Return sameInstructionalMeaning and substantiveCoverage separately. Classify coverageRelation as full_component only when ...` |
| `:177` | `... cannot supply missing source coverage.` / `Same subject area is not equivalent coverage: ...` / `... metadata coverage, not verified book text.` |
| `:180` | `... optional quote, sameInstructionalMeaning, substantiveCoverage, coverageRelation, and reason; no other keys.` |
| `:182` | `sameInstructionalMeaning: false, substantiveCoverage: false, coverageRelation: "none", reason: "..."` |

`subjective` — **zero prompt occurrences**. The only occurrences are the *repair* code at `:200-203`:

```js
200:      if (normalizedRaw.subjectiveCoverage !== undefined || normalizedRaw.substantive_coverage !== undefined) {
201:        normalizedRaw.substantiveCoverage ??= normalizedRaw.subjectiveCoverage ?? normalizedRaw.substantive_coverage;
202:        delete normalizedRaw.subjectiveCoverage;
203:        delete normalizedRaw.substantive_coverage;
```

`git blame` dates these to `9d86d862` (**2026-11-08**). Therefore `subjectiveCoverage` is **already tolerated at HEAD**: if emitted *instead of* `substantiveCoverage` it is aliased; if emitted *in addition* it is deleted. The live failure quoted in §134 (`handoff-zcode.md:70`) predates or postdates that alias with a different spelling; the exact surviving key cannot be confirmed.

### 1.3 JSON examples in the prompt — `evaluate-topic-evidence.js:178-183`

```js
178:    syllabusPrompt: JSON.stringify({ outputRules: termGate
179:      ? "Use only decisions with id, verdict, and optional quote; no other keys."
180:      : "Use only decisions with id, verdict, optional quote, sameInstructionalMeaning, substantiveCoverage, coverageRelation, and reason; no other keys. Reason must be a short nonempty string of at most 350 characters.",
181:      formatExample: { decisions: [{ id: candidates[0].id, verdict: "unsupported", ...(!termGate ? {
182:        sameInstructionalMeaning: false, substantiveCoverage: false, coverageRelation: "none", reason: "The required instructional treatment is absent.",
183:      } : {}) }] }, cases: candidates }),
```

and the transport appends (`llm-call.js:113-115`):

```
OUTPUT JSON SCHEMA (copy property names exactly; return only JSON):
{"$schema":"https://json-schema.org/draft/2020-12/schema","type":"object","properties":{"decisions":{"type":"array","items":{"type":"object","properties":{...},"required":["id","verdict","sameInstructionalMeaning","substantiveCoverage","coverageRelation","reason"],"additionalProperties":false}}}},"required":["decisions"],"additionalProperties":false}
```

**Semantic findings:**

1. **No example invites a second reason field.** The single `formatExample` row has one `reason` and no `reason_*` key. The appended schema explicitly sets `additionalProperties: false`. So the invention is *not* a copied example.
2. **But the prompt primes two "reason shapes".** `:180` calls `reason` "a short ... string", and `:177` separately says "Copy a short exact supporting phrase into quote". Repeated "short" + one long explanatory field is a natural prime for a *shortened companion* field (`reason_short`). There is no literal `alt`/`alternat` in the prompt — `reason_alt` is more plausibly driven by the **either/or instruction** at `:174`: `In reason, name the specific shared constituent concept ... **or say why only the general field matches**`. The model is asked for two alternative explanation contents but given one field, so it can materialize the second as `reason_alt`. `:175` similarly asks to "name any missing subject or task **before** explaining the verdict" (two prose moves, one field).
3. **`subjectiveCoverage` is a blend, not a prompt string.** The task is repeatedly framed as an *assessment/judgment* ("Assess whether each excerpt establishes...", `:177`), so `substantive` is easily malapropism'd to the far more common `subjective`; `coverage` is borrowed from the adjacent `substantiveCoverage`/`coverageRelation` names. This is a **substitution variant of a required key**, unlike `reason_*` which is an **elaboration variant**.
4. **Week-scope prompt lacks the terse "only fields" clause.** `:172` (termGate branch) says `Return only the fields in the output schema.`; the week-scope `assessmentRules` at `:174` does not. The week-scope model gets "no other keys" only from the user payload (`:180`) and the appended schema line. That is the branch where every historical extra-key failure occurred.
5. **Length/brevity pressure is real but bounded:** `reason` max 350 chars (`:164,:180`), quote max 200 chars (`:159,:177`). §134 added a `truncateReason` repair (`:63-71,:221-228`) for over-long reasons, which addresses length but *increases* the salience of "short" language near the field.

---

## 2. Historical raw samples — in-addition vs instead-of

### 2.1 `reason_short` — **IN ADDITION** (elaboration)

Verbatim diagnostic, `test-records/controller-test/full-backend.tap:1592` (identical lines recur in `weekgap-topk/full-current.log`, `retest-r12/full-final.log`, `books-fix/backend-full.log`, etc.; these are **test-fixture replays** with the synthetic "CPU instruction execution" quote, not live events):

```
[ai/references] invalid_decision {"batchId":"cf476cc0-b596-4722-a011-2053a79d1b4c","decisionIndex":1,"caseId":1,"receivedType":"object","receivedKeys":["id","verdict","quote","sameInstructionalMeaning","substantiveCoverage","coverageRelation","reason","reason_short"],"issues":[{"code":"unrecognized_keys","path":[],"unexpectedKeys":["reason_short"]}],"issueCount":1,"received":{"id":{"type":"number","value":1},"verdict":{"type":"string","length":9,"preview":"supported"},"quote":{"type":"string","length":47,"preview":"CPU instruction execution and memory transfers."},"sameInstructionalMeaning":{"type":"boolean","value":true},"substantiveCoverage":{"type":"boolean","value":true},"coverageRelation":{"type":"string","length":14,"preview":"full_component"},"reason":{"type":"string","length":19,"preview":"Explicit treatment."}}}
```

Analysis: **all seven required keys are present and populated**; `unexpectedKeys:["reason_short"]` is the only issue, `issueCount:1`. The invented key is a redundant second reason, not a rename. The discarded commit `230289ac` (Nov 7 2026 16:51 +0800) says exactly: *"deepseek-flash intermittently appends a second reason field (reason_short, now reason_alt) to an otherwise complete assessor decision, and the strict schema discarded the whole verdict — 8 decisions in the last live run, four weeks lost to a gap labeled provider_unavailable."*

### 2.2 `reason_alt` — **IN ADDITION** (elaboration), live

`test-records/preserved-2026-11-21/tmp-opencode/empty-refs/transcript.txt:11899` (**2026-11-07, 07:59:40 live batch `a91fa61d`**):

> **ROOT CAUSE CONFIRMED**: the model (deepseek-flash) emitted an extra **`reason_alt`** key on all 8 decisions in the batch — `unrecognized_keys: ["reason_alt"]`, issueCount 1 per decision. ... All 8 decisions in that batch → `unavailable/invalid_decision` → the 4 rows whose only pairs were in that batch (rows 1,2,7,10) → `sawUnavailable` → **`provider_unavailable`** gaps.

and `:11974`:

> Buong verdict + 193-char na dahilan ang nilaman nito, pero tinapon dahil sa isang extra key → 4 weeks ... ang naging `provider_unavailable` — **mali ang label**.

Analysis: "full verdict + 193-char reason" was present; only the extra key killed it → **in addition**. **Evidence limit:** no surviving raw JSON line with `receivedKeys` for `reason_alt` was found (grep over all `test-records/**`); the claim is transcript-narrative plus the discarded commit, not a stored payload.

### 2.3 `subjectiveCoverage` — **substitution/blend**, and now neutralized

§134 quotes `handoff-zcode.md:70`: *"the model then invented `subjectiveCoverage` (a misspelled NON-reason field) which the strip can't catch. Class is too broad for key-stripping."* The narrow `^reason_` strip in `230289ac` indeed cannot catch it. However **HEAD already catches it** at `evaluate-topic-evidence.js:200-204` (blame `9d86d862`, 2026-11-08): a `subjectiveCoverage` value is copied into `substantiveCoverage` when that field is missing, and the extra key is deleted. Whether the live occurrence was *instead-of* or *in-addition* cannot be recovered; both forms are now accepted. The broader lesson stands: **the model invents a NEW key name each run** (`reason_short` → `reason_alt` → `subjectiveCoverage`), so any fixed allow-list of extra keys is one episode behind.

### 2.4 Other schema drift in the same class

`test-records/controller-test/full-backend.tap:5905` records a decision with a missing `coverageRelation` (`invalid_value` at `["coverageRelation"]`) — an **instead-of** omission. §134 also records historical `verdict:"partial"` / `"certain"` (enum-value promotion). Both reinforce that strict validation is doing real work; the fix must not disable it.

---

## 3. Decoding path — strict validation without strict generation

`backend/src/modules/ai/llm/llm-call.js:1-10,88-102,108-149` (verbatim):

```js
// Use streamText, not generateText: relays send keep-alive frames that break
// the SDK single-shot JSON parser. ...
const { streamText, stepCountIs } = require("ai");
...
  const model = getVercelModel(
    isThinkingEnabled ? ... : { extraBody: { reasoning_effort: "none" } },
  );
...
108:  const result = streamText({
111:    model: hasTools ? atomicToolStream(model) : model,
112:    system: systemPrompt,
113:    prompt: schemaOptions?.noCoercion && zodSchema
114:      ? `${syllabusPrompt}\nOUTPUT JSON SCHEMA (copy property names exactly; return only JSON):\n${JSON.stringify(z.toJSONSchema(zodSchema, { unrepresentable: "any" }))}`
115:      : syllabusPrompt,
142:    temperature,
143:    maxOutputTokens: effectiveMaxTokens,
149:    maxRetries: 0,
```

Assessor options, `evaluate-topic-evidence.js:184-188`:

```js
184:    zodSchema: schema,
185:    responseSchema,
187:    schemaOptions: { noCoercion: true, skipContentNormalization: true },
188:    tools: {}, maxTokens: Math.max(1500, candidates.length * (!termGate ? 350 : 200)), temperature: 0, useThinking: false, signal,
```

`backend/src/shared/lib/llm-client.js:146-175,118-123`:

```js
146: function createConfiguredModel({ apiKey, baseURL, model, provider }, modelOptions) {
147:   const url = baseURL || "https://api.deepseek.com/v1";
149:   const jsonMode = process.env.AI_JSON_MODE === "on" ||
150:     (process.env.AI_JSON_MODE !== "off" && url.includes("api.deepseek.com"));
153:   const extraBody = modelOptions?.extraBody;
155:   const fetch = createInjectFetch(extraBody, jsonMode);
...
118:        if (jsonMode && !body.response_format) {
119:          body.response_format = { type: "json_object" };
...
170:   return createOpenAICompatible({ name: provider || "openai-compatible", baseURL: url, apiKey: apiKey || "", ...(fetch ? { fetch } : {}) }).chatModel(model);
```

**Conclusion:** production uses `streamText` (free-form token generation), appends the Zod schema **as prompt text only**, and sends **no `response_format` at all**: the configured URL is `https://api.mistral.ai/v1`, so `url.includes("api.deepseek.com")` is false and `AI_JSON_MODE` is unset. Validation is strict (`.strict()` + `additionalProperties:false` in the prompt) but **generation is unconstrained**. The model must *choose* to spell seven keys correctly on every decision; one extra token-level key costs the whole verdict. This is the core structural defect: **strict validation without strict generation**.

Note: `extraBody` is already a generic body injector (`:101-123`), so it can carry `response_format` without touching the SDK call shape. That is the low-risk insertion point.

---

## 4. Controlled decoding matrix (24 calls, 227 decisions)

All calls used the **exact captured assessor prompt** (system + user + appended JSON Schema) through the same `streamText` transport as production. `maxOutputTokens = max(1500, cases × 350)`, `maxRetries: 0`, `extraBody: { reasoning_effort: "none" }`. Raw responses: `raw-A1.json` … `raw-T4.json`; summaries: `matrix-phase1.json`, `matrix-phase2.json`, `matrix-stress2.json`; harness: `matrix.cjs`.

| Config | Decoding constraint | Calls | Cases/call | Decisions | Malformed | Verbatim extra keys | Tokens (in/out) | Latency |
|---|---|---:|---:|---:|---:|---|---:|---:|
| **A** | none, `temperature=0.1` (brief's stated production temp) | 5 | 10 | 50 | 0 | *(none)* | 12,116 / 3,671 | 18,925 ms |
| **B** | none, `temperature=0` (source-true production) | 4 | 10 | 40 | 0 | *(none)* | 9,780 / 3,024 | 10,019 ms |
| **C** | `response_format:{type:"json_object"}` via `extraBody`, temp 0 | 4 | 10 | 40 | 0 | *(none)* | 9,804 / 3,048 | 11,399 ms |
| **D** | `response_format:{type:"json_schema",json_schema:{name:"assessor_decisions",strict:true,schema:…}}`, temp 0 | 4 | 10 | 40 | 0 | *(none)* | 9,929 / 3,173 | 11,824 ms |
| **S1/S2** | mis-specified stress attempt (standard 10-case prompt; see caveat) | 2 | 10 | 20 | 0 | *(none)* | 4,838 / 1,460 | 5,588 ms |
| **S3** | mis-specified brief-reason pressure (case payload dropped) | 1 | 10 → 1 | 1 | 0 | *(none)* | 2,031 / 49 | 5,166 ms |
| **T1/T2** | corrected stress: 9 real accessibility / e-portfolio / final-integration cases, long evidence, multi-candidate, temp 0, no constraint (T2 adds "keep every reason extremely brief — under 40 characters" to the **system** prompt only) | 2 | 9 | 18 | 0 | *(none)* | 4,857 / 1,226 | 5,936 ms |
| **T3/T4** | same stress cases **with `json_schema`** (T4 also brief-reason pressure) | 2 | 9 | 18 | 0 | *(none)* | 4,800 / 1,169 | 6,233 ms |
| **Total** | | **24** | — | **227** | **0** | **0** | **58,204 total (41,384 / 16,820)** | **75,090 ms** |

**Provider rejection errors:** none. Config **D was accepted verbatim** on the first try (`raw-D1.json`: `finish="stop"`, 10 conforming decisions). The SDK fallback to `generateObject`/`Output.object` was prepared but never triggered. `ai@7.0.161` exports `Output`, `generateObject`, `streamText`; production uses only `streamText`.

**Verbatim extra keys observed across all 227 decisions:** none. Keys observed were exactly `id, verdict, quote, sameInstructionalMeaning, substantiveCoverage, coverageRelation, reason`. `coverageRelation` values included `full_component`, `partial_component`, `related_only`, `none` (no enum promotion in this sample).

**Stress details:** T1–T4 used real §133 week types — WCAG accessibility (`catalog_title`), e-portfolio refusal (`catalog_description`), final integration (`catalog_contents`), 4-excerpt concatenated evidence, and multi-candidate integration rows. T2/T4 applied brief-reason pressure; T2's reasons shortened visibly (505 output tokens vs T1's 721) with no key invention. Multi-verdict batches of 10 (A–D) and 9 (T) produced no slips.

**Caveats:** (i) S1/S2 used the standard 10-case prompt because the harness captured options once (same limitation as §134 c03–c05/c10); the corrected stress evidence is T1–T4. (ii) S3's override replaced the *user* payload with the system prompt, so the model saw no cases and returned one no-evidence refusal — excluded from usable-decision counts. (iii) An earlier harness misconfiguration produced 17 local SDK errors before any provider call (unawaited async model); those consumed 0 tokens and are not counted in the 24 calls. (iv) Zero occurrences in 227 decisions does not disprove a rare episodic slip; §134's 12 calls and this 24-call run together cover 323 clean decisions.

---

## 5. Model / provider capabilities

- **Resolved model (masked):** `{"modelId":"deepseek-v4-1-flash-1017","baseUrl":"https://api.mistral.ai/v1","provider":"mistral.chat"}`. A `GET https://api.mistral.ai/v1/models` returned `status 200` with `deepseek-v4-1-flash-1017` among the ids — it is a **model id served by Mistral's OpenAI-compatible endpoint**, a proxy/alias label, not a name invented in this repo. The underlying weights vendor cannot be verified from the repository; that is why our code comments call it "deepseek-flash" while the endpoint is Mistral.
- **Mistral docs (fetched, verbatim):** *"Setting to `{ "type": "json_object" }` enables JSON mode, which guarantees the message the model generates is in JSON. When using JSON mode you MUST also instruct the model to produce JSON yourself with a system or a user message. Setting to `{ "type": "json_schema" }` enables JSON schema mode, which guarantees the message the model generates is in JSON and follows the schema you provide."* and *"All currently available models except for codestral-mamba are supported."* The documented body is `{"response_format":{"type":"json_schema","json_schema":{"schema":{…,"additionalProperties":false},"name":"book","strict":true}}}` — exactly config D.
- **SDK:** installed `ai@7.0.161`, `@ai-sdk/openai-compatible@3.0.94`, `@ai-sdk/openai@4.0.107`, `zod@4.4.3`. The resolved model reports `specificationVersion="v4"`; production `streamText` wraps it unchanged and does **not** set `output: Output.object(...)` or call `generateObject`. Both APIs are available if a stricter SDK-level path is preferred, but they are not needed: the provider accepts raw `response_format` through the existing `extraBody` injector.
- **Production constraint today:** none (JSON mode OFF because the URL is not `api.deepseek.com` and `AI_JSON_MODE` is unset). Our controlled C and D enabled it **only in the harness process**, not in `.env` or the running backend.

---

## 6. Verdict — most probable mechanism

**Primary mechanism: an episodic, model-specific formatting drift, primed by the prompt's "short reason" / two-alternative-explanation wording, made consequential by strict validation over unconstrained decoding, and obscured by the wrong gap label plus absent raw logging.** Evidence by hypothesis:

- **Unconstrained decoding (strong, structural):** production validates with `.strict()` (`evaluate-topic-evidence.js:156-167`) while generation is plain `streamText` with the schema only as prompt text and no `response_format` (`llm-call.js:108-149`, `llm-client.js:146-175`). Any extra key is therefore fatal by construction. Config D's structured output was accepted by this exact model and produced 58/58 conforming decisions (D 40 + T3/T4 18) with 0 invented keys — consistent with constrained decoding being the primary remedy. **Against:** A/B/C also produced 0 malformed keys, so this matrix alone cannot prove that the constraint *caused* the cleanliness.
- **Prompt ambiguity (moderate, priming):** two explicit "short" instructions near `reason`/`quote` (`:177,:180`), an either/or explanation requirement with one field (`:174`), a single-reason example (`:181-183`), and the missing "only fields" clause in week scope (`:172` vs `:174`) give the model a plausible route to `reason_short`/`reason_alt`. **Against:** no literal `alt`/`alternat`/`subjective` anywhere in the prompt, and 227 decisions under the exact prompt produced 0 slips; the prompt is a *prime*, not a deterministic trigger.
- **Model-specific quirk (strong historical, weak in-sample):** `230289ac`, the Nov 7 live `a91fa61d` batch (8/8 decisions), §133's 0/0/10 runs, and the escalating `reason_short` → `reason_alt` → `subjectiveCoverage` names are all model-side and new-key-per-run. The same resolved model produced 0 slips in our 227 decisions, so the behavior is **rare and clustered**, not a stable property of every call. Greedy `temperature: 0` explains long clean stretches: one decoding path repeats until the relay/model session changes.
- **Token pressure (weak):** §134's `maxOutputTokens=500` produced a *truncated envelope* (`AI_INVALID_JSON`, `finishReason=length`), a different failure class, unreachable with production `max(1500, n×350)`. T2/T4's brevity pressure shortened output without inventing keys. Not a cause of extra keys.
- **Prompt-version regression (ruled out):** `git log --follow` shows no prompt change adding/removing these field names; the failure is latent since the strict schema landed Nov 6.

**Honest calibration:** structured output eliminated invented keys in every constrained call here (58 decisions) and the provider accepted it, so it is the recommended **primary remedy**. But the historical slip rate is low and episodic (clusters of 8–10, long clean stretches); 58 constrained decisions cannot prove a rare episode is impossible. Keep tolerant normalization + retry + raw logging as defense in depth.

---

## 7. Recommended fix (NOT implemented) — diff sketch

Priority: **(1) constrain generation, (2) tolerate + repair, (3) log raw, (4) tell the truth in the label.** Do not loosen validation of `verdict`, booleans, `coverageRelation`, `reason` or `quote`.

**1. Send the same Zod schema as a real structured-output constraint** — `backend/src/modules/ai/llm/llm-call.js:88-102,108-149` and `evaluate-topic-evidence.js:184-188`. Reuse the existing `extraBody` body injector (`llm-client.js:101-123`); build the strict JSON Schema from `zodSchema` (delete `$schema`, make every property required with `null` for optionals, `additionalProperties:false` recursively). Prefer a per-call flag so non-assessor calls keep their current behavior.

```diff
@@ llm-call.js:88-102 (near extraBody assembly)
+ const structured = schemaOptions?.structuredOutput && zodSchema && !hasTools
+   ? { response_format: { type: "json_schema", json_schema: {
+       name: "assessor_decisions", strict: true, schema: strictJsonSchema(zodSchema) } } }
+   : {};
@@ llm-call.js:96-102
- ? { extraBody: { reasoning_effort: "none" } }
+ ? { extraBody: { reasoning_effort: "none", ...structured } }
@@ evaluate-topic-evidence.js:187
- schemaOptions: { noCoercion: true, skipContentNormalization: true },
+ schemaOptions: { noCoercion: true, skipContentNormalization: true, structuredOutput: true },
```

(`strictJsonSchema()` follows Mistral's documented `makeStrictJsonSchema`: strip `$schema`, `additionalProperties:false` on every object, optional `quote` → required nullable. If a future provider rejects it, record the exact 422 and fall back to `json_object` + the existing per-decision repair — never to silent acceptance.)

**2. Tolerant normalization + one bounded re-ask** — `evaluate-topic-evidence.js:196-236`. Keep the existing alias block at `:200-212` (it already handles `subjectiveCoverage`). Strip only **unknown, non-content-bearing** keys (pattern `^reason_` plus a bounded allow-list); never strip `verdict`, booleans, `coverageRelation`, `reason` or `quote`. Then, for any decision still rejected, make **one** re-ask for the rejected ids with the exact Zod issue names fed back, inside the existing 32-call/4-minute `callWithinBudget` allowance. Per-decision rejection never throws, so this belongs here, not in `llm-call.js:257-260`.

```diff
@@ evaluate-topic-evidence.js:213  (after existing alias normalization)
+ const allowed = new Set(["id","verdict","quote","sameInstructionalMeaning",
+   "substantiveCoverage","coverageRelation","reason"]);
+ for (const key of Object.keys(normalizedRaw)) {
+   if (!allowed.has(key) && /^reason_/.test(key)) delete normalizedRaw[key]; // values never read
+ }
@@ evaluate-topic-evidence.js:230-235 (inside !parsed.success)
    invalidDecisions++;
+  if (!retried && !signal?.aborted) { retried = true; /* one bounded re-ask for rejected ids;
+     feedback: unrecognized_keys: [...]; return ONLY allowed keys */ }
```

**3. Raw-payload logging** — `evaluate-topic-evidence.js:75-106` (`logInvalidDecision`). Add a bounded, redacted `rawJson` preview of the rejected object so the next new key name survives; keep the 8,192-byte line cap and 10-diagnostics-per-batch cap, and keep the existing `preview()` scrubbing.

```diff
@@ evaluate-topic-evidence.js:98
-     })), issueCount: issues.length, received };
+     })), issueCount: issues.length, received,
+     rawJson: preview(JSON.stringify(raw)).slice(0, 2048) };
```

**4. Honest gap label** — forward-port only the label half of `230289ac` at `topic-citation-planner.js:578,951,1160,1647,1983,2083-2088`: carry `invalidDecision` and emit `invalid_assessor_decision` instead of `provider_unavailable`, which should be reserved for transport errors (`citation-assessment-run.js:100-105`). Also render a distinct reading reason at `:747`.

```diff
@@ topic-citation-planner.js:2088
- reason: ... : sawUnavailable ? "provider_unavailable" : ...
+ reason: ... : sawUnavailable ? (invalidDecision ? "invalid_assessor_decision" : "provider_unavailable") : ...
```

---

## 8. Evidence limits / handoff

- 24 calls / 227 decisions is still a small sample against a base rate of clusters (0/0/10 in §133, 8/8 on Nov 7). A clean matrix supports, but does not prove, the efficacy of structured output against the rare episode.
- S1–S3 are disclosed as mis-specified; the corrected stress evidence is T1–T4. The earlier local harness error (17 calls, 0 tokens) is disclosed and excluded.
- No verbatim raw JSON survives for the live `reason_alt` batch (transcript narrative only), and production still logs no rejected payload — so `subjectiveCoverage` could not be classified definitively as in-addition vs instead-of.
- `EVIDENCE_ORACLE_ENABLED=true` locally was left untouched; the harness bypasses the backend process entirely.
- Artifacts (untracked by instruction): `matrix.cjs`, `matrix-phase1.json`, `matrix-phase2.json`, `matrix-stress2.json`, `matrix-log.txt`, `raw-A1.json` … `raw-T4.json`.

**Next free section: §135.**
