# §122 — Prod vs local DOCX import parity (2026-11-25)

## 1. DOCX ground truth — verdict

The uploaded file is `Web-System-3-old.docx`, md5 `f92775511a0f3b60e69bc400d209db66`
(two local copies, identical bytes: `~/Downloads/` and `syllabus-system/.playwright-mcp/inputs/`;
prod's temp upload was purged). Full extraction: `DOCX-GROUNDTRUTH.txt`.

**The DOCX contains the course description, grading computation, grading-system rows,
references, course outcomes/outline/requirements and learning-plan matrix.** Verbatim:

> This course provides a comprehensive dive into building data-driven, full-stack JavaScript
> applications that bridge the gap between client-side interfaces and complex server-side logic. …

> Midterm Grade (MG) = Class Standing (0.40) + Midterm Examination (0.30) + Project (0.30)

**The DOCX does NOT contain "IX. COURSE ASSESSMENT MEASURES", CQI, or any rubric.** All `w:t`
nodes in every document part were searched: the only "assessment" hits are `ASSESSMENT TASKS`
(column of the teaching-learning matrix) and "students must take and pass all onsite and offsite
assessments" (classroom policies). There is no "instructor reviews quiz and laboratory exercise
results", no rubric criteria table.

Therefore:
- **Prod is correct to leave `course_assessment_measures` and `continuous_quality_improvement_measures` empty.**
- **Local was wrong**: those two fields were *synthesized* by the import LLM. Quoted fabricated
  content (local draft `cmwvg8isj0003r1setxtn72pw`, pre-fix):
  > 1. The instructor reviews quiz and laboratory exercise results every two weeks and reteaches
  > topics where class mastery falls below 75%. …
  > MIDTERM PROJECT RUBRIC Criteria Rating 20 15 10 5 Data Model and Schema Entities, keys and
  > cardinality are complete and normalized; …
- Token overlap against the source is 0.41 (CQI) and 0.36 (rubric), versus 0.92 (description)
  and 1.00 (grading computation) for genuine mapped content.

**Correction to the brief's evidence #2:** the brief says prod stored *all 20 scalars empty*.
The prod DB row `cmwvga8l50002pi8kstxkta64` (stats 14/20 matched, 10 unmapped — those parts
match the brief) actually stores 18 non-empty scalars: `course_description` 748 chars,
`grading_computation` 520, `suggested_additional_references` 7195, `course_title` 56, etc.;
only assessment/CQI are `""`. The "all empty" state is an *intermediate model response*, not the
stored draft. Both facts are reported rather than silently reconciled.

## 2. Root cause (verbatim evidence)

`backend/src/modules/syllabus/import/mapper.js` (`sanitizeMapped`, pre-fix ~:306) sets
`out[vn] = typeof v === "string" ? … : ""`. `normalizeSourceBlockReferences` (pre-fix :412)
read **only** the top-level `_sourceBlocks` map. The captured raw LLM response against the
prod template (`raw-llm-inline-scalar-refs.json`) contains:

```json
"course_description": {"sourceBlocks": ["tbl_1:r11:c0:p0"]},
"suggested_additional_references": {"sourceBlocks": ["p_413", "p_414", …]},
"grading_computation": null
```

Those inline scalar reference objects are legal in shape (the loop-field form) but were not
recognized for scalars, so every such scalar was silently written as `""`. This is the
all-scalars-empty mechanism; it is model-shape dependent, which is why prod and local diverge
on the same file. Prod log around the 01:34 import shows **no** mapping failure and only a
structural retry:

```
backend start: [import] mapping attempt 1 omitted program_outcomes; retrying with feedback
backend start: [llm-client] ttfb=1065ms
backend start: POST /api/v1/syllabus/import 200 37656.589 ms - 81690
```

## 3. Hypothesis discrimination

| # | Hypothesis | Verdict | Evidence |
|---|---|---|---|
| a | LLM call fails / times out on prod | Not the cause of empty scalars | No `[import] LLM mapping failed` beside the 01:34 import; `ttfb=628–8764ms`; raw response is valid JSON; one structural retry only |
| b | Template `semantic`/`valueSource`/sanitize drops scalars | **Sanitize shape = CONFIRMED; template = excluded** | Raw inline objects + `sanitizeMapped` coercion; all 20 normalized variable metadata identical between prod and clone templates; template-copy experiment fills scalars |
| c | Different import route on prod | Excluded | Prod log `POST /api/v1/syllabus/import` one-shot; local full API import uses the same route and service |
| d | Provider unreachable / slow from VPS | Excluded | Identical `ai_config` (`mistral`/`deepseek-v4-1-flash-1017`); normal ttfb; no 4xx/5xx in that import |
| e | Different DOCX bytes | No evidence | Two local copies same md5; filename, stats and all 10 unmapped headings identical prod vs clone |
| f | Local synthesizes absent content | **CONFIRMED** | Fabricated CQI/rubric quoted above; absent from every `w:t` in the DOCX |

**Template experiment (decisive, clone DB):** prod's `CCS Official Template` structure was copied
into `syllabus_catalog_prod_clone_20261103` as `cmprodparity00000000000001`, made the default,
and the same DOCX imported through the real API on candidate backend :5001. Result: 18/20 scalars
filled, loops filled (draft `cmwvh5qxv0002zbsexd3u2pye` — created and deleted). Therefore the
template is not the cause. The test template and changed default were removed afterwards.

## 4. Fix (code commit `afb80380`, one revertible commit)

`backend/src/modules/syllabus/import/mapper.js`:
- `:20-21` named constants `GROUNDED_USER_ROLES = {rubric, cqi_measures}`,
  `GROUNDED_TOKEN_OVERLAP_MIN = 0.7`.
- `:439` `inlineScalarReferences` accepts inline `{sourceBlocks:[…]}` / `{sourceCell:"…"}` on
  scalar variables; `:637-642` merges them with `_sourceBlocks` before validation, so source HTML
  is placed instead of `""`.
- `:462` `dropUngroundedUserScalars` drops non-empty rubric/CQI string fallbacks whose ≥3-char
  token overlap with the extracted document is < 0.7, and records them under `_unmapped`.
- `:570` prompt now states that template labels/example rows are not evidence and absent fields
  must be returned empty and named in `_unmapped`.
- New `backend/tests/syllabus-import-scalar-parity.test.js` (5 tests).

No schema, migration, `ai_config`, citation pipeline, template, §112 byte-pin or user-draft change.

## 5. Gates and receipts

| Gate | Result |
|---|---|
| New focused suite | 5/5 pass |
| Focused import batch (7 suites) | 47/50 pass; the 3 failures (`imported-lists` file + `source list metadata…` + `creation emphasizes only the cover title…`) reproduce on clean `0ba1686a` with the original mapper — pre-existing |
| eslint (2 changed files) | exit 0 |
| Full suite | not run (no shared contract change) |

| Environment | Draft id | Outcome | Scalar receipt | Loops |
|---|---|---|---|---|
| Local clone, prod template (candidate :5001) | `cmwvh5qxv0002zbsexd3u2pye` (deleted) | 200 | 18/20 filled; assessment/CQI/SDG empty; `course_description` 744, `grading_computation` 518, references 7086 | CO 7, outline 12, requirements 2, grading 4, LP 12, PO 6 |
| Prod post-deploy, direct backend | `cmwvhd7ef0006zr8kkx9huaxq` (deleted) | 200 | 18/20 filled; assessment/CQI/SDG empty; description 748, grading 520, references 7086 | CO 7, outline 12, requirements 2, grading 4, LP 12 |
| Prod stray from public-proxy timeout | `cmwvh9a440001zr8krgiuqr7e` (deleted) | client 500, backend completed | same shape as above stats 14/20 | — |

Raw API responses: `local-import-receipt.json`, `prod-import-receipt.json`,
`prod-postdeploy-draft-receipt.txt`. No off-limits draft was read, written or generated on.

## 6. Deploy convergence

- Base and all refs verified `0ba1686a` before push; `git ls-remote Agaseeyyy` after push:
  `HEAD`, `refs/heads/main`, `refs/heads/fix/concept-match-judge-tier` all `afb80380`
  (clean FF, no force). Parent `main` FF-merged to `afb80380` (user commits preserved).
- Local backend restarted from parent `backend/` as PID 377021, fds → `/tmp/opencode/backend-main.log`,
  `/api/v1/book-lookup/healthz` → 200.
- Prod CI/CD picked up the push automatically: `git rev-parse HEAD` = `afb80380`, clean tree;
  `https://cspc-sam.agatech.dev/api/v1/book-lookup/healthz` → 200. No manual prod deploy.
- Caveat: the public Next.js proxy cuts imports at ~30s (backend needs ~35–40s); two public
  requests returned 500 to the client while the backend completed and created drafts. Use the
  direct backend/SSH tunnel for large imports. Not changed here (proxy config out of scope).
- Observation only: prod `.env` has `CITATION_ASSUME_CONTEXT=true`; not modified, no causal role.

## 7. Rollback

`git revert afb80380` on `fix/concept-match-judge-tier`, fast-forward `Agaseeyyy/main` to the
revert, and FF-merge local parent `main`; restart the backend. Documentation-only commits may
stay. This restores the original strict `_sourceBlocks`-only scalar handling and the old prompt.
