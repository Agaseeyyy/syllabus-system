# Handoff §123 — import grounding gap on local imports

**Full report:** `test-records/import-grounding-gap/REPORT.md` (+ `unit-repro.txt`,
`affected-drafts.txt`, `import-after-local.json`, `import-after-prod.json`).

## Result

- The §122 gate was already firing for the current local template. The 29 local drafts still
  showing fabricated CQI/CAM were all imported **before** `afb80380` (fix 09:59:26 +0800;
  newest affected `importedAt` 00:41:22Z). Root cause of the report = stale drafts (hypothesis d).
- Prime hypothesis (a: different role values) is **disproven** — both local and prod templates
  use `semantic.role = "rubric"` / `"cqi_measures"` with identical bindings/names.
- Overlap (c) is **disproven** — 0.50 (CQI) / 0.53 (rubric) against the real DOCX, below 0.7.
- Latent gap (f) confirmed and fixed: the gate was role-exact-only. `1378cf19` adds
  `isGroundedUserScalar()` matching role OR `binding:"cqi_measures"` OR specific
  name/label patterns (separator-normalized), with grounded-content-positive tests.

## Deploy

- `1378cf19` FF-pushed to `fix/concept-match-judge-tier` and `Agaseeyyy/main`; parent `main`
  FF-merged (user work untouched); prod auto-deployed and converged (healthz 200).
- Local backend restarted: PID **402420**, cwd parent `backend/`, fds → `/tmp/opencode/backend-main.log`.
- Fresh local + prod throwaway imports both returned CQI/CAM empty and were deleted; no user
  draft touched.

## Gates / rollback

7/7 scalar-parity, 9/9 field-boundaries, eslint 0; 3 unrelated import-suite failures reproduce
on clean `532f563d`. Rollback: `git revert 1378cf19`, FF push/merge, restart backend.

## Next

Re-import (do not edit) the 29 drafts listed in `affected-drafts.txt` if their CQI/CAM must be
cleared. The deleted post-fix draft `cmwvhob9l0000wtseymms01na` left no audit row, so its
exact contents could not be inspected.
