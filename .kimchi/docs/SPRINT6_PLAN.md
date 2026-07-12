# Sprint 6 Plan — AI Book Tool Calling

**Target branch:** `main` (`/home/agaseeyyy/Documents/projects/personal/syllabus-system`)
**Scope:** Allow the AI syllabus generator to call a `lookup_book` tool that searches the local `Book` table.
**Non-scope:** pgvector / embeddings / full RAG pipeline (reserved for Sprint 7).

## Background

The existing AI path lives in `backend/src/modules/ai/*` and uses `@google/genai` (`GoogleGenAI`) with model `gemma-4-31b-it`. It currently only uses `googleSearch` grounding. The `Book` / `Author` tables already exist. The frontend trigger is in `frontend/src/modules/syllabus/hooks/use-draft-syllabus-ai.ts` and the editor shell is `DraftSyllabusLayout`.

Research findings are in `.kimchi/docs/SPRINT6_RESEARCH.md`. Key decisions:
- **Search strategy for Sprint 6:** keyword / fuzzy search via Prisma `contains` mode `insensitive` plus Postgres `pg_trgm` GIN index. No vector infrastructure yet.
- **Tool-calling SDK:** Use the native `@google/genai` `functionDeclarations` path to avoid refactoring the streaming generation pipeline. Wrap tool execution in a dedicated `book-lookup` service.
- **Model risk:** `gemma-4-31b-it` may not reliably support function calling. The plan includes a fallback to `gemini-2.0-flash` for the tool-call turn.
- **Cache:** in-process LRU keyed by normalized query, TTL 1 hour, max 500 entries.

## Goals

1. Instructors can click "Suggest books" in the syllabus editor to get book recommendations from the local catalog.
2. AI generation can optionally invoke `lookup_book` and include results in the generated syllabus references.
3. End-to-end book lookup latency stays under 200 ms (served by keyword search + cache).
4. No live calls to OpenLibrary / school library happen inside the AI request path.

## Architecture

```
backend/src/modules/book-lookup/
├── bookLookup.constants.js     # tool name, default limits, cache config, env keys
├── bookLookup.service.js       # search, cache, query normalization, result serialization
├── bookLookup.tools.js         # @google/genai function declaration object
├── bookLookup.controller.js    # HTTP layer: manual POST /api/v1/book-lookup/search
└── bookLookup.route.js         # Express router + auth middleware

backend/src/modules/ai/
├── ai.service.js               # add optional withBookLookup two-turn loop
└── ai.route.js                 # add optional ?withBookLookup query param to existing route

frontend/src/modules/syllabus/
├── actions/search-books.action.ts
├── components/draft/suggested-books-panel.tsx
└── hooks/use-draft-syllabus-ai.ts   # expose a manual suggestBooks trigger
```

## Chunk Breakdown

### Chunk 1 — Book-lookup module skeleton (simple)
**Files:**
- `backend/src/modules/book-lookup/bookLookup.constants.js`
- `backend/src/modules/book-lookup/bookLookup.route.js`
- `backend/src/modules/book-lookup/bookLookup.controller.js`
- `backend/src/constants/routes.js` (add `BOOK_LOOKUP_ROUTE`)
- `backend/src/routes/index.js` (mount router)

**Interfaces:**
```js
// constants.js
const BOOK_LOOKUP_ROUTE = "/book-lookup";
const LOOKUP_BOOK_TOOL_NAME = "lookup_book";
const DEFAULT_MAX_RESULTS = 5;
const MAX_MAX_RESULTS = 10;
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 h
const CACHE_MAX_ENTRIES = 500;

// controller
async function searchBooks(req, res, next)
```

**Acceptance Criteria:**
- `GET /api/v1/book-lookup/healthz` (optional) returns OK.
- `POST /api/v1/book-lookup/search` is wired and returns 200 for authenticated users.
- Route uses `requireRole` or existing auth middleware (all authenticated roles may call lookup).
- No mixed responsibilities: controller only parses HTTP, service handles DB/cache.

---

### Chunk 2 — Book search service (simple)
**Files:**
- `backend/src/modules/book-lookup/bookLookup.service.js`
- `backend/prisma/migrations/20260712000000_add_book_trgm_indexes/migration.sql`
- (or note in plan if using `db push` in dev)

**Interfaces:**
```js
async function searchBooks({ query, limit = DEFAULT_MAX_RESULTS })
async function getBookById(id)
function normalizeQuery(query)
function formatBookForTool(book)
```

**Behavior:**
- `normalizeQuery`: lowercase, collapse whitespace, trim, remove leading articles (`the`, `a`, `an`).
- Search: Prisma `findMany` on `Book` with `title: { contains: q, mode: "insensitive" }` OR `authors.some.name: { contains: q, mode: "insensitive" }`.
- Sort by title exactness (title ILIKE query first), then by publish year desc.
- Cap results to `limit` (server-side hard cap `MAX_MAX_RESULTS`).
- Serialize tool result to compact markdown lines: `"Title — Author (Year, Publisher) ISBN"`.
- Cache by normalized query string using `lru-cache`. Cache TTL 1 h.
- If no books match, return empty array (not an error).

**Acceptance Criteria:**
- Unit tests: cache hit, cache miss, query normalization, result cap, empty result.
- `searchBooks` returns within 30 ms on warm cache and within 100 ms on warm DB.
- Does not expose `rawData` or internal IDs to the LLM.

---

### Chunk 3 — Tool definition and AI integration (complex)
**Files:**
- `backend/src/modules/book-lookup/bookLookup.tools.js`
- `backend/src/modules/ai/ai.service.js`
- `backend/src/modules/ai/ai.controller.js`
- `backend/src/modules/ai/utils/ai.utils.js` (optional prompt additions)

**Interfaces:**
```js
// bookLookup.tools.js
const lookupBookFunctionDeclaration = {
  name: "lookup_book",
  description: "Search the local school library catalog for textbooks or references matching the user's course topic. Use this when the syllabus needs a primary textbook, supplementary reading, or reference material.",
  parameters: {
    type: "OBJECT",
    properties: {
      query: { type: "STRING", description: "Natural language query, e.g. 'operating systems textbook'" },
      maxResults: { type: "INTEGER", description: "How many books to return (1-10). Default 5." },
    },
    required: ["query"],
  },
};

// ai.service.js
async function generateSyllabusSuggestion({ ...existingArgs, withBookLookup = false })
```

**Behavior:**
1. If `withBookLookup` is false, keep existing single-turn behavior unchanged.
2. If true, call the model with `tools: [{ functionDeclarations: [lookupBookFunctionDeclaration] }]` and no `responseSchema` / `responseMimeType` on the first turn.
3. Inspect first response for `functionCalls`. If found, execute `bookLookupService.search(args)` and append a `functionResponse` content part.
4. Send a second turn with the function response appended; this time include `responseSchema` and `responseMimeType: "application/json"` so the final answer validates against the syllabus structure.
5. If the model does not call the tool, fall back to the normal single-turn with `googleSearch`.
6. Model fallback: if `gemma-4-31b-it` rejects function declarations or produces invalid calls, retry the first turn with `gemini-2.0-flash`. Log the fallback to console only (not to user).
7. Validate tool arguments with Zod before calling the service (defense in depth).

**Complexity reasons:** two-turn conversation state, function-declaration schema mapping, model fallback, integration with existing streaming responseSchema flow.

**Acceptance Criteria:**
- Existing `/api/ai/generate-syllabus` still works exactly as before when `withBookLookup` is absent.
- With `withBookLookup: true`, the response includes `usedBookLookup: boolean` and `books: [...]` surfaced metadata.
- Tool result size ≤ 10 books; service enforces hard cap.
- Integration test: seed a Book, call AI endpoint with `withBookLookup: true`, assert response contains the seeded book in either `books` or generated `references`.

---

### Chunk 4 — Frontend suggested-books panel (simple)
**Files:**
- `frontend/src/modules/syllabus/actions/search-books.action.ts`
- `frontend/src/modules/syllabus/components/draft/suggested-books-panel.tsx`
- `frontend/src/modules/syllabus/hooks/use-draft-syllabus-ai.ts`
- `frontend/src/modules/syllabus/components/draft/draft-syllabus-layout.tsx` (wire panel)

**Interfaces:**
```ts
// search-books.action.ts
export async function searchBooksAction(query: string, maxResults?: number): Promise<{
  ok: true; books: BookSearchResult[] } | { ok: false; error: string }>;

// suggested-books-panel.tsx
export function SuggestedBooksPanel({ query, onAdd }: { query: string; onAdd: (book: BookSearchResult) => void })
```

**Behavior:**
- Panel fetches `/api/v1/book-lookup/search` with the active course title as default query.
- Displays cards with title, authors, year, publisher, ISBN, and "Add to references" button.
- `onAdd` appends the book to the current section's references or the syllabus-level references field (whichever the active section expects).
- Hook exposes `suggestBooks(query)` to trigger a manual lookup and display the panel.

**Acceptance Criteria:**
- Panel renders in the sidebar or a drawer in the draft layout.
- Clicking "Add to references" mutates the form contents.
- Frontend type-check passes.

---

### Chunk 5 — Tests, validation, and docs (simple)
**Files:**
- `backend/src/modules/book-lookup/__tests__/bookLookup.service.test.js`
- `backend/src/modules/book-lookup/__tests__/bookLookup.controller.test.js`
- Update `.kimchi/docs/SPRINT6_TRACKING.md`

**Acceptance Criteria:**
- `bookLookup.service` tests pass (cache, normalization, limit, empty).
- `npx tsc --noEmit -p frontend/tsconfig.json` passes.
- `backend` starts without errors.
- SPRINT6_TRACKING.md updated with all tasks marked done.

## Data / Schema

No schema changes are required for Sprint 6.

Recommended manual dev SQL for trigram index (apply via `npx prisma db push` if not using migrations):
```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX book_title_trgm_idx ON book USING gin (title gin_trgm_ops);
CREATE INDEX author_name_trgm_idx ON author USING gin (name gin_trgm_ops);
```

Leave the `Unsupported("vector(...)")` column and HNSW index out of this sprint.

## Risk Register

| Risk | Mitigation |
|---|---|
| `gemma-4-31b-it` does not support `functionDeclarations` | Fallback to `gemini-2.0-flash` for the tool-calling turn; keep `gemma` for the final generation if it works. |
| Two-turn AI call doubles latency / quota | Make `withBookLookup` opt-in only; manual "Suggest books" panel bypasses AI entirely. |
| Small local Book table gives poor suggestions | Document that Sprint 7 seed/sync is required; fallback returns an empty result rather than a live scrape. |
| Cache grows unbounded | `lru-cache` with max 500 entries and TTL 1 h. |

## Rollback

- Remove mount line in `backend/src/routes/index.js`.
- Remove optional `withBookLookup` handling in `ai.service.js`.
- No DB migrations to revert.
