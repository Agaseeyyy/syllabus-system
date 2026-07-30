# Changes Summary

This document combines **(A)** recent sessions (newest first) with **(B)** cumulative milestones reflected on the feature branch (themes from `git log` and `main...HEAD` stats). Overlap between sections is intentional where both apply.

## Recent session — LLM pipeline simplification (Jul 29–30 2026)

Replaced the multi-provider dual-role architecture (Google + Groq,
orchestrator/worker, TPM/RPD buckets, fallback chain) with a single
OpenAI-compatible provider (DeepSeek by default, configurable via
`LLM_PROVIDER`). Rate limiting is now concurrency-only. See
`docs/ai-configuration.md` for the current env-var reference.

### What changed

| Area | Before | After |
| --- | --- | --- |
| Providers | Google (orchestrator) + Groq (worker) + fallback | Single provider (DeepSeek default) |
| API keys | Per-role comma-separated + numbered rotation | Single `LLM_API_KEY` |
| Generation role | Orchestrator (schema) + Worker (segment filling) | Single path |
| Book lookup | `generateWithBookLookup` via tool-calling | Server-side vector DB retrieval before generation |
| Outline strategy | `generateOutlineFirst` — 3 segments | One-shot generation |
| Retry | 10 attempts with exhaustive error list | 3 attempts with basic transient check |
| Queue | TPM bucket + RPD budget + concurrency | Concurrency only (`AI_CONCURRENCY`) |
| Model pool | Live fetch from `/models`, auto-filter, cache | Single model from `LLM_MODEL` |
| Schema validation | Self-healing correction pass | One-shot, fail on invalid JSON/Zod error |
| Book discovery cache | `bookDiscoveryCache` (TTL per course) | Removed — books fetched fresh |

### Files touched
- `backend/src/modules/ai/llm/client.js` — rewritten
- `backend/src/modules/ai/llm/model-pool.js` — deleted
- `backend/src/modules/ai/queue.js` — rewritten
- `backend/src/modules/ai/utils/retry.js` — simplified
- `backend/src/modules/ai/ai.service.js` — rewritten
- `backend/package.json` — removed `@ai-sdk/google`, `@google/genai`
- `docs/ai-configuration.md` — rewritten for new architecture

### Validation
- All modules pass `node --check`
- `ai.service.js`, `ai.controller.js`, `config/db` load without errors
- No broken imports across backend (verified via search)
- Dependencies installed and Prisma client generated on bun

### Obsolete env vars
`ORCHESTRATOR_*`, `WORKER_*`, `GOOGLE_API_KEY`,
`GOOGLE_GENERATIVE_AI_API_KEY`, `GROQ_API_KEY`, `AI_TPM_*`, `AI_RPD_*`,
`AI_CONCURRENCY_*` (role-specific), `AI_MODEL_POOL_TTL_MS`,
`AI_BOOK_CACHE_TTL_MS`, `AI_ORCHESTRATOR_FALLBACK_*`,
`LLM_PROVIDER_ORCHESTRATOR`, `LLM_PROVIDER_WORKER`,
`AI_BOOK_CACHE_TTL_MS`.

### Known follow-ups
- Reference-book retrieval runs on every generation (no per-course cache, unlike the previous `bookDiscoveryCache`). Add a simple cache if vector-DB load becomes an issue.
- `responseFormat: "json"` relies on provider support for `response_format: { type: "json_object" }`. DeepSeek supports this; other OpenAI-compatible providers may vary.

---

## Session — AI generation reliability & concurrency (Jul 2026)

Hardened the AI syllabus pipeline for multi-user university load: non-blocking
async generation, provider resilience, result caching, and a corrected
concurrency limiter. All state remains in-process (single-instance deployment).
Full env-var reference lives in `docs/ai-configuration.md` (gitignored).

### Async, non-blocking generation

- **Job store** (`backend/src/modules/ai/jobStore.js`) — `POST /api/v1/ai/generate-syllabus` now returns **`202 { jobId }`** immediately; the client polls **`GET /api/v1/ai/generate-syllabus/:jobId`** until `done`/`failed`. In-memory, TTL `AI_JOB_TTL_MS` (30 min). Frontend `generate-ai-suggestion.action.ts` submits then polls; the `{ ok, data } | { ok, error }` return shape is unchanged so `useDraftSyllabusAi` is untouched.
- Controller runs generation **fire-and-forget** (`runJob`); the rate-limit queue serializes/throttles bursts safely.

### Concurrency limiter (`queue.js`)

- **Drift bug fixed** — `_releaseConcurrency` now hands a freed slot **directly to the next FIFO waiter** instead of decrementing on handoff. Previously the `active` counter drifted negative under staggered load, silently breaking the concurrency cap. Verified: cap holds, `active` stays in `[0, max]`.
- **Key-scaled concurrency** — `AI_CONCURRENCY_ORCHESTRATOR` / `AI_CONCURRENCY_WORKER` now default to **`max(floor, configured key count)`** for the role's provider (each key = an independent per-model quota bucket). Explicit env value still wins; floors are the historical `2` / `1`. Adds `rawKeyCount` / `effectiveKeyCount` helpers mirroring the key-rotation precedence in `llm/client.js`.

### Provider resilience (`ai.service.js`, `llm/client.js`)

- **Cross-provider fallback** — the orchestrator tries its primary provider, then a configured backup (`AI_ORCHESTRATOR_FALLBACK_PROVIDER` + `AI_ORCHESTRATOR_FALLBACK_MODELS`) on quota-exhaustion / hard failure. Request/validation errors surface immediately. Worker stays single-provider. Adds `buildProviderCandidates` / `resolveCandidateModel`; `isProviderFallbackError` gates the switch.
- **Self-healing validation** — `generateOnce` runs **one correction pass**, feeding schema/Zod validation errors back to the model and re-generating once (both Gemini and OpenAI-compatible paths).

### Caching

- **Final-suggestion cache** — full results cached by all inputs (course/syllabus, mode, target section, current contents, instruction, resolved model, …). Identical repeat requests return instantly. `AI_SUGGESTION_CACHE_TTL_MS` (6 h), `AI_SUGGESTION_CACHE_MAX_ENTRIES` (200, LRU).
- Existing per-course **book-discovery cache** retained (`AI_BOOK_CACHE_TTL_MS`).

### Rate limiting (prior groundwork this line of work)

- **Per-model TPM buckets** auto-tuned from each provider's `x-ratelimit-limit-tokens` response header (Groq returns it; Google does not → role default). Precedence: `AI_TPM_CAPS_JSON` > learned header > role default; `0.85` safety margin.
- **Per-role daily budget (RPD)** scaling with key count, UTC-midnight reset, fail-fast `429` with `Retry-After` for daily-budget exhaustion (`retryable:false`, not retried); transient `429`s retried per `AI_MAX_RETRIES`.

### Validation

- All AI modules load under `bun`; **section-mode generation verified end-to-end over real HTTP** (`202` → poll → `200 done`, valid payload; unknown job → `404`).
- Cache hit (0 ms) and cross-provider fallback (google → groq on `429`) verified.
- Concurrency verified under 6 staggered POSTs: peak = cap, no negative drift, clean release.
- **Not yet run live:** segment/worker path and book-lookup tool-calling; the fallback *success* branch used a queue stub. Prisma client generated for bun at `backend/src/config/generated/prisma`.

### Known follow-ups (deferred by agreement)

- Per-user fair-use limiting (caps are currently global).
- Persist job store / limiter state (Redis or DB) for restart durability + multi-instance.
- Add more API keys to raise capacity (concurrency + RPD auto-scale with them).

### Files

- `backend/src/modules/ai/queue.js`, `ai.service.js`, `llm/client.js`, `jobStore.js`, `ai.controller.js`, `ai.routes.js`
- `frontend/src/modules/syllabus/actions/generate-ai-suggestion.action.ts`
- `docs/ai-configuration.md` (gitignored env reference)

---

## Recent session — Draft workspace & Syllabus Assistant (May 2026)

This section summarizes instructor-facing work from the latest iteration: syllabus creation flow, draft landing behavior, the right-hand **Syllabus Assistant** rail, structure sidebar navigation, and how **full-draft AI** applies only to copilot-target sections (not course metadata).

### Conversation arc (what we optimized)

1. **Landing section** — Opening a draft focuses the first **meaningful** editable section (prefer curriculum framework, then TLM / requirements / resources), not source-of-truth metadata (course code, name, units, academic period, instructor email, etc.).
2. **Full-draft AI scope** — Backend can return suggestions for every editable template key; the UI **filters** to sections where `inferCopilotContext` is supported so metadata does not get AI badges, pending cards, or bulk apply.
3. **Assistant rail layout** — Single-column panel aligned with the reference design: title + active-section **Badge**, context copy, **Selected Program Outcomes (Reference)** (scrollable **Card** list per outcome), then **Full Syllabus Draft** with inline instructions **Textarea**, primary **Generate full draft**, and secondary **Accept all pending**. No modal for full draft.
4. **shadcn alignment** — Assistant rail uses primitives (**Card**, **Empty**, **SidebarGroupLabel**, **Button**, **Textarea**, **Badge**, **Separator**, **ScrollArea**) with default typography where possible; outcome rows use **Card** (`size="sm"`) instead of custom shadows.
5. **Structure sidebar** — **Hide filled metadata** filter: **Toggle** with **Eye** / **EyeOff**, **on by default**, tooltip carries the full label and explanation; hides completed metadata (`isDraftLandingExcludedSection` + `status === "done"`) while **always showing the active section**; **Editable Fields** count reflects the filtered list.

### AI suggestion plumbing (frontend)

- **`filterSuggestionToInlineAiCopilotSections`** (`ai-suggestion-mapper.ts`) — After `pickEditableSuggestionKeys`, strips keys that are not **inline copilot** sections (`isInlineAiCopilotSection`).
- **Pending state** — Sidebar AI badges, banner counts, **Accept all**, and **Review suggestions** use the filtered pending map; accepting all merges only that slice.
- **Effects** — When the set of pending keys changes (e.g. legacy metadata keys), state is cleaned so metadata does not stick in pending.
- **`runFullDraftGenerate`** returns **`Promise<boolean>`** so the UI knows whether generation produced actionable suggestions.

### Create syllabus wizard (same iteration)

- **`DraftCreationLoadingOverlay`** — Rotating status lines while the server creates the draft workspace.
- **Course step** — Clear messaging when only one course applies; strong selected state; **Next** only when a course is selected; optional auto-select when exactly one unlocked course exists on step 2.
- **Program outcomes step** — Sticky selected count; clearer selected-row styling; submit CTA **Create Draft Workspace**.

### Template library upload wizard (`lockedFields` hydration)

- **Issue:** The upload API returns **`resource.lockedFields`** (e.g. reconciled **`curriculum_framework`** system copy), but Step 2 **Save configuration** could persist empty **`lockedFields`** because the wizard only stored **`structure`** and passed **`lockedFields={{}}`** into **`StructureConfigPanel`**.
- **Fix:** **`createTemplate`** / **`updateTemplate`** success payloads now include **`lockedFields: resource.lockedFields ?? {}`**. **`UploadTemplateDialog`** keeps **`extractedLockedFields`**, sets it from the upload **`onSuccess`** payload, passes **`lockedFields={extractedLockedFields}`** into **`StructureConfigPanel`**, clears structure + locked payload when the dialog closes, on replace-open, and after configure-structure success, and uses a **`StructureConfigPanel`** **`key`** tied to the template id so the panel remounts with the correct locks.
- **Scopes:** Same behavior for **`instructors/(main)/template-library`** and **`dean-staff/(main)/template-library`**.
- **Files:** `frontend/src/app/instructors/(main)/template-library/action.ts`, `frontend/src/app/instructors/(main)/template-library/components/UploadTemplateDialog.tsx`, `frontend/src/app/dean-staff/(main)/template-library/action.ts`, `frontend/src/app/dean-staff/(main)/template-library/components/UploadTemplateDialog.tsx`.

### Files most involved (non-exhaustive)

- `frontend/src/app/instructors/syllabi-list/[id]/_components/draft-syllabus-layout/index.tsx`
- `frontend/src/app/instructors/syllabi-list/[id]/_components/draft-syllabus-layout/ai-suggestion-mapper.ts`
- `frontend/src/app/instructors/syllabi-list/[id]/_components/ai-copilot-panel/*`
- `frontend/src/app/instructors/syllabi-list/[id]/_components/syllabus-structure-sidebar/index.tsx`
- `frontend/src/app/instructors/syllabi-list/create-syllabus/components/*` (wizard, loading overlay, course / PO steps, submit form)
- `frontend/src/utils/syllabus.utils.ts` (`isDraftLandingExcludedSection`, etc.)

---

## Cumulative project changes (earlier milestones & branch work)

High-level themes from commits on this line of development (newest first in git; grouped by area). Not every file is listed—see `git log` / `git diff main...HEAD` for full detail.

### Commits on this branch vs `main` (newest first)

| Commit | Subject |
| --- | --- |
| `98ae528` | Interactive syllabus editor and Syllabus Assistant Manager (SAM) |
| `3fa8d66` | AI syllabus endpoint and course catalog fields |
| `2ce04bf` | Bulk deletion for syllabi + UI refinements |
| `c502fad` | CRUD endpoints for courses |
| `a0895cf` | Backend LLM service layer + temporary test endpoint |
| `ea4efa0` | Template UI layouts + template types |
| `223dd38` | Remove Framer Motion from AI panel; loading states for syllabus pages |
| `3b3dc9c` | Syllabus GET route + dynamic draft routing |

### Syllabus data model, shared schema & validation

- **Draft lifecycle** — Introduced syllabus draft creation, template **`structure`** JSON, and shared validation for draft payloads (`shared/schemas/schema.ts` + built `dist/` artifacts kept in sync).
- **Courses & programs** — Restructured syllabus/course shape for **multiple programs** and richer nested course metadata; seed data adjusted accordingly.
- **Templates** — **`lockedFields`** (and related admin/template configuration) so structure and locking rules persist with each template version.

### Template administration & uploads

- **Backend** — Template **upload**, **versioning**, **delete**, and utilities for managing template files and metadata.
- **Frontend (dean/admin)** — Template configuration UI: locked-field management, structure panels, **`StructureConfigPanel`** modularization, upload/configure flows (`ConfigureStructureSheet`, `UploadTemplateDialog`, `TemplateSheetState`), shared types between dean-staff and instructor template library where applicable.
- **Upload wizard** — **`lockedFields`** from the upload response are hydrated into **`StructureConfigPanel`** so **Save configuration** keeps reconciled locked values (instructors + dean-staff); see **Recent session — Template library upload wizard**.

### Instructor experience (outside the live draft editor)

- **Courses** — Instructor **courses** area with **CRUD** (`course-form-dialog`, `courses-data-table`, types, `courses.utils.ts`) backed by new/updated **course API** endpoints.
- **Syllabus list** — **Bulk deletion**, redesigned **`SyllabiDataTable`**, list page wiring.
- **Dashboard & repository** — Quick actions / syllabi tabs updates; repository page touched for consistency.
- **Data fetching** — **Server-side** migration for template and course loading where previously client-driven; syllabus draft **dynamic `[id]` routing**, **GET** wiring, **`loading.tsx`**, and **`draft-skeleton`** for perceived performance.
- **Legacy removal** — Old **`draft-syllabus`** route stack (**`BlockCanvas`**, monolithic **`DraftSyllabusLayout`**, mock **`data.ts`**) removed in favor of the **`syllabi-list/[id]`** editor shell.

### Interactive syllabus draft editor (structural refactor)

- **Layout** — **`DraftSyllabusLayout`**, **`DraftHeader`**, section chrome, save/dirty handling, navigation between editable sections.
- **Editors** — **`SyllabusSectionEditor`** pipeline: **variables** (`variable-section-editor`), **loops** (`loop-section-editor`, **`PaginatedLoopFields`**, **`SingleLoopObjectFields`**, row/list helpers), readonly metadata behavior.
- **Utilities** — Large expansion of **`syllabus.utils.ts`** (normalize contents, editable sections, progress, loop helpers, metadata inference, PO/CO collapse—see **Curriculum PO/CO matrix** below).
- **Assistant iteration** — **`ai-copilot-panel`** introduced and iterated (types, helpers, data copy); older mock/tab variants were superseded by the integrated rail described in **Recent session**.
- **Sidebar / status** — Initial **`syllabus-structure-sidebar`**, **`status-icon`** (legacy glyph helper; may be unused as glyphs moved inline).

### AI generation & backend intelligence

- **`/api/v1/ai`-style syllabus generation** — Syllabus-scoped generate endpoint and frontend server action wiring (full vs section modes, prompts, non-mutating responses).
- **LLM layer** — Backend **LLM service** scaffolding and temporary endpoint for integration testing.
- **Course catalog** — Additional **course catalog fields** to support syllabus/AI context.

### Program chair dashboard & review workflow

- **Shell** — Dashboard layout: sidebar, compliance/repository framing, notifications/badges.
- **Review queue** — Queue page with animated layout and sidebar badge cues.
- **Workspace** — Syllabus **review workspace** UI, modular components, progress/identity displays, **faculty** management touches.

### Auth, deployment & cross-cutting frontend

- **Auth** — **better-auth** hardening: **ESM** compatibility for serverless (**Vercel**), secure cookie usage, proxy configuration adjustments; frontend dependency alignment.
- **Deploy / CI** — **`render.yaml`** and related packaging tweaks.
- **Build tooling** — Shared package **tsup** splitting disabled to fix build errors; **pnpm lockfile** repairs.
- **Networking** — Next **API rewrite** fix so `/api` destinations resolve correctly.
- **Shell UI** — **`AppSidebar`** modularization, **`header-config`**, **`AppPageShell`** fluid typography, syllabus preview/workspace sheet standardization.
- **Components** — **`multi-select`**, **`select`** adjustments, **`data-table`** polish, **`use-action-feedback`** hook improvements.
- **Motion** — Reduced or removed **Framer Motion** in AI-adjacent flows; explicit **loading** states for syllabus views.

### Packages & workspace

- Root **`package.json`** / **`pnpm-lock.yaml`** churn from dependency and script updates across frontend, backend, and shared packages.

---

The sections below (**AI Syllabus Integration Plan** through **shadcn / Component Cleanup**) describe **accumulated** backend and frontend behavior on this branch—including draft editor mechanics, wizard flow, and AI wiring—not only the items called out in **Recent session**.

## AI Syllabus Integration Plan

- Planned a simple AI-assisted syllabus workflow:
  - Select fixed Program Outcomes during syllabus creation.
  - Generate a full syllabus draft from course title, description, year level, and selected POs.
  - Regenerate only the active supported section by default.
  - Keep AI output as a preview/apply action instead of directly saving to the database.
- Chose not to add queues, AI history, streaming, or a Program Outcome database table for this pass.

## Curriculum PO/CO matrix (design + behavior)

- **Problem:** `curriculum_framework` is a template **loop** (array of row objects with `PO` / `CO`). AI and imports often emit **many rows**, which turned on **pagination** in the draft editor (`rows.length > 1`) and made the PO/CO map harder to scan than **one row with multiline cells**.
- **Approach:** Keep storage as the same loop shape, but **normalize** multi-row PO/CO data into **one row**: join each column with blank lines (`\n\n`). Wizard-selected POs remain the seed for wording via create-time prefill; the draft text field stays the instructor-editable source unless we add explicit “sync from wizard” later.
- **Wizard re-edit tradeoff:** True two-way sync between multiline draft text and checklist PO selection needs parsing or strict formatting. Simpler options are **create-only wizard**, **one-way replace PO cell from wizard** (with confirm if edited), or **no automatic sync** after create.

## Backend Changes

- Added `selectedProgramOutcomes` to the `Syllabus` model.
- Updated shared syllabus validation to allow `selectedProgramOutcomes`.
- Regenerated Prisma client and pushed the local SQLite schema.
- Updated syllabus creation/fetching to include:
  - selected Program Outcomes
  - course description
  - course metadata needed by the draft editor
- Updated syllabus creation to prefill exposed template fields with course metadata when matching fields exist.
- **Program outcomes → draft PO loop:** `template.utils.js` adds helpers (`normalizeStructureFieldKey`, `formatProgramOutcomesMultiline`, `prefillSelectedProgramOutcomesInContents`) so `createDraft` can fill an **unlocked** template column whose normalized name is **`po`** with **one row** of newline-separated `POx: …` lines from `selectedProgramOutcomes`, instead of leaving the matrix empty. Skips when PO is locked or not matched.
- Fixed course update persistence for `courseDescription` and `prerequisites`.
- Updated AI generation to support syllabus-based context:
  - `syllabusId`
  - `mode: "full" | "section"`
  - `targetSection`
  - current draft contents
  - optional instructor prompt
- Kept AI service non-mutating: it returns suggestions only; the frontend applies and saves through the existing draft save flow.
- **Syllabus maintenance** — Bulk deletion path for syllabi (service/route aligned with instructor UI).
- **Courses API** — CRUD endpoints backing instructor course catalog screens.

## Frontend Draft Editor Changes

- **Curriculum PO/CO loop collapse:** `syllabus.utils.ts` exports `collapseCurriculumPoCoLoopRows` and `isCurriculumPoCoMatrixLoop`. For loops whose name normalizes to include **`curriculum`** and whose editable fields include **`po`** and **`co`**, **multiple rows are merged into one** after normalization. Applied in **`normalizeDraftContents`** (load/fetch) and **`mergeAiSuggestion`** (`ai-suggestion-mapper.ts`) so AI-shaped `{ PO, CO }[]` payloads do not re-enable pagination.
- **`hideAddRow`:** Same heuristic sets `hideAddRow` on editable loop sections so instructors use **newlines inside PO/CO fields**, not extra loop rows. `LoopSectionEditor` blocks add/remove row actions; `SingleLoopObjectFields` and `PaginatedLoopFields` hide row chrome when applicable; card copy explains single-entry / blank-line separation.
- Replaced mock AI suggestions with real calls to `/api/v1/ai/generate-syllabus` through a server action.
- **Syllabus Assistant rail** — Inline full-draft instructions and generate/accept flows; suggestion-ready banner with review / accept-all / dismiss; see **Recent session** above for layout and filtering rules.
- **Structure sidebar** — Progress glyphs, optional AI badge for pending copilot suggestions, **Hide filled metadata** toggle (Eye / EyeOff), filtered section count; see **Recent session**.
- **Draft landing** — `getDraftLandingSectionIndex` + `isDraftLandingExcludedSection` so the initial active section is not metadata-only.
- Added an apply step so generated content updates form state first, then the instructor saves the draft.
- Added overwrite confirmation when applying AI over existing generated-target content.
- Added alias-aware AI mapping so output applies to real template fields:
  - course outcomes
  - TLM / weekly plan
  - course requirements
  - references / resources
- Added references/resources section support.
- Exposed locked course metadata fields in the editor as read-only when templates include them.

## Create Syllabus Wizard Changes

- Added Program Outcome selection during syllabus creation.
- Added real year-level selection.
- Moved syllabus template selection into the academic setup step.
- Removed the separate “Settings & AI” step and deleted `SettingsStep.tsx`.
- Simplified the flow to:
  1. Academic context + template
  2. Course selection
  3. Program Outcomes
- Made sidebar and footer stay fixed while step content scrolls.
- Added `ScrollArea` inside each long step component:
  - `AcademicStep.tsx`
  - `CourseStep.tsx`
  - `program-outcomes-step.tsx`
- Split academic step internals into `academic-step-pickers.tsx` to keep component files below the 250-line guideline.
- **Latest polish:** loading overlay on submit; course single-selection UX; program outcomes count + selected styling; submit label **Create Draft Workspace** (see **Recent session**).

## shadcn / Component Cleanup

- Replaced handmade UI patterns with shadcn components where relevant:
  - `Skeleton`
  - `Card`
  - `Empty`
  - `Field`
  - `Separator`
  - `Toggle` (structure sidebar metadata filter)
  - `Tooltip`
- Kept component files focused and under the requested max-length guideline after the latest refactors.

## Validation Run

- `rtk npx tsc --noEmit -p frontend` passed after template-library **`lockedFields`** hydration wiring.
- `rtk npx tsc --noEmit` (frontend) passed after curriculum-collapse wiring.
- `pnpm --dir shared build` passed.
- `pnpm --dir backend exec prisma generate` passed.
- `pnpm --dir backend exec prisma db push` passed.
- `pnpm --dir backend exec prisma validate` passed.
- `pnpm --dir frontend exec tsc --noEmit --pretty false` passed after each major wiring/refactor pass.
- Backend touched files passed `node --check`.
- ESLint could not run because the repo currently fails before checking files with:
  - `TypeError: expand is not a function`
  - from the ESLint/minimatch config path.

## Known Notes

- Drafts already saved with **many** `curriculum_framework` rows **collapse to one row** on next load via `normalizeDraftContents`. Tabs that never refetch may still show multiple rows until reload.
- PO prefill only targets an **unlocked** column that normalizes to **`po`**; unusual template labels may need extending `normalizeStructureFieldKey` / matching logic.
- AI generation still depends on a valid course description; courses without one should be updated before expecting good AI output.
- AI output is intentionally not saved automatically. The instructor must apply the suggestion and then save the draft.
- Program Outcomes are still app-defined constants, not database-managed records.
- **Hide filled metadata** only affects **listed** navigation rows; it does not remove fields from the template or block navigation to a hidden row via other means—the **active** section always remains visible in the list while selected.

---

## Recent session — Per-source timeouts & Koha fetch timeout (Jul 30 2026)

Added per-source `Promise.race` timeouts so a flaky source doesn't block
enrichment. Reduced Koha fetch timeout from 60s to 15s.

| Change | Why |
| ------ | --- |
| `Promise.race` per source — Koha 120s, others 600s | If a source hangs (e.g., CSPC server unreachable), enrichment still runs |
| `koha.client.js` timeout 60s → 15s | Faster failure on unresponsive Koha pages |
| Reverted Koha to use `finalQueries` (AI keywords) | AI keywords work fine — early "Unable to connect" was transient network, not query length |

### Files touched
- `backend/src/modules/book-sync/bookSync.service.js` — `+12/-9`
- `backend/src/modules/book-sync/utils/koha.client.js` — `1` line

---

## Recent session — Book sync pipeline fixes (Jul 30 2026)

Fixed three book-sync bugs found during end-to-end testing.

| Bug | Symptom | Fix |
| --- | ------- | --- |
| Koha author parsing | CSPC_LIBRARY books stored multi-line raw HTML as a single `Author` name | `parseAuthors()` in `koha.client.js` splits by newline, strips annotations |
| Enrichment single-batch | Only 50 books per enrichment per run; CSPC_LIBRARY/OAPEN never got embeddings | All 6 enrichment steps now loop until exhaustion |
| No manual trigger | Only nightly 3 AM cron; couldn't test or recover | `POST /api/v1/book-sync/trigger` + `GET /api/v1/book-sync/status` |

All touched files pass `node --check`. Embedding backfill processed ~210 books on first run.

### Files touched
- `backend/src/modules/book-sync/utils/koha.client.js`
- `backend/src/modules/book-sync/embeddings/embeddingBackfill.js`
- `backend/src/modules/book-sync/enrichment/descriptionBackfill.js`
- `backend/src/modules/book-sync/enrichment/searchEnrichment.js`
- `backend/src/modules/book-sync/enrichment/contentIngestion.js`
- `backend/src/modules/book-sync/bookSync.routes.js` (new)
- `backend/src/routes/index.js`
