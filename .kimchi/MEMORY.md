# MEMORY — Syllabus Generation Optimization

## Last Updated
2026-07-29

## Current State
- DeepSeek v4 Flash (orchestrator) + Groq free models (workers)
- Multi-model orchestration via `generateOutlineFirst` (3 segments)
- Vercel AI SDK with `json_object` fallback for DeepSeek
- PostgreSQL + pgvector for reference books

## Reference Syllabi Analyzed
1. IT 317 — System Integration & Architecture (older format, Feb 2023)
2. IT 3111 — Information Assurance & Security 1 (mid-era, Feb 2023)
3. ITEC 321 — Web Systems and Technologies 3 (newest, ISO 9001:2015)

## Key Files
- `backend/src/modules/ai/ai.service.js` — Main orchestration (1026L)
- `backend/src/modules/ai/utils/prompts.js` — System + syllabus prompts
- `backend/src/modules/ai/llm/client.js` — Model resolution + provider setup
- `backend/src/modules/ai/llm/model-pool.js` — Live model pool (Groq + Google)
- `backend/src/modules/ai/queue.js` — Rate-limit + TPM budget queue
- `backend/src/modules/book-lookup/bookLookup.service.js` — Reference retrieval
- `backend/src/modules/book-lookup/infrastructure/rag.js` — PDF/HTML ingestion
- `backend/src/modules/book-lookup/embedding.repository.js` — pgvector queries

## Key Decisions
1. Keep prompt changes generalist (not course/program-specific)
2. Use the 3 analyzed syllabi as acceptance criteria, not templates
3. Add env vars for flexi-learning percentages instead of hardcoding
4. Post-generation reference verification is optional (Phase 2)

## Changes Made

### Phase 1 — Prompt Improvements (2026-07-29)
**Files**: `backend/src/modules/ai/utils/prompts.js`, `backend/src/modules/ai/ai.service.js`

#### prompts.js
1. **Week grouping rule**: Added "Never exceed 4 weeks per group. After Week 1, always group at least 2 weeks per instructional row."
2. **Course contents format**: Added bullet format (▪) with example
3. **CO count range**: Updated from "up to 10" to "up to 15 outcomes"
4. **Grading formula guidance**: Added full computation formulas (40/30/30 + (MG+TFG)/2)
5. **Reference rules**: Added "Every author name, publication year, title, and publisher in your output MUST match the provided list verbatim."
6. **Flexi-learning split**: Added `onsitePct`/`offsitePct` to syllabus prompt context

#### ai.service.js
7. **`SYLLABUS_ONSITE_PCT` env var**: Added (default 70) → computes `offsitePct = 100 - onsitePct`

### Phase 2 — Reference Verification (2026-07-29)
**File**: `backend/src/modules/ai/ai.service.js`
8. **`verifyGeneratedReferences()`**: Deep-walks suggestion for citation strings, fuzzy-matches against retrieved books. In response as `referenceCheck`.

### Courses Created for Testing (2026-07-29)
- IT 317 (System Integration and Architecture) — cms5349pu0000v5sen2abern6
- IT 3111 (Information Assurance and Security 1) — cms534giq0004v5sebctqbkui
- ITEC 321 (Web Systems and Technologies 3) — cmrnnic1f0000yfse2v51ca4w (pre-existing)

## Test Results (2026-07-29)

### ITEC 321 — Web Systems and Technologies 3
| Check | Result |
|-------|--------|
| TLM rows (8-14) | ✅ 11 rows |
| Week 1 = Orientation | ✅ "Course Orientation" with VMG, policies, icebreaker |
| Weeks grouped | ✅ Weeks 2-3, 4-5, 6-7, 10-11, 12-13, 14-15, 16-17 |
| CARE weeks | ✅ Week 9 (care_week), Week 18 (care_week) |
| Single-week after W1 | ❌ Week 8 is single (should be Weeks 6-8) |
| Contents format | ✅ Bullet (▪) format used |
| Grading split | ✅ 40/30/30 with detailed descriptions |
| Course Requirements | ✅ Midterm + Finals only with timeframes |
| Resources | ✅ 10 items with proper ACM format |

### IT 317 — System Integration and Architecture
| Check | Result |
|-------|--------|
| TLM rows (8-14) | ✅ 10 rows |
| Week 1 = Orientation | ✅ "Course Orientation" with VMG, grading, policies |
| Weeks grouped | ✅ Weeks 2-3, 4-5, 6-8, 10-11, 12-13, 14-15, 16-17 |
| CARE weeks | ✅ Week 9 (care_week), Week 18 (care_week) |
| Single-week after W1 | ✅ None |
| Grading split | ✅ 40/30/30 |
| Course Requirements | ✅ Midterm (Architecture Blueprint) + Finals (Integration Implementation) |
| Resources | ✅ 10 items (ACM format) |

### IT 3111 — Information Assurance and Security 1
| Check | Result |
|-------|--------|
| TLM rows (8-14) | ✅ 10 rows |
| Week 1 = Orientation | ✅ "Course Orientation" with icebreaker + diagnostic quiz |
| Weeks grouped | ✅ Weeks 2-3, 4-5, 6-8, 10-11, 12-13, 14-15, 16-17 |
| CARE weeks | ✅ Week 9 (care_week), Week 18 (care_week) |
| Single-week after W1 | ✅ None |
| Grading split | ✅ 40/30/30 |
| Course Requirements | ✅ Midterm (risk assessment) + Finals (security assessment) |
| Resources | ✅ 10 items (ACM format) |

### Known Issues
1. **Reference DB empty**: Vector DB has no books → `retrieveReferenceBooks` returns empty list → LLM uses its own training data for references. References look realistic (real publishers, correct ACM format) but can't be DB-verified.
2. **Single Week 8 in ITEC 321**: Prompt says "group at least 2 weeks" but ITEC 321 rendered Week 8 alone. IT 317/3111 correctly show "Weeks 6-8". May need stronger language or post-processing to enforce this.
3. **Reference check returns 0/0**: Template loop name is "resources" not "references" → `generationIncludesReferences` doesn't trigger → `retrievedBooks` is empty → verification finds nothing to compare against. Update: add `resources` to the reference detection regex.

### Pending Actions
- [ ] Fix `generationIncludesReferences` to also match "resources" loop name
- [ ] Add post-processing step to merge single-week rows with adjacent groups
- [ ] Seed the reference DB with books matching these courses for proper end-to-end verification
