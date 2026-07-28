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
2. **Course contents format**: Added bullet format (▪) with example:
   ```
   Main Topic Title
   ▪ Subtopic one
   ▪ Subtopic two
   ```
3. **CO count range**: Updated from "up to 10" to "up to 15 outcomes"
4. **Grading formula guidance**: Added full computation formulas:
   - Midterm Grade = Class Standing (0.40) + Examination (0.30) + Project (0.30)
   - Final Grade = (Midterm Grade + Tentative Final Grade) / 2
5. **Reference rules**: Added "Every author name, publication year, title, and publisher in your output MUST match the provided list verbatim."
6. **Flexi-learning split**: Added `{onsitePct}% Onsite / {offsitePct}% Offsite` to syllabus prompt context, pulled from `mock_curriculum.onsitePct`/`offsitePct`

#### ai.service.js
7. **`SYLLABUS_ONSITE_PCT` env var**: Added (default 70) → computes `offsitePct = 100 - onsitePct`, passed via `mock_curriculum`

### Phase 2 — Reference Verification (2026-07-29)
**File**: `backend/src/modules/ai/ai.service.js`
8. **`verifyGeneratedReferences(suggestion, retrievedBooks)`**: New function deep-walks the suggestion object for arrays containing citation-like strings (20+ chars, 4-digit year). Each is fuzzy-matched against `retrievedBooks` titles. Returns `{ verified, unverified, warnings }`.
9. **Integrated into return path**: After generation, calls `verifyGeneratedReferences` with the retrieved books array. Warnings logged to console and included in response as `referenceCheck` field.

## Pending Actions

### Phase 4 — Testing
- [ ] Generate syllabus for IT 317
- [ ] Generate syllabus for IT 3111
- [ ] Generate syllabus for ITEC 321
- [ ] Run comparison checklist on each

## Known Issues
- DeepSeek doesn't support `json_schema` response format; uses `json_object` fallback
- Groq free-tier TPM limit (6000) — queue handles this
- Reference DB may be empty or sparse — falls back to LLM knowledge gracefully
- `generateOutlineFirst` return path doesn't aggregate segment-level `referenceCheck` at top level (each segment check still runs)

## Reference Courses for Testing
```
IT 317: System Integration & Architecture
  Program: BSIT, Year: 3, Weeks: 18, Prereq: ITEC 222
  Description: This is an introduction to system integration and architecture...

IT 3111: Information Assurance and Security 1
  Program: BSIT, Year: 3, Weeks: 18, Prereq: IT 317/CCIT 105
  Description: This course introduces information assurance and security...

ITEC 321: Web Systems and Technologies 3
  Program: BSIT, Year: 3, Weeks: 18, Prereq: ITEC 311
  Description: This course provides a comprehensive dive into...
```
