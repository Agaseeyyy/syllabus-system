# §124 — Import prod/local divergence: differential proof and source cause (2026-11-25)

## 0. Scope and commits

| Item | Value |
|---|---|
| Base (both worktrees, parent, remote) | `6d53acf0` (verified before work; `git fetch Agaseeyyy`) |
| A — gate removal | `97d88eb9` `revert(import): remove deterministic CQI/CAM grounding gate and prompt hardening` |
| B — diagnostics + minimum determinism | `baa0f194` `fix(import): pin deterministic mapping params and add default-off request tracing` |
| C — **source cause** | `83d01dff` `fix(import): stop refilling authored fields from a prior syllabus draft` |
| Docs | this record + `handoff-124.md` |
| Why three code commits | A and B were pushed/deployed first (owner's explicit order). The evidence collected with B then pinpointed a distinct source-level cause in the import service, which needed its own revertible commit rather than a force-amend of the pushed B. |

No `ai_config`, schema, migration, template or user-draft change. Off-limits drafts never touched.
All created drafts were throwaway and deleted (receipts record `deleted.status = 200`).

## 1. Task A — gate removal (diff summary)

`backend/src/modules/syllabus/import/mapper.js`:
- Deleted `GROUNDED_USER_ROLES`, `GROUNDED_TOKEN_OVERLAP_MIN`, `isGroundedUserScalar`, `sourceTokens`, `dropUngroundedUserScalars` and its call site.
- Restored the pre-§122 prompt line **byte-for-byte** from `git show afb80380^:.../mapper.js`.
- **Kept** `inlineScalarReferences` and the `rawReferences` merge (the genuine silent-emptying fix, unrelated to the gate).
- Net diff vs `afb80380^`: only the inline-reference function and its merge — verified with `diff -u`.

Tests: 4 gate assertions removed from `syllabus-import-scalar-parity.test.js` (inline-ref shape and prod/local parity tests kept); the gate-only grounded fixture in `syllabus-import-field-boundaries.test.js` reverted to its original two-argument call.

Result: `97d88eb9`, 3 files, 2 insertions / 142 deletions.

## 2. Method

- **Trace flag**: `IMPORT_TRACE_DIR` added in `mapper.js`, default-off, one JSON per mapping call with `{systemPrompt, prompt, model, baseUrl, maxRetries, maxOutputTokens, stream, temperature, timeoutMs, nodeEnv, rawTextSha256, sourceBlocksSha256, structureSha256, structureSortedSha256, attempt, rawResponseText, finishReason, elapsedMs, error}`. Secret-shaped keys redacted recursively; tests assert both default-off and redaction.
- Both environments ran **the same code** (commit `97d88eb9` + the same trace build) with the flag enabled, so the comparison is not contaminated by the later fixes.
- Same DOCX everywhere: `Web-System-3-old.docx`, md5 `f92775511a0f3b60e69bc400d209db66` (`docx-md5.txt`).
- **N=3 full imports per environment** through each running server (local `:5000`, prod loopback `:5000` over SSH), each draft deleted after capture; 2 mapping passes per import in both envs → 12 trace JSONs (`traces/local/`, `traces/prod/`), 6 receipts (`receipts/`).
- Extraction hashes were recomputed locally from the DOCX and matched the trace values exactly (124 sections, 556 source blocks).
- Prod `.env` was temporarily patched with one `IMPORT_TRACE_DIR` line and pm2-restarted, then restored byte-for-byte and restarted again; `prod-env-proof.txt` holds hashes and the touched line only, never values.
- Provider control: 6 direct replays of one captured request at temperature 0.1 and 6 at 0 (`provider-control-*.json`).

## 3. Divergence matrix

| Dimension | Local | Prod | Equal? |
|---|---|---|---|
| DOCX md5 | `f9277551…b66` | `f9277551…b66` | **yes** |
| `rawText` sha256 (mapper input) | `5946a0bc…3b65c44` | `5946a0bc…3b65c44` | **yes** |
| `sourceBlocks` sha256 / count | `f07bc9c2…9d6335` / 556 | same / 556 | **yes** |
| System prompt sha256 / chars | `d7f21d6b…e2a7c2` / 5501 | identical | **yes** |
| User prompt sha256 / chars | `fd88bee9…c949c380` / 169631 | `be40058f…da7a2a7c` / 169354 | **no** (−277 chars) |
| Raw template structure sha256 | `f5d6a7d8…e35dd5` | `1b0b15a9…0d41fbf7` | **no** |
| Raw structure, key-sorted sha256 | `af323d29…92d560` | `1eaa3f88…5890913a2c4` | **no** |
| Normalized structure sha256 (in prompt) | `f9385b4d…b667492e1ea` | `b98a43dc…6575b5d0` | **no** |
| Resolved model / baseUrl / provider | `deepseek-v4-1-flash-1017` / `https://api.mistral.ai/v1` / `mistral.chat` | identical | **yes** |
| temperature | 0.1 | 0.1 | **yes** (before fix; 0 after B) |
| maxOutputTokens | 80000 | 80000 | **yes** |
| stream | true | true | **yes** |
| maxRetries | unset (SDK default) | unset | **yes** (before fix; 0 after B) |
| abort timeout / nodeEnv | 180000 / unset | 180000 / unset | **yes** |
| finishReason / retries-on-validation | `stop` / 1 structural retry per import | identical | **yes** |
| Raw LLM CQI/CAM | empty in all 6 responses | empty in all 6 responses | **yes** |
| Final draft CQI/CAM | filled 3/3 (6817 / 1028 chars) | filled 1/3 (8616 / 1094 chars) | **no** |

### 3.1 Prompt difference, fully accounted for

`structure-diff.json`: 53 differing fields across all 17 variables and all 8 loops; 25 are opaque `semantic.id` UUIDs. The other 28 are 6 labels, 8 `fields`, 4 `exampleRows`, and one whole loop pair — local `alignment_assessment_tasks` vs prod `alignment_summary_assessment` (name, label, binding, sectionTitle, exampleRows, maxRows, referenceOnly, fields). First prompt byte-difference is at offset 165 (a semantic UUID). Crucially, the two CQI/CAM variables are identical apart from their semantic UUID: same names, labels, bindings, `sourceKind`, `sectionTitle`. The prompt difference therefore cannot explain a CQI/CAM-only divergence.

## 4. N=3 response table (raw LLM output, before fixes)

| Env / run | Pass | Latency | finish | Filled scalars | Ref shape | CQI/CAM in raw JSON | Final draft CQI/CAM |
|---|---|---|---|---|---|---|---|
| local L1 | 1 | 12317 ms | stop | 14 | top-level 14, inline 0 | `""` / `""` | — |
| local L1 | 2 | 8993 ms | stop | 14 | top 14, inline 12 | `""` / `""` | 6817 / 1028 |
| local L2 | 1 | 10862 ms | stop | 12 | top 4, inline 10 | `""` / `""` | — |
| local L2 | 2 | 12267 ms | stop | 14 | top 14, inline 0 | `""` / `""` | 6817 / 1028 |
| local L3 | 1 | 10379 ms | stop | 12 | top 4, inline 10 | `""` / `""` | — |
| local L3 | 2 | 9953 ms | stop | 13 | top 13, inline 0 | `""` / `""` | 6817 / 1028 |
| prod P1 | 1 | 15017 ms | stop | 12 | top 4, inline 10 | `""` / `""` | — |
| prod P1 | 2 | 15972 ms | stop | 14 | top 14, inline 12 | `""` / `""` | 0 / 0 |
| prod P2 | 1 | 9963 ms | stop | 14 | top 14, inline 12 | `""` / `""` | — |
| prod P2 | 2 | 17975 ms | stop | 14 | top 14, inline 0 | `""` / `""` | 8616 / 1094 |
| prod P3 | 1 | 13808 ms | stop | 12 | top 13, inline 10 | `""` / `""` | — |
| prod P3 | 2 | 11377 ms | stop | 14 | top 14, inline 0 | `""` / `""` | 0 / 0 |

No truncation, no trace error, no extra retries. Full imports took 40–49 s. Every trace/receipt is in the artifact tree.

## 5. Model resolution — exact source and observed values

`backend/src/shared/lib/llm-client.js` `getDatabaseConfiguredModel` (verbatim, :210–230):

```js
async function getDatabaseConfiguredModel(modelOptions) {
  const { prisma } = require("./db");
  let config;
  try {
    config = await prisma.aiConfig.findUnique({
      where: { id: "default" },
      select: { model: true, baseUrl: true, apiKey: true, provider: true },
    });
  } catch (error) {
    throw new Error("Could not read the AI model configuration from the database.", { cause: error });
  }
  if (!config?.model?.trim()) {
    throw new Error("No AI model is configured in the database.");
  }
  return createConfiguredModel({
    apiKey: config.apiKey || "",
    baseURL: config.baseUrl || undefined,
    model: config.model.trim(),
    provider: config.provider,
  }, modelOptions);
}
```

It reads **only** `prisma.aiConfig`; no `process.env.LLM_*` / `CUSTOM_BASE_URL` reference. Those env vars are used only by `getVercelModel` (:201–207), which the import mapper never calls. Both DBs return the identical `default` row: model `deepseek-v4-1-flash-1017`, baseUrl `https://api.mistral.ai/v1`, provider `mistral`. Local parent `backend/.env` has **no** `LLM_*` keys; prod `.env` has `LLM_MODEL=deepseek-flash`, `LLM_PROVIDER=deepseek`, `CUSTOM_BASE_URL=https://api.deepseek.com` — inert for imports. Traces confirm the resolved `modelId`/`baseUrl`/`provider` are identical in both envs.

## 6. Provider variability control

Direct replay of one captured request from the local environment (same system prompt, prompt, params; `generateText`, no import pipeline), 6 runs at temperature 0.1 and 6 at temperature 0:

| Temperature | Runs | CQI/CAM fabricated | `finishReason` | Unique response hashes | Filled count range |
|---|---|---|---|---|---|
| 0.1 | 6 | 0/6 | `stop` ×6 | 6/6 | 19–21 |
| 0 | 6 | 0/6 | `stop` ×6 | 6/6 | 19–21 |

The provider is run-to-run variable (all 12 hashes unique even at temperature 0), but in this sample it never fabricated CQI/CAM. Combined with the 6 import traces: **0/12 raw import responses and 0/12 direct replays fabricated CQI/CAM**. This is evidence against "the local model randomly fabricated them this time" as the explanation for the reproduced divergence.

## 7. Root cause — deterministic, in our code, outside the LLM request

`backend/src/modules/templates/structure/course-metadata.js:186–190`, inside `applyCourseMetadataToContents`:

```js
// Same-name reuse from the latest syllabus draft: not a role guess — the
// key is already decided, this only refills what the system already owns.
if (overwrite && isEmpty && meta?.latestContents?.[v.name]) {
  next[v.name] = meta.latestContents[v.name];
}
```

`resolveLatestCourseMetadata` (`course-resolver.js:46–59`) supplies `latestContents` from `prisma.syllabus.findFirst({ where: { courseId, curriculumId }, orderBy: { createdAt: "desc" } })` — **any status, any year, no content check**. The mapper correctly left CQI/CAM empty; phase 1 then backfilled them from whatever the most recent syllabus for that course happened to contain.

| Environment / course | Prior syllabus row | Prior CQI / CAM chars | New import's final CQI / CAM |
|---|---|---|---|
| local Web-3 (`cmud81jig…`) | `sbfix_web3_clone2_20261125`, DRAFT, 2026-11-25T01:06Z | 6817 / 1028 | **6817 / 1028** (exact match) |
| prod IT 213 (`cmuoxfgy…`) | `cmwpqz4vo0007ln8knh3imanz`, APPROVED, 2026-11-21 | 8623 / 1094 | 8616 / 1094 (HTML sanitization) |
| prod IT 317 (`cmuvbbe5…`) | none | 0 / 0 | 0 / 0 |
| prod IT 3110 (`cmuvbj77…`) | none | 0 / 0 | 0 / 0 |

Evidence files: `latest-drafts-local.json`, `latest-drafts-prod.json`, `receipts/*`. The rubric text is **not** in the DOCX (searched every extracted block and raw text) and **not** in the LLM output; it is copied from the prior draft. This is the deterministic source of "local filled, prod empty" — it depends on each environment's syllabus history and on which course the import resolves to, not on the model.

## 8. Verdict

| Factor | Verdict | Evidence |
|---|---|---|
| Different DOCX bytes / extraction | **excluded** | identical md5; identical `rawText`/`sourceBlocks` hashes, recomputed |
| Different system prompt | **excluded** | byte-identical sha256 |
| Different template structure | **real but not causal** | 53 differing fields, all metadata; CQI/CAM variable metadata identical; no CQI/CAM divergence in 12 raw responses |
| Different request params / model / baseUrl | **excluded** | identical values in every trace; DB config identical; prod env overrides inert |
| LLM nondeterminism / fabrication | **not supported for this divergence** | 0/12 import responses and 0/12 direct replays fabricated CQI/CAM; provider variance affects field counts and ref shapes only |
| Prior-draft `latestContents` refill | **CONFIRMED cause** | `course-metadata.js:188-190`; local 3/3 filled from a prior draft, prod 1/3 filled from its one course with a prior draft, 2/3 empty with none; exact char-count matches |

Quantified: the reproduced divergence is **3/3 local vs 1/3 prod** on final CQI/CAM presence; the single prod fill maps to the only prod course with prior content. After the fix: **0/1 local and 0/1 prod** on the same courses.

## 9. Task C — source-level fix

- **C (`83d01dff`)**: `applyCourseMetadataToContents` honours a new `reuseLatestContents` option; both import phases pass `reuseLatestContents: false`. An uploaded document is now the authority for authored sections; a previous draft (including an APPROVED one) can no longer backfill a field the model left empty. Other callers keep the legacy behavior by default. One unit test pins default reuse, opt-out and preservation of uploaded content.
- **B (`baa0f194`)**: minimum provider determinism the provider allows — `temperature: 0` (from 0.1) and `maxRetries: 0` (from implicit SDK default). The existing `MAX_IMPORT_MAPPING_ATTEMPTS=3` loop remains the single strict retry policy and only retries when the documented response contract is violated (a required section was left out). No content policing, no re-added hardening sentence.
- **No content gate was reintroduced.** The removed sentence stays removed.

### Live verification after C

| Env | Course with prior rubric draft | Result | Draft |
|---|---|---|---|
| local `:5000` | Web-3, prior draft CQI 6817 | CQI `""`, CAM `""` | created + deleted (200) |
| prod (SSH loopback) | IT 213, prior APPROVED draft CQI 8623 | CQI `""`, CAM `""` | created + deleted (200) |

## 10. Tests

| Gate | Result |
|---|---|
| A: 7 focused import suites | 48 tests, 45 pass, 3 fail — all three reproduce on clean `6d53acf0`/`532f563d` (`imported-lists` file, `source list metadata…`, `creation emphasizes only the cover title…`); eslint 0 |
| B: trace + parity + boundaries + semantic fields | 33 tests, 32 pass, 1 pre-existing fail (`creation emphasizes…`); eslint 0 |
| C: semantic fields + trace + parity + boundaries + template-bindings + cover-title | 63 tests, 61 pass, 2 pre-existing fails (`creation emphasizes…`, `prerequisites binding renders combined Pre/Co…` — the latter reproduced on clean `baa0f194` with `NODE_PATH`); eslint 0 |
| Full suite | not run (no shared contract change beyond an opt-in option flag) |

## 11. Deploy convergence / live receipts

| Check | Value |
|---|---|
| Feature branch / `Agaseeyyy/main` | `83d01dff` (three clean FF pushes, no force; HEAD = both refs) |
| Parent `main` | `83d01dff` (three FF merges; pre-existing user work preserved) |
| Local backend | PID **448780**, cwd parent `backend`, fds 1/2 → `/tmp/opencode/backend-main.log`, `IMPORT_TRACE_DIR` unset, healthz 200 |
| Prod | HEAD `83d01dff`, clean tree, auto-deployed on each push, public healthz 200 |
| Prod `.env` / mapper during experiment | patched then restored; sha256 identical before/after (`prod-env-proof.txt`) |
| Drafts | 6 trial + 2 verification drafts created and deleted; off-limits drafts untouched |
| API keys | never printed; masked in every artifact (`mask-scan.txt`) |

## 12. Rollback

`git revert 83d01dff` (restores prior-draft refill), `git revert baa0f194` (restores temperature 0.1 / implicit retries and removes tracing), `git revert 97d88eb9` (restores the gate); FF push each to `Agaseeyyy/main`, FF-merge parent, restart backend. Documentation-only commits may stay.

## 13. Caveats

- Provider output remains run-to-run variable: 6/6 unique response hashes even at `temperature: 0`. Equal requests do not guarantee byte-equal completions; scalar completeness and inline-vs-top-level reference shape still vary. The fix removes the *content* divergence, not that variance.
- Fabrication was not reproduced in 15 controlled calls (0/15). The owner's original observation of fabricated strings remains explained by the prior-draft refill path; no pre-fix raw response for those exact drafts was preserved, so that specific historical attribution is inference backed by exact char-count matches, not a captured raw response.
- Prod trial courses differ from local Web-3: auto-detection hit a course that already had a syllabus for the current term (HTTP 409 on the first attempt), so explicit free placements were used. This difference is what exposed the `latestContents` mechanism.
- The public Next.js proxy cuts imports at ~30 s; all trials used the direct backend (`127.0.0.1:5000` locally, SSH loopback on prod).
- `IMPORT_TRACE_DIR` dumps full prompts/responses (~190 KB per call); keep it unset in normal operation. It is env-gated, default-off, and redacts secret-shaped keys.

## 14. Artifact index

`analysis.json`, `structure-diff.json`, `snapshot-local.json`, `snapshot-prod.json`, `latest-drafts-local.json`, `latest-drafts-prod.json`, `provider-control-temp01.json`, `provider-control-temp0.json`, `traces/local/*.json` (6), `traces/prod/*.json` (6), `receipts/*.json` (8), `tests/*.log` (4), `prod-env-proof.txt`, `docx-md5.txt`, `mask-scan.txt`.
