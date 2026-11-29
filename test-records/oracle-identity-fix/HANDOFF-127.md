## §127 — Evidence-oracle identity-gate fix (D1 HIGH, D2 LOW)

Next free section: **§128**.

**Deliverable:** one revertible code commit `4b417259` (`backend/src/modules/ai/references/evidence-oracle.js` + `backend/tests/ai-evidence-oracle.test.js`) and docs `test-records/oracle-identity-fix/{REPORT.md,HANDOFF-127.md}`. Harness `live-repro.cjs` and receipts `live-repro.json` / `live-repro-log.txt` remain untracked artifacts in that directory. No rung order/toggle/default, budget, cache, line-limit, planner, §112 judge, citation-pipeline or flag change.

**Result:** D1 fixed — both DOI rungs (Zenodo record and `fetchDoiLanding`) now require DOI family **and** external-title identity. Acceptance: distinct-token overlap ≥0.6 of the shorter title (catalog needs ≥2 tokens; missing remote title rejects; authors corroborate only below 0.8). Live D1 scenario now yields `identity_rejected / title_mismatch` and **0 lines** (was 3 wrong-book lines); legitimate clean-cache Zenodo fetches still yield 12 lines with full provenance. D2 fixed — `budgetReason()` runs before the disabled-rung branch, so `per_week_fetch_budget` / `global_fetch_budget` is recorded even when the next rung is disabled.

**Tests:** 20/20 oracle unit+integration pass (5 new: D1 matrix, Zenodo PASS/PASS/REJECT/missing, `fetchDoiLanding` counterpart, D2 ordering). §117 integration, topic-evidence byte-pin, unified-chain green; 5 failures in week-gap/refusals are pre-existing (baseline-verified). Eslint clean on changed files.

**Deploy:** at the code deploy all refs (feature + `Agaseeyyy/main` + parent `main` + prod VPS) were `4b417259` (FF only); a docs-only commit was then FF pushed to feature + `main`, and parent + prod auto-deploy converged to the tip of that same line. Local `:5000` restarted from parent backend: PID **490530**, fds → `/tmp/opencode/backend-main.log`, healthz **200**. Prod healthz **200**; `EVIDENCE_ORACLE_ENABLED` **ABSENT** in prod `backend/.env` and pm2 env — oracle stays disabled.

**Rollback:** `git revert 4b417259`, FF push, restart backend. Candidate `:5001` stopped; no user-draft writes; no prod env/DB change.

**Caveats:** optional E2E skipped (expired QA cookie, no password available). R2 still structurally limited, R3 needs a key, judge acceptance remains golden-only. Pre-fix tagged cache rows (if any) persist to TTL; repro rows were deleted.
