# Preserved artifacts — 2026-11-21 reboot safety copy

All items below were **copied** from volatile `/tmp/opencode/` into this folder.
Nothing was deleted or moved; originals remain in `/tmp/opencode/`.

`Repo status` compares against the feature worktree at
`~/Documents/projects/personal/syllabus-system-book-selection/test-records/`.

| Source (/tmp/opencode/<name>) | Src size | Repo status | Action | Copied size | Why |
|---|---|---|---|---|---|
| .repowise | 708,608 B | scratch (MCP cache) | SKIPPED | - | agent/MCP cache, no durable value |
| DATA_FLOW_DIAGRAMS.backup.drawio | 232,908 B | missing from repo | PRESERVED | 232,908 B | only copy / evidence |
| activity-academic.png | 268,055 B | missing from repo | PRESERVED | 268,055 B | only copy / evidence |
| activity-revised.png | 318,514 B | missing from repo | PRESERVED | 318,514 B | only copy / evidence |
| align-fix | 519,861 B | committed | PRESERVED | 519,861 B | raw evidence beyond committed subset |
| align-fix-eslint.log | 0 B | missing from repo | SKIPPED | 0 B | 0-byte log |
| align-fix-tsc.log | 0 B | missing from repo | SKIPPED | 0 B | 0-byte log |
| autoscroll-test | 81,576 B | missing from repo | PRESERVED | 81,576 B | only copy / evidence |
| b4 | 3,718,876 B | committed | PRESERVED | 3,717,573 B | raw evidence beyond committed subset |
| bib-probe-ooxml.py | 1,254 B | missing from repo | PRESERVED | 1,254 B | only copy / evidence |
| bib-probe.cjs | 2,339 B | missing from repo | PRESERVED | 2,339 B | only copy / evidence |
| bib-probe2.cjs | 1,256 B | missing from repo | PRESERVED | 1,256 B | only copy / evidence |
| books-fix | 2,901,596 B | uncommitted (untracked) | PRESERVED | 2,900,297 B | only copy / evidence |
| books-fmt | 882,699 B | uncommitted (untracked) | PRESERVED | 879,453 B | only copy / evidence |
| center-check | 831,662 B | uncommitted (untracked) | PRESERVED | 830,509 B | only copy / evidence |
| ch4text.txt | 12,779 B | missing from repo | PRESERVED | 12,779 B | only copy / evidence |
| chapter4-4.2.3-ai-architecture.before-ch3.docx | 769,354 B | missing from repo | PRESERVED | 769,354 B | only copy / evidence |
| consolidate | 3,842,935 B | committed | PRESERVED | 3,841,636 B | raw evidence beyond committed subset |
| crop.png | 18,171 B | missing from repo | PRESERVED | 18,171 B | only copy / evidence |
| deployment-diagram.png | 77,780 B | missing from repo | PRESERVED | 77,780 B | only copy / evidence |
| docxenv | 36,295,142 B | scratch (venv/cache) | SKIPPED | - | disposable Python venv/cache (40 MB); recreate with pip |
| empty-refs | 11,405,415 B | uncommitted (untracked) | PRESERVED | 11,405,559 B | only copy / evidence |
| fmt-final | 2,599,431 B | committed | PRESERVED | 2,598,128 B | raw evidence beyond committed subset |
| grading-proof | 391,996 B | committed | PRESERVED | 390,697 B | raw evidence beyond committed subset |
| mode-sweep | 4,292,742 B | uncommitted (untracked) | PRESERVED | 4,291,257 B | only copy / evidence |
| paper.txt | 240,675 B | missing from repo | PRESERVED | 240,675 B | only copy / evidence |
| parent-diff | 10,167 B | missing from repo | PRESERVED | 10,167 B | only copy / evidence |
| parent-forensics | 14,988 B | missing from repo | PRESERVED | 14,988 B | only copy / evidence |
| pre-probe.patch | 31,959 B | missing from repo | PRESERVED | 31,959 B | only copy / evidence |
| ref-format | 185,277 B | uncommitted (untracked) | PRESERVED | 185,277 B | only copy / evidence |
| ref-format-fix | 4,254,755 B | committed | PRESERVED | 4,253,454 B | raw evidence beyond committed subset |
| relabel_dfd.py | 6,745 B | missing from repo | PRESERVED | 6,745 B | only copy / evidence |
| rewrite_ch3.py | 6,519 B | missing from repo | PRESERVED | 6,519 B | only copy / evidence |
| round63 | 2,736,393 B | committed | PRESERVED | 2,732,142 B | raw evidence beyond committed subset |
| rsc.txt | 6,906 B | missing from repo | PRESERVED | 6,906 B | only copy / evidence |
| rubric-fix | 1,212,494 B | committed | PRESERVED | 1,212,510 B | raw evidence beyond committed subset |
| s66.diff | 22,468 B | missing from repo | PRESERVED | 22,468 B | only copy / evidence |
| sweep-fix | 1,520,995 B | uncommitted (untracked) | PRESERVED | 1,519,696 B | only copy / evidence |
| title-center | 2,154,202 B | uncommitted (untracked) | PRESERVED | 2,152,903 B | only copy / evidence |
| verify5 | 2,309,178 B | uncommitted (untracked) | PRESERVED | 2,309,178 B | only copy / evidence |
| week-gap-fix | 5,908,393 B | committed | PRESERVED | 5,907,090 B | raw evidence beyond committed subset |
| week67 | 604,701 B | missing from repo | PRESERVED | 604,701 B | only copy / evidence |
| week8 | 744,671 B | uncommitted (untracked) | PRESERVED | 744,671 B | only copy / evidence |
| weekgap-instr | 2,570,489 B | committed | PRESERVED | 2,569,190 B | raw evidence beyond committed subset |
| weekgap-parallel | 4,149,273 B | committed | PRESERVED | 4,147,972 B | raw evidence beyond committed subset |
| weekgap-topk | 2,252,699 B | uncommitted (untracked) | PRESERVED | 2,251,398 B | only copy / evidence |
| weekgap-topk-test-backup.js | 25,744 B | missing from repo | PRESERVED | 25,744 B | only copy / evidence |

## Source-path detail

Files are mirrored verbatim under `tmp-opencode/<name>/` (or as top-level files).
Within each copied directory the following were **excluded**:

- `cookies.txt`, `cookie.txt`, `storage-state.json`, `auth-probe.txt` (session/auth data)
- `node_modules` symlinks (point at repo-root `node_modules`, already durable)
- `__pycache__/`, `*.pyc`, `*.tmp` (caches)
- `.repowise/` (agent cache)

## Secrets scrubbed in text copies

- QA account password literal -> `<redacted-QA_PASSWORD>` (2 scripts + raw transcripts/logs).
- Hardcoded `PGPASSWORD` in `books-fmt/inspect_template.cjs` -> env-var placeholder.
- No cookie/token values were copied anywhere under `test-records/`.

## Also excluded

- `docxenv/` (40 MB Python venv — disposable cache).
- Files matching `.gitignore` (`*.pdf`) are present on disk but will not be committed;
  regenerate from source if needed.

## Totals

- Top-level source entries: 47
- Preserved: 43 | Skipped: 4
