# §123 — DOCX-grounding gate gap on local imports (2026-11-25)

Follow-up to §122 (`afb80380`). All work is read-only except the two throwaway imports
below (create → capture → delete) and the code/test/doc commits. No user draft was read,
written or generated on; no schema, migration, `ai_config`, template or citation change.

## 1. Headline / honest conclusion

The gate in `afb80380` was **already firing for the current local template**. Every local
draft that still shows the fabricated CQI/CAM strings was imported **before** that fix.
The user is looking at stale pre-fix drafts, not a live regression.

The gate was nevertheless **fragile**: it matched only an exact semantic-role value
(`rubric` / `cqi_measures`). A template that keeps the same destination but omits or renames
the role (older/ad-hoc mappings) bypasses it entirely — exactly the failure class reported.
This commit makes the gate destination-based (role **or** binding **or** name/label) and adds
tests for both naming shapes. No genuinely-grounded content is blocked.

## 2. Role / binding values found (prime hypothesis — DISPROVEN)

| Environment | Template | Variable | `name` | `label` | `binding` | `semantic.role` | top-level `semanticRole` | `valueSource` |
|---|---|---|---|---|---|---|---|---|
| Local clone | `cmw3bfkv70003d7seat5iemp1` ("CCS official test mappings") | CAM | `course_assessment_measures` | `IX. COURSE ASSESSMENT MEASURES` | `user_input` | **`rubric`** | `null` | `null` → `user` |
| Local clone | same | CQI | `continuous_quality_improvement_measures` | `Continuous Quality Improvement Measures` | `cqi_measures` | **`cqi_measures`** | `null` | `user` |
| Prod | `cmwk870pj00vooj8kws77qjhw` ("CCS Official Template") | CAM | `course_assessment_measures` | `IX. COURSE ASSESSMENT MEASURES` | `user_input` | **`rubric`** | `null` | `null` → `user` |
| Prod | same | CQI | `continuous_quality_improvement_measures` | `Continuous Quality Improvement Measures` | `cqi_measures` | **`cqi_measures`** | `null` | `user` |

Both templates use the canonical gated roles, byte-identical for these two fields (§122 had
already established this for all 20 variables). `normalizeValueSources()` preserves `semantic`
and `semanticRole`, so the mapper receives these values unchanged.

## 3. Hypothesis discrimination

| # | Hypothesis | Verdict | Evidence |
|---|---|---|---|
| a | Local template uses different role values/names | **DISPROVEN** | Table above: local and prod both `rubric` / `cqi_measures` |
| b | Different import entry path bypasses the gate | Not the cause | Both `importAndCreateDraft` and `repository-standards.prepareRepositoryStandards` call the same `mapImportedTextToContents`; log line 30 is `POST /api/v1/syllabus/import` |
| c | Fabricated text overlaps ≥ 0.7 | **DISPROVEN** | Real DOCX text (139,636 chars, 942 tokens): CQI overlap **0.50**, rubric **0.53** — both below 0.7; see `unit-repro.txt` |
| d | Drafts predate `afb80380` | **CORRECT — root cause of the report** | Fix committed 2026-11-25 09:59:26 +0800 (01:59:26Z); backend restarted 10:00:05. Newest affected `importedAt` = `2026-11-25T00:41:22.343Z` (08:41 local). All 29 affected drafts predate the fix; no draft has `createdAt > 09:59` before this session's two throwaways |
| e | `canImportVariable` / variable list omits the fields | DISPROVEN | CQI/CAM have `locked:false`, role-based `valueSource:user`; they are present in `structure.variables` and reach `dropUngroundedUserScalars` |
| f | Gate is too narrow (role-name-only) | **CONFIRMED — latent gap, hardened here** | Gate matched exact role only; any template with the same destination but `role:"generic"` bypassed it |

Note: a post-fix import *was* attempted by the user (log line 30, `POST /api/v1/syllabus/import`
200, draft `cmwvhob9l0000wtseymms01na`) but that draft was deleted before this investigation
and left no audit row. §122's own post-deploy receipts already show assessment/CQI empty on
both sides.

## 4. Fix (code commit `1378cf19`, one revertible commit)

`backend/src/modules/syllabus/import/mapper.js`:

```js
const GROUNDED_USER_ROLES = new Set(["rubric", "cqi_measures"]);
const GROUNDED_TOKEN_OVERLAP_MIN = 0.7;

function isGroundedUserScalar(variable) {
  const role = variable?.semanticRole ?? variable?.semantic?.role;
  if (GROUNDED_USER_ROLES.has(role)) return true;
  if (String(variable?.binding ?? "").toLowerCase() === "cqi_measures") return true;
  const label = `${variable?.name ?? ""} ${variable?.label ?? ""}`.toLowerCase().replace(/[_-]+/g, " ");
  return /continuous quality improvement|quality improvement measures|\bcqi\b|course assessment measures|assessment measures|\brubric\b/.test(label);
}
```

`dropUngroundedUserScalars` now uses `if (!isGroundedUserScalar(variable) || !variable.name ||
references.has(variable.name)) continue;`. Everything else — source-reference skip, 0.7
overlap threshold, move to `_unmapped` — is unchanged. Patterns are limited to these two
authored sections; generic grading/assessment fields are unaffected. Separators (`_`/`-`) are
normalized so storage names such as `course_assessment_measures` match.

## 5. Gates

| Gate | Result |
|---|---|
| `syllabus-import-scalar-parity` | **7/7 pass** (5 §122 + 2 new: alias-shape drop, alias-shape grounded keep) |
| `syllabus-import-field-boundaries` | **9/9 pass** (one pre-existing fixture made genuinely grounded) |
| Focused import batch (7 suites) | 49/52 pass; the 3 failures (`imported-lists` file + `source list metadata…` + `creation emphasizes only the cover title…`) reproduce on clean `532f563d` — pre-existing |
| eslint (3 changed files) | exit 0 |
| Full suite | not run (no shared contract change) |

## 6. Import receipts

All imports used `Web-System-3-old.docx`, md5 `f92775511a0f3b60e69bc400d209db66`
(both local copies identical). Full raw responses: `import-after-local.json`,
`import-after-prod.json`.

| Env | Draft | Result | CQI | CAM | `_unmapped` (relevant) | Scalars | Loops |
|---|---|---|---|---|---|---|---|
| Local clone (:5000, template `cmw3bf…`) | `cmwvicx0n0004icsectgky7ri` (deleted) | 200, 46s | `""` | `""` | no CQI/CAM fabricated entries | all 20 non-CQI/CAM scalars filled (description 744, grading 522, references 7195) | CO 7, outline 12, req 2, grading 4, LP 12, PO 6 |
| Local clone first pass | `cmwvib2ls0001icselhzypv7u` (deleted) | 200, 59s | `""` | `""` | CQI/CAM absent | 18/20 (references empty this run — model-shape variance) | identical loops |
| Prod (SSH tunnel → :5000, template `cmwk870…`) | `cmwvifa2h0003n28khku2zv08` (deleted) | 200, 35s | `""` | `""` | no CQI/CAM fabricated entries | all 20 non-CQI/CAM scalars filled | CO 7, outline 12, req 2, grading 4, LP 12, PO 0 (locked on prod) |

Both throwaway drafts were deleted immediately (DB count 0 confirmed locally and on prod).
The public Next.js proxy cuts imports at ~30s; prod was checked through a direct SSH tunnel.

## 7. Affected older local drafts — do NOT modify

29 drafts in `syllabus_catalog_prod_clone_20261103` carry the fabricated strings. Complete IDs,
timestamps and snippets: `affected-drafts.txt`. Representative:

- `sbfix_web3_clone2_20261125`, `sbfix_web3_clone_20261125` (newest, imported `00:41:22Z`)
- `ra_reject_accept_0..4` (`23:54:56Z`)
- `oracle_smoke_web3_20261125`, `w4s_w1/w2/w3_web3_20261125`, `oracle_o1/o1b_web3`,
  `ee_k1/k2_web3_20261125`, `assume_l1/l1b/l1c/l2/l2b/l2c_web3`,
  `ipb_r1/r2/r3_web3`, `cu_u1/u1b/u2/u2b/u6_web3` (all `19:15:29Z`)

CQI snippet: `1. The instructor reviews quiz and laboratory exercise results every two weeks
and reteaches topics where class mastery falls below 75%.` CAM snippet: `MIDTERM PROJECT RUBRIC
Criteria Rating 20 15 10 5 …`. They were left untouched; re-import to clean them.

## 8. Deploy convergence

| Check | Value |
|---|---|
| Feature branch | `1378cf19` (FF from `532f563d`, pushed with no force) |
| `Agaseeyyy/main` | `1378cf19` (FF, `git ls-remote` HEAD/main/feature all equal) |
| Parent `main` | `1378cf19` (FF-merge; pre-existing uncommitted user work preserved) |
| Local backend | PID **402420**, cwd `/home/agaseeyyy/Documents/projects/personal/syllabus-system/backend`, fds → `/tmp/opencode/backend-main.log`, `isGroundedUserScalar` present in loaded tree, `/api/v1/book-lookup/healthz` 200 |
| Prod | `/home/ubuntu/projects/syllabus-system` HEAD `1378cf19`, clean tree, mapper helper present, healthz 200 |

## 9. Rollback

`git revert 1378cf19` on `fix/concept-match-judge-tier`, FF push to `Agaseeyyy/main`, FF-merge
local parent `main`, restart the backend. Documentation-only commits may stay. This restores
the role-only gate; `afb80380` and its inline-scalar fix remain intact.

## 10. Caveats

- The user's deleted post-fix draft could not be inspected (no audit row); conclusion for that
  specific request rests on §122's post-deploy receipts and the live reproductions above.
- Import scalar completeness varies with the model's chosen response shape (§122 documented
  the same); CQI/CAM suppression is deterministic and unaffected by that variance.
- No `ai_config`, schema, migration, template, §112 byte-pin or citation pipeline change.
