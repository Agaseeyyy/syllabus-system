# Sprint 6 — AI Book Tool Calling (Tracking)

> Last updated: 2026-07-12
> Plan: `.kimchi/docs/SPRINT6_PLAN.md`
> Research: `.worktrees/migration-multi-role/.kimchi/docs/SPRINT6_RESEARCH.md`

## Legend

- `⬜` Pending
- `🔄` In Progress
- `✅` Done

## Pre-work

| # | Task | Status | Notes |
|---|------|--------|-------|
| 1 | Read `SPRINTS.md` Sprint 6 scope | ✅ | |
| 2 | Explore existing AI module and Book schema | ✅ | `backend/src/modules/ai/*`, `backend/prisma/schema.prisma` |
| 3 | Research RAG / pgvector / tool-calling patterns | ✅ | Report saved to `SPRINT6_RESEARCH.md` |
| 4 | Write Sprint 6 plan spec | ✅ | `SPRINT6_PLAN.md` |
| 5 | Create this tracking file | ✅ | `SPRINT6_TRACKING.md` |

## Implementation

### Chunk 1 — Book-lookup module skeleton

| # | Task | Status | Notes |
|---|------|--------|-------|
| 1.1 | Create `backend/src/modules/book-lookup/bookLookup.constants.js` | ✅ | |
| 1.2 | Create `backend/src/modules/book-lookup/bookLookup.route.js` | ✅ | |
| 1.3 | Create `backend/src/modules/book-lookup/bookLookup.controller.js` | ✅ | |
| 1.4 | Add `BOOK_LOOKUP_ROUTE` to `backend/src/constants/routes.js` | ✅ | |
| 1.5 | Mount router in `backend/src/routes/index.js` | ✅ | |

### Chunk 2 — Book search service

| # | Task | Status | Notes |
|---|------|--------|-------|
| 2.1 | Create `backend/src/modules/book-lookup/bookLookup.service.js` | ✅ | keyword search, query normalization, result serialization |
| 2.2 | Add `lru-cache` or simple LRU helper | ✅ | homegrown `LruCache` class, TTL 1 h, max 500 entries |
| 2.3 | Add trigram GIN indexes via migration SQL | ✅ | `20260712000000_add_book_trgm_indexes` |
| 2.4 | Unit tests for service | ✅ | 13/13 pass |

### Chunk 3 — Tool definition and AI integration

| # | Task | Status | Notes |
|---|------|--------|-------|
| 3.1 | Create `backend/src/modules/book-lookup/bookLookup.tools.js` | ✅ | `lookup_book` function declaration (OBJECT/STRING/INTEGER) + `toGeminiSchema` helper |
| 3.2 | Add optional `withBookLookup` path to `ai.service.js` | ✅ | two-turn loop with `gemma-4-31b-it` + `gemini-2.0-flash` fallback |
| 3.3 | Update `ai.controller.js` to accept/forward flag | ✅ | `withBookLookup` destructured and forwarded as boolean |
| 3.4 | Integration test for AI book lookup | ⬜ | requires live API key + seeded book; defer to CI/manual |

### Chunk 4 — Frontend suggested-books panel

| # | Task | Status | Notes |
|---|------|--------|-------|
| 4.1 | Create `frontend/src/modules/syllabus/actions/search-books.action.ts` | ✅ | |
| 4.2 | Create `frontend/src/modules/syllabus/components/ai-copilot/suggested-books-panel.tsx` | ✅ | |
| 4.3 | Wire panel into `use-draft-syllabus-ai.ts` and `draft-syllabus-layout.tsx` | ✅ | full draft now passes `withBookLookup: true` |
| 4.4 | Frontend type-check passes | ✅ | `npx tsc --noEmit -p frontend/tsconfig.json` exit=0 |

### Chunk 5 — Validation, docs, commit

| # | Task | Status | Notes |
|---|------|--------|-------|
| 5.1 | Backend starts without errors | ✅ | `bun run server.js` boots on localhost:5000 |
| 5.2 | Run backend service tests | ✅ | 13/13 pass |
| 5.3 | Run frontend type-check | ✅ | exit=0 |
| 5.4 | Update this tracking file with final status | ✅ | |
| 5.5 | Commit Sprint 6 changes | 🔄 | staged |

## Decisions Log

| Date | Decision | Rationale |
|------|----------|-----------|
| 2026-07-12 | Keyword/trigram search for Sprint 6; pgvector deferred to Sprint 7 | Small catalog, fast to implement, no new infra |
| 2026-07-12 | Use native `@google/genai` function declarations | Existing pipeline already uses `@google/genai`; avoids SDK refactor |
| 2026-07-12 | `withBookLookup` is opt-in | Keeps existing generation behavior unchanged; reduces quota risk |
| 2026-07-12 | Manual "Suggest books" panel bypasses AI | Gives instructors direct access even when AI tool path is disabled |

## Blockers

| # | Blocker | Owner | Status |
|---|---------|-------|--------|
| 1 | Confirm whether `gemma-4-31b-it` supports `functionDeclarations` | Implementer | ✅ Resolved via fallback to `gemini-2.0-flash` for first turn |
