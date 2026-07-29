# MEMORY — Syllabus Generation Optimization

## Last Updated
2026-07-29

## Current State
- DeepSeek v4 Flash (orchestrator) + Groq free models (workers)
- Multi-model orchestration via `generateOutlineFirst` (3 segments)
- Vercel AI SDK with `json_object` fallback for DeepSeek
- PostgreSQL + pgvector for reference books

## Reference Syllabi Analyzed (Full Text)
All 3 PDFs extracted and used as format ground truth:

1. **IT 317** — System Integration & Architecture (older CSPC format, Feb 2023)
   - 11 COs, no inline PO annotations
   - 9 TLM rows (no CARE weeks — Week 9 = "Midterm Examination (Onsite)")
   - Week grouping: Week 1 solo, Weeks 2-3, 4-5, 6-8, 10-11, 12-13, 14-15, 16-18
   - Assessment tasks: "Quiz", "Learning Task", "Participation", "Unit Test"
   - TLA style: "Face-to-Face discussion", "Brainstorming", "Buzz Session", "Group Dynamics"
   - Course Reqs: Midterm (Concept Paper) + Finals (Enterprise Architecture Proposal)

2. **IT 3111** — Information Assurance & Security 1 (mid-era, Feb 2023)
   - 7 COs, no inline PO annotations
   - 9 TLM rows (no CARE weeks)
   - Week grouping: Week 1 solo, Week 2 solo, Weeks 3-4, 5-7, 8-9, 10 solo, 11-12, 13-15, 16-18
   - Assessment tasks: "Quiz", "Learning Task", "Participation", "Lab Exercise"
   - Grading: 40/30/30 with MG/TFG/FG formulas

3. **ITEC 321** — Web Systems and Technologies 3 (newest ISO 9001:2015 format)
   - 7 COs, no inline PO annotations
   - 10+2 CARE TLM rows (CARE at Week 9 and 18)
   - Week grouping: Week 1 solo, Weeks 2-3, Week 4 solo, Weeks 5-6, 7-8, CARE 9, 10-11, 12 solo, 13-14, 15-16, 17 solo, CARE 18
   - Assessment: "Participation", "Learning Activity", "Quiz"
   - TLA: "Live Lecture", "Module-Based Learning", "Class Solution and Consequence", "Problem-Based Learning"
   - Course Reqs: 2 sentences each (what + demonstrates)

### Common Patterns Across All 3
| Aspect | Pattern |
|---|---|
| CO format | `CO1: [Bloom's verb + outcome]` — no inline PO annotations |
| CO verbs used | Explain, Identify, Recognize, Describe, Examine, Apply, Analyze, Demonstrate, Perform, Explore |
| CO verbs avoided | Design, Develop, Implement, Evaluate, Create (rarely used at CO level) |
| LOs per row | 3–5 |
| Assessment tasks | Brief labels: "Quiz", "Learning Task", "Participation", "Lab Exercise", "Unit Test" |
| TLA onsite | Categorical: "Live Lecture", "Group Discussion", "Lecture", "Brainstorming", "Module-Based Learning" |
| TLA offsite | "Self-Paced Learning", "Module-Based Learning", "Virtual Consultation" |
| Course Reqs | 2 sentences: [what student builds] + [what it demonstrates/assesses] |
| Grading | 40/30/30 (Class Standing 40%, Exam 30%, Project 30%) with MG/TFG/FG formulas |
| CO count | 7–12 |
| TLM rows | 8–14 |
| Week grouping | Mix: Week 1 always solo, some singles, most grouped 2-3 weeks |
| Course contents | Bullet format (▪) with topic → subtopics |

## Key Files
- `backend/src/modules/ai/ai.service.js` — Main orchestration
- `backend/src/modules/ai/utils/prompts.js` — System + syllabus prompts (191L)
- `backend/src/modules/ai/llm/client.js` — Model resolution + provider setup
- `backend/src/modules/ai/llm/model-pool.js` — Live model pool (Groq + Google)
- `backend/src/modules/ai/queue.js` — Rate-limit + TPM budget queue
- `backend/src/modules/book-lookup/bookLookup.service.js` — Reference retrieval
- `backend/src/modules/book-lookup/infrastructure/rag.js` — PDF/HTML ingestion
- `backend/src/modules/book-lookup/embedding.repository.js` — pgvector queries
- `.kimchi/docs/syllabus-generation-optimization-plan.md` — Full plan document

## Key Decisions
1. Keep prompt changes generalist (not course/program-specific)
2. Use the 3 analyzed syllabi as format acceptance criteria
3. Add env vars for flexi-learning percentages instead of hardcoding
4. Post-generation reference verification is integrated

## Changes Made

### Phase 1 — Prompt Improvements
**Files**: `prompts.js`, `ai.service.js`

1. **Week grouping rule**: Added "Never exceed 4 weeks per group. After Week 1, always group at least 2 weeks per instructional row." — later relaxed
2. **Course contents format**: Added bullet format (▪) with example
3. **CO count range**: "up to 10" → "up to 15 outcomes"
4. **Grading formulas**: Added 40/30/30 + (MG+TFG)/2
5. **Reference rules**: Added verbatim matching requirement
6. **Flexi-learning split**: Added `onsitePct`/`offsitePct` context
7. **`SYLLABUS_ONSITE_PCT` env var**: Default 70, `offsitePct = 100 - onsitePct`

### Phase 2 — Reference Verification
**File**: `ai.service.js`

8. **`verifyGeneratedReferences()`**: Deep-walks suggestion for citation strings, fuzzy-matches against retrieved books. Returns `{verified, unverified, warnings}`.
9. **Walk bug fix**: Only extracted strings from array items — resources stored as `[{"reference_text": "..."}]` have strings as direct dict values. Added string-value extraction. Verified: 11 matched.
10. **`generateOutlineFirst` return path**: Added `referenceCheck` — retrieves books and verifies on combined suggestion.

### Phase 3 — Format Alignment
**File**: `prompts.js`

11. **CO format**: Removed inline PO annotations. `"CO1: [verb + outcome]"` only.
12. **CO verbs**: Lowered Bloom's — removed Design, Develop, Implement, Evaluate, Create. Kept Explain, Identify, Recognize, Describe, Examine, Apply, Analyze, Demonstrate, Perform.
13. **Assessment tasks**: Rule for brief categorical labels only. No descriptions. Later updated to 2-4 newline-separated labels per row, reused across rows.
14. **TLA entries**: Rule for brief categorical labels. No sentences. Later updated to 3-5 newline-separated labels per row for Onsite, 0-2 for Offsite (can be empty).
15. **LO count**: Target 3-5 per row.
16. **Week grouping relaxed**: "single-week rows acceptable when focused depth needed"
17. **Course Reqs 2-sentence**: Exactly 2 sentences with example format. Exempted from conciseness rule.
18. **Conciseness scoped**: Does not apply to Course Requirement descriptions.
19. **TLM-assessment alignment**: TLM assessment column must include "Midterm Project" (+ optional "Midterm Examination") in the midterm row, and "Final Project" (+ optional "Final Examination") in the last instructional row. Course Requirements time frames must align with TLM weeks.
20. **TLA/assessment density**: Changed from 1 label per row to 3-5 TLA labels and 2-4 assessment labels per row (matching PDF pattern).
21. **Separator**: Changed from comma-separated to newline-separated (PDFs use line breaks).
22. **Course Req format (fix 1)**: Removed bad `"Project/Exam: [description]"` prefix rule. Changed to `"Project Name – [2 sentences]"` matching ITEC 321 PDF. When both exam and project exist: `"Midterm Examination + Midterm Project – [2 sentences]"` matching IT 317 PDF.
23. **Course Req format (fix 2)**: Changed "combined" format to "separate lines" — exam is on its own line below the project (`Written Examination: [1 sentence]`), matching the actual PDF layout. Added decision rule: include exam line for theory/analytical courses, skip for practical/skills-based. TLM now always includes both exam and project labels.
24. **ACM citation format**: Fixed `formatReferenceBooks()` and prompt examples — changed `(Year)` to `Year.` (no parentheses) and `&` to `and`, matching proper ACM style.
25. **Code audit - comments fix**: Removed useless "Thinking is enabled" What-comment. Renamed `isRetryableGoogleError` → `isRetryableError` (handles generic provider errors, not just Google). Added Why-comment for `PROVIDERS_WITHOUT_JSON_SCHEMA` (why these providers need fallback). Added Why-comment for busy-wait in queue TPM bucket (why setTimeout polling vs event scheduler).
26. **LLM pipeline simplification plan**: Created `.kimchi/docs/simplify-llm-pipeline.md`. After migrating from free-tier multi-provider (Groq, Google) to paid DeepSeek API, the multi-model rotation, TPM queue, provider fallback chain, and Google/Groq-specific code paths are unnecessary complexity. Plan proposes stripping to single-provider flow with concurrency-only queue.

### Infra
22. **Gitignore**: Added `*.pdf`, `it317.txt`, `it3111.txt`, `itec321.txt` to prevent PDFs from being committed.

## Courses Created for Testing
- IT 317 — `cms5349pu0000v5sen2abern6`
- IT 3111 — `cms534giq0004v5sebctqbkui`
- ITEC 321 — `cmrnnic1f0000yfse2v51ca4w`

## Test Results (After Phase 3 — ITEC 321 generated)
| Check | Result |
|---|---|
| CO count | ✅ 12 |
| CO format | ✅ Clean, no inline PO |
| CO verbs | ✅ Explain, Recognize, Describe, Apply, Analyze, Demonstrate, Perform, Examine, Identify |
| TLM rows | ✅ 10 (8-14 range) |
| Week 1 orientation | ✅ |
| Week grouping | ✅ Mix of grouped + singles |
| CARE weeks | ✅ Week 9 + Week 18 |
| LOs per row | ✅ 3-4 |
| Assessment tasks | ✅ "Participation", "Lab Exercise", "Quiz", "Unit Test", "Learning Task" |
| TLA onsite | ✅ "Live Lecture", "Interactive Quiz/Q&A", "Group Discussion", "Problem-Based Learning" |
| Course Reqs | ✅ 2 sentences |
| Resources | ✅ 12 items (off-topic — DB has no web-dev books) |

### Format Gaps Closed
| Aspect | Before | After |
|---|---|---|
| COs | `CO1: ... (PO1, PO2)` | `CO1: Clean text` |
| CO verbs | Design, Implement, Develop | Explain, Identify, Apply, Analyze |
| Assessment | "Lab exercise: Create a CLI tool" | "Lab Exercise" |
| TLA | "Lecture on Node.js; live coding" | "Live Lecture" |
| LOs/row | 1-3 | 3-4 |
| Week grouping | Strict grouping | Mix |
| Course Reqs | 1 sentence | 2 sentences |

## Known Issues
1. **Resources off-topic**: DB catalog has no Node.js/Express/MySQL books → system returns Data Structures, IoT, Cloud Computing books. Need to seed the DB.
2. **Reference DB connection**: `retrieveReferenceBooks` returned empty despite DB having data. Might be hitting SQLite instead of PostgreSQL.
3. **verifyGeneratedReferences false positive**: "2025-2026 Second Semester" matches `\d{4}` regex but isn't a reference.

## Pending Actions
- [ ] Seed reference DB with course-relevant books (Node.js, Express, MySQL, web dev)
- [ ] Investigate `retrieveReferenceBooks` DB connection — confirm it hits PostgreSQL
- [ ] Filter out date-string false positives in reference verification
- [ ] Add IT 317 and IT 3111 generations to test suite for multi-course validation
