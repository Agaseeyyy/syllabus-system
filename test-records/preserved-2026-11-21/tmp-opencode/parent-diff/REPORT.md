# Parent worktree — uncommitted changes investigation (READ-ONLY)

Parent worktree: `/home/agaseeyyy/Documents/projects/personal/syllabus-system`
Feature worktree (this session): `/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection`
No repo files were modified, staged, or committed.

## 1. Repo identity / state (verbatim)

- `branch --show-current`: **main**
- `rev-parse HEAD`: **5d1f434363426bcc9e040eddae7b57c339b05961**
- `git log --oneline -10`:
  ```
  5d1f4343 docs: record reformat verification and already-satisfied outcome (§63)
  90c2ce3f test(records): reformat-verification and already-satisfied evidence (§63)
  60e161da feat(ai): report already-satisfied citation requests as an outcome, not a failure
  727654f0 docs: record formatting-by-path matrix (§62)
  a076c7f6 test(records): formatting-through-every-path matrix (§62)
  5c866ef3 docs: record consolidated canonical storage (§59-§61)
  fa284fb3 test(records): mode-sweep completion and consolidation evidence
  3cbf5912 fix(ai): unified canonical reference storage across generation paths
  8862de77 docs: record full-path books canonicalization (§58)
  59fd9a8c fix(ui): preserve list envelopes in rich-text suggestion preview
  ```
- `status --porcelain=v1 | sort` status-letter counts: **44 `??` (untracked), 50 ` D` (deleted, unstaged), 10 ` M` (modified, unstaged)**. Nothing staged.
- Unstaged `diff --stat`: **60 files changed, 6 insertions(+), 14618 deletions(-)**. Staged `diff --cached --stat`: **empty**.

## 2. The §63 commits (reference stats)

- `git diff 60e161da^ 60e161da --stat` → 10 files, **262 insertions(+), 1 deletion(-)**:
  ai.service.js (+16), already-satisfied.js (+59, new), ai-already-satisfied.test.js (+127, new),
  generate-ai-suggestion.action.ts (+9), ai-copilot-panel.tsx (+2), generation-status.tsx (+20),
  draft-syllabus-layout-assistant.tsx (+1), use-draft-syllabus-ai.ts (+14/-1), types/ai.ts (+1),
  generation-status-selection.test.tsx (+14).
- `show --stat 5d1f4343` → INSTRUCTOR_COURSE_SELECTION_FIXES_HANDOFF.md, **+32 lines**.
- `show --stat 90c2ce3f` → **48 files** under `test-records/round63/`, **14322 insertions** (incl. 5 PNGs).

## 3. Per-file table

| File | Status | What the working-tree change does (vs HEAD) | Pure revert of §63? |
|---|---|---|---|
| frontend/src/modules/syllabus/components/ai-copilot/ai-copilot-panel.tsx | M | Drops the `reasonCode` prop from `AICopilotPanel`'s signature and stops forwarding it to `GenerationStatus`. | **Yes** (exact; blob = 60e161da^) |
| frontend/src/modules/syllabus/components/ai-copilot/generation-status.tsx | M | Removes the `reasonCode` prop AND the whole §63 neutral terminal card: the `if (reasonCode === "ALREADY_SATISFIED")` branch that returned a `role="status"` info card (CheckCircle2Icon, no alert, no action buttons). | **Yes** (exact; blob = 60e161da^) |
| frontend/src/modules/syllabus/components/draft/draft-syllabus-layout-assistant.tsx | M | Removes `reasonCode: ai.generationReasonCode` from the props built for the copilot panel. | **Yes** (exact; blob = 60e161da^) |
| frontend/src/modules/syllabus/hooks/use-draft-syllabus-ai.ts | M | Removes the `generationReasonCode` state, its reset, the poll-time `reasonCode` capture, the hook return field, and the neutral `toast.message` branch — ALREADY_SATISFIED now falls through to `toast.error`. | **Yes** (exact; blob = 60e161da^) |
| frontend/src/modules/syllabus/actions/generate-ai-suggestion.action.ts | M | Removes `reasonCode?: string` from all three `GetSyllabusGenerationJobResult` variants and stops reading/returning `body.reasonCode` for done/failed/other jobs. | **Yes** (exact; blob = 60e161da^) |
| frontend/src/modules/syllabus/types/ai.ts | M | Removes `reasonCode?: string | null` from `AICopilotPanelProps`. | **Yes** (exact; blob = 60e161da^) |
| frontend/test/generation-status-selection.test.tsx | M | Deletes the §63 test asserting ALREADY_SATISFIED renders a neutral info card (role=status, no alert, no buttons). | **Yes** (exact; blob = 60e161da^) |
| backend/src/modules/ai/ai.service.js | M | Removes the `detectAlreadySatisfied`/`alreadySatisfiedError` import and the pre-engine early-exit that threw a neutral ALREADY_SATISFIED outcome for all-already-cited add requests. | **Yes** (exact; blob = 60e161da^) |
| backend/src/modules/ai/generation/already-satisfied.js | D (deleted) | Removes the new §63 helper (`detectAlreadySatisfied`, `alreadySatisfiedError`, `alreadySatisfiedMessage`, REASON_CODE) added by 60e161da. | **Yes** (blob added by 60e161da, unchanged at HEAD) |
| backend/tests/ai-already-satisfied.test.js | D (deleted) | Removes the 127-line §63 unit-test file added by 60e161da. | **Yes** (blob added by 60e161da, unchanged at HEAD) |
| INSTRUCTOR_COURSE_SELECTION_FIXES_HANDOFF.md | M | Removes the entire §63 section (32 lines) added by docs commit 5d1f4343 ("## 63. Reformat verification …"). | **Yes** (exact; blob = 5d1f4343^) |
| test-records/round63/* (48 files) | D (deleted) | Removes all 48 evidence files (JSON/PNG/logs/scripts/RESULTS.md) added by records commit 90c2ce3f. 48 deleted = 48 added, exact match. | **Yes** (reverts 90c2ce3f) |
| backend/scripts/audit-conflated-koha-rows.js | M | **Genuine work, NOT a §63 revert.** Filters `multi` to rows with `r.rawData?.biblioId != null` (comment: null-biblioId rows are OpenAlex books that absorbed a CSPC URL, handled separately) and removes one blank line. | **No** — see flag below |

## 4. Classification test

- `git show 60e161da | git apply -R --check` **fails (exit 1)** on all 10 files: "patch does not apply" / "No such file or directory". This is expected when the revert is *already in the working tree* — there is no §63 "new" content left to reverse. It is consistent with a completed revert, not evidence against one.
- Definitive content test (`git hash-object <file>` vs `git rev-parse 60e161da^:<path>`): **all 8 modified source files from 60e161da match 60e161da^ byte-for-byte (MATCH-OLD)**; none match HEAD. The handoff doc matches `5d1f4343^` byte-for-byte. The two deleted JS files' HEAD blobs equal the blobs added by 60e161da. The 48 deleted round63 files equal the 48 files added by 90c2ce3f.
- The working-tree audit-script blob (`55bbcf7e…`) **does not exist anywhere in git history** (`git log --all` blob search), so that edit is new, uncommitted work, not a checkout of an older commit.

## 5. Panel-file section — what UI behavior disappears if committed

The frontend panel files form one data path: poll action → hook → layout-assistant prop builder → `AICopilotPanel` → `GenerationStatus`. The unstaged edits sever that path entirely:

- **Backend/action/hook:** `reasonCode` is no longer read from failed/done job responses or stored as `generationReasonCode`; on ALREADY_SATISFIED the hook emits a red error toast (`toast.error`) instead of the neutral `toast.message`. The backend no longer short-circuits an all-already-cited add request into a neutral outcome, so those requests fall through to the normal engines/no-op failure path.
- **Panel component:** `AICopilotPanel` no longer declares or forwards `reasonCode`.
- **GenerationStatus:** the entire `reasonCode === "ALREADY_SATISFIED"` branch is gone — the neutral `role="status"` info card (green CheckCircle2Icon, message text, **no** `role="alert"`, **no** Accept/Reject/Apply buttons) disappears. Such a job would instead render via the ordinary failed/generic path (destructive styling / clarification banner logic).
- **Tests:** the regression test that pinned the neutral-card behavior is deleted, so nothing guards it.
- Net effect: the §63 feature — "report already-satisfied citation requests as a neutral outcome, not a failure" — is completely absent from the UI and backend if these changes were committed.

## 6. FLAG — genuine user work (not a revert)

`backend/scripts/audit-conflated-koha-rows.js` contains a real, never-committed edit (blob not in any commit). Diff snippet:

```diff
@@ -81,7 +81,11 @@ async function main() {
-  const multi = rows.filter((r) => Array.isArray(r.sourceUrls) && r.sourceUrls.length > 1);
+  // Only rows with a biblio identity are library records; the null-biblioId
+  // rows are OpenAlex books that absorbed a CSPC URL and are handled separately.
+  const multi = rows.filter(
+    (r) => Array.isArray(r.sourceUrls) && r.sourceUrls.length > 1 && r.rawData?.biblioId != null,
+  );
   const target = args.limit ? multi.slice(0, args.limit) : multi;
```

(plus removal of one blank line near line 132). This appears to be live work on Koha/CSPC conflated-row auditing and is unrelated to §63 — do not discard as part of a revert.

## 7. Untracked files (44 total) — summary

- **15 root PNG screenshots** (test/live artifacts): `A1-web-system3-refused.png`, `b1-live-refusal.png`, `b4-live-fail-out-of-scope-changes.png`, `b4-live-terminal.png`, `C1-review-card-before-accept.png`, `p1r-*.png` (4), `p4r-*.png` (4), `r3b-*.png` (2). Likely evidence captures from prior rounds.
- **19 files under `backend/scripts/`**: `.dedupe-koha-biblio.state.json`, `grounding-faculty-review.json`, `.repair-koha-descriptions.state.json`, `topic-citation-replay-report.json` (state/report JSON); `rechunk-koha-descriptions.js`, `syllabus-ai-generation-audit-report.md` (script/report); and 13 `.tmp-*.js` diagnostic/repro scripts. Test artifacts / scratch tooling.
- **8 root `.md` docs**: `handoff.md`, `handoff_fix.md`, `handoff-zcode.md`, `handoff-citation-performance-and-quality.md`, `handoff-topic-level-citations.md`, `handoff-topic-level-citations-review.md`, `proposal-catalog-assisted-learning-plan.md`, `proposal-description-gin-index.md`. Handoffs / proposals.
- **`p4r-net.txt`** (1 artifact) and **`skills/`** (1 dir, containing `skills/system/run-workflow/SKILL.md`).

## 8. One-line summary

**These are a complete (pure) §63 revert of commits 60e161da + 5d1f4343 + 90c2ce3f — 59 files match the old pre-§63 commit content byte-for-byte — with one additional genuine uncommitted edit to `backend/scripts/audit-conflated-koha-rows.js`; 44 files are untracked artifacts/docs.**
