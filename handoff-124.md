# Handoff §124 — import prod/local divergence: differential proof + source fix

**Full report:** `test-records/import-divergence/REPORT.md` (+ traces, receipts, snapshots,
provider controls, latest-draft evidence, hashes and masking proof in the same folder).

## Result

- **Task A:** removed the deterministic CQI/CAM grounding gate and the `afb80380` prompt
  hardening (`97d88eb9`); pre-§122 prompt restored byte-for-byte; `inlineScalarReferences` +
  `rawReferences` merge kept; gate tests deleted.
- **Task B:** N=3 full imports per env through the running servers with the same DOCX and the
  same instrumented code. Extraction hashes, system prompt, all request params and the resolved
  model/baseUrl are **identical**. The two template structures differ (53 metadata fields,
  including a loop rename), but CQI/CAM variable metadata is identical and **all 12 raw LLM
  responses left CQI/CAM empty**. Provider control: 6+6 direct replays, 0/12 fabrications, 6/6
  unique responses even at temperature 0.
- **Root cause:** `course-metadata.js:186–190` refills empty fields from
  `meta.latestContents` — the most recent syllabus for that course in each DB. Local Web-3's
  prior draft (CQI 6817, CAM 1028) was copied verbatim into the new import; prod filled only
  the one course that had a prior APPROVED draft (8623/1094) and left the other two empty.
  This, not the model, is the deterministic prod/local divergence (3/3 vs 1/3).
- **Task C:** `83d01dff` adds opt-out `reuseLatestContents` and disables it in both import
  phases; `baa0f194` pins `temperature: 0`, `maxRetries: 0` and keeps the env-gated
  `IMPORT_TRACE_DIR` diagnostic (default-off, masked). No content gate, no hardening sentence.

## Gates / live

- A 45/48, B 32/33, C 61/63 — all failures are pre-existing and reproduced on clean commits;
  eslint 0 throughout.
- Post-fix live: local Web-3 and prod IT-213 (both with prior rubric drafts) now import with
  CQI/CAM `""`; all eight throwaway drafts deleted; off-limits drafts never touched.

## Deploy

- `97d88eb9`, `baa0f194`, `83d01dff` FF-pushed to feature and `Agaseeyyy/main` (no force);
  parent `main` FF-merged three times, pre-existing user work preserved.
- Local backend PID **448780** from parent `backend/`, fds → `/tmp/opencode/backend-main.log`,
  trace flag unset, healthz 200. Prod auto-deployed `83d01dff`, clean tree, healthz 200.
- Prod `.env` temporarily instrumented then restored byte-for-byte (hash proof in
  `prod-env-proof.txt`); no API key was ever printed or stored.

## Rollback

`git revert 83d01dff`, `git revert baa0f194`, `git revert 97d88eb9` (in that order), FF push,
FF-merge parent, restart backend. Docs commits may stay.

## Caveat

Provider output is still run-to-run variable (6/6 unique responses at temperature 0), so field
completeness and reference shape can vary; the fix removes the content divergence, not that
variance.
