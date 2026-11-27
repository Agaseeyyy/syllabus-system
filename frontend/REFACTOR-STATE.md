# Frontend Refactor State — Server-First Migration

Single source of truth for the frontend refactor. Updated by the orchestrator after every wave/commit. Workers and reviewers read this file before touching code.

## 1. Target Architecture (fixed)

- Next.js **16.3.6** (pinned), React/React DOM **19.3.0** (pinned), App Router, Turbopack
- `cacheComponents: true` (already set in `next.config.ts`), top-level `partialPrefetching: true`
- React Compiler: **OFF** for this refactor (separate wave only if proposed)
- No framework version upgrades during this refactor
- Authorities: `.agents/skills/server-first-frontend/SKILL.md`, `.agents/skills/refactoring-principles/SKILL.md`, installed docs under `node_modules/next/dist` and `.next-docs/` (see frontend/AGENTS.md docs index). Installed package behavior > skill > assumption.

## 2. Baseline (recorded 2026-09-26, pre-Wave-1)

### Git
- Branch `main`, base commit `e6072890` (design-system registry work stream).
- Wave 0 complete: the ~218-file uncommitted changeset landed as 5 seams (see §6). Tree clean at `24d89837`.

### Toolchain / verification commands (from package.json)
- Typecheck: `pnpm --filter frontend type-check` — **PASS on dirty tree** (2026-09-26)
- Lint: `pnpm --filter frontend exec eslint <files>` (bare `eslint` script; boundaries rules apply)
- Unit: `pnpm --filter frontend test` (vitest run; tests only under `frontend/test/**`)
- Build: `pnpm --filter frontend build` (needs `shared` built first via root `pnpm build`)
- E2E: **none exists** (root playwright.config.ts is stock scaffold, no `tests/` dir, no specs)

### Test coverage baseline
- 4 vitest files / 23 cases: `use-syllabus-lock`, `assign-instructors-dialog`, `use-suggested-books`, `use-structure-config-panel` (~4% of modules)
- No MSW; mocks via `vi.mock` on data-layer/actions, fake authClient session
- Verification for untested areas = typecheck + build + manual `pnpm dev` smoke via Playwright MCP

### Fallow structural baseline (v3.25.0, production mode, dirty tree)
- Health score **58.6 / C** (penalties: unused_deps 17.5, hotspots 10, unit_size 10, coupling 2.1, dead_exports 1.7)
- Unused exports: 73 · unused types: 38 · unused files: 4 (incl. `registry/ui/*` — since deleted, see reversed D2)
- Unused deps: 1 (`pdfjs-dist` — likely dynamic-import false positive, verify before touching)
- Duplication: 0 groups at ≥3 occurrences; 6 pair-only groups (the registry badge ↔ shared badge pair is gone — registry sources deleted, see reversed D2)
- Circular deps: 0
- Top complexity: `inferCourseMetadataByVariableName` (cyc 58), `TemplateStructureWorkspace` (cog 55, 443 LOC), `compareStructures` (cyc 39), `file-upload.tsx` (1415 LOC monster)
- Fallow boundary zones: not configured (repo's real boundaries = eslint-plugin-boundaries; fallow boundary checks are blind)

### Inventory counts (Phase A, 2026-09-26, clean tree at 24d89837)
- `"use client"` files: **255** (skill doc's 208 is stale); zero client pages/layouts/loadings (4 `error.tsx` are legitimately client)
- Module-boundary lint violations: **0 errors / 6 warnings** (`npx eslint src`) — SKILL.md's "11 errors as of 2026-09-23" is stale
- Server Actions: 42 action files; canonical shape = `modules/review/actions/finalization.action.ts:37-50`
- Suspense/cache/actions/useclient/react19/streaming/boundaries reports: logged in mind space `projects/syllabus-system-frontend-refactor` (8 memories)

## 3. Discovered Architecture (Phase A, 2026-09-26 — 6 reports in mind space `projects/syllabus-system-frontend-refactor`)

### Routes & client boundaries
- All 50 `app/**/page.tsx` are Server Components; zero client pages/layouts/loadings (only 4 Next-mandated `error.tsx`). Zero forbidden segment exports.
- 255 `"use client"` files; ~231 justified. 24 suspects catalogued in phaseA-useclient: 11 easy directive deletions (incl. high-payoff `phantom-skeleton` consumed by ~15 server `loading.tsx`), medium conversions (`admin-dashboard` blocked by sync-IO `new Date()` at :54-62), and 4 role sidebars that pass icon **component refs** into client `AppSidebar` (throws as server→client prop; fix = `NavItem.icon: ReactNode`, also a dedupe case).

### Data layer & cache
- Chokepoint: `shared/lib/fetch-result.ts:23` hard `no-store` pins nearly all reads dynamic. `API_BASE_URL="/api"` rewrites to Express; client REST bypasses Next entirely.
- Only 4 `"use cache"` fetchers exist (repository ×3 tag `repository`, program plans tag `courses`) — landed in Wave 0 `0917cba2`. Wrapper pattern: `React.cache` outer → `requireUser` → cookie passed into cached inner. No `revalidateTag`/`cacheLife`/`connection` anywhere.
- Dead `updateTag` calls for tags with no cached reader: `syllabus` ×5, `templates`, `users`. `update-settings.action` has **zero** revalidation.
- Conversion order (per report): settings → templates → audit+programs → public-syllabus (React.cache dedup is a free win now) → **last**: syllabus list/detail (precondition: migrate `import-course-setup-form.tsx:67-101` undocumented client POST to an action).
- NOT candidates: queues/badges, admin monitors, dashboards.

### Server Actions (42 files)
- Canonical shape = `modules/review/actions/finalization.action.ts:37-50`.
- HIGH-1: `dashboard/actions/update-user-role.action.ts:15-28` unvalidated `role: string`, duplicates admin action with divergent invalidation → delete or hard-validate; admin owns it.
- HIGH-2: bare `requireUser()` (no role gate) on delete-syllabus, update-syllabus, add-to-repository, delete-repository, create/update-program plan, save-course, assign-instructors → verify backend enforcement or gate.
- MEDIUM: `save-course.action.ts:25-30` forwards raw payload past zod (use `parsed.data`); delete-syllabus returns void + revalidates on failure; 12 hand-rolled Cookie headers; 7 `NEXT_PUBLIC_API_URL` call sites.

### Streaming
- Dominant pattern = page-top await + route `loading.tsx` (whole segment is one dynamic hole). Gold patterns to replicate exist: program-chair review-queue (Suspense+skeleton from loading.tsx), repository-detail (keyed Suspense), dean-staff badge streaming.
- Ranked fixes: program-chair dashboard serial waterfall; create-syllabus 2-leg waterfall; public-syllabus double uncached fetch; review/print-queue `Promise.all` → Suspense-split; 5 admin routes with generic `PageLoadingShell` → matched skeletons.

### React 19.3
- `useOptimistic`/`useDeferredValue`/`use()` = zero uses. Top: 3-tuple `useActionState` destructurings missing `isPending` (4 files); `program-chair-review-workspace.tsx:58` shared submitting flag cross-disables two mutations; `public-share-popover` is the best `useOptimistic` case; `useDeferredValue` for per-keystroke table filters.
- Keep `memo`/`useMemo` (no compiler). Real `forwardRef`→ref-prop candidates: only `pdf-viewer.tsx:47` + `pdf-viewer/index.tsx:24`.

### Module boundaries
- `npx eslint src`: **0 errors / 6 warnings** — SKILL.md's "11 errors (2026-09-23)" is stale. Graph: `default disallow`; `modulePublic` = `index.ts` + `server-actions.ts`; `serverEntry` = `server-lib.ts`. Declared edges: review→syllabus, courses→syllabus, syllabus→templates, syllabus→repository, settings→admin.
- Barrels only for externally-consumed modules (syllabus, templates, repository, admin) — don't add to leaf modules. Fragile: `admin/index.ts:8` type-only export from a server-only file (guard-comment candidate). `shared/lib/query-string.ts` → `utils/` misplacement candidate.

## 4. Decisions Log

| # | Date | Decision | Reason |
|---|------|----------|--------|
| D1 | 2026-09-26 | Wave 0 = verify + commit existing dirty tree in seams before refactor baseline | 197-file in-flight design-system workstream would poison before/after metrics and block safe worker scoping. User approved. |
| D2 | 2026-09-26 | `frontend/registry/ui/*` kept, treated as intentional shadcn registry sources | **REVERSED 2026-09-28 — deleted.** Nothing imported them, there is no `registry.json` and `components.json` aliases `ui` to `@/shared/components/ui`, so no registry endpoint could serve them. The registry badge had also drifted stale: installed `shared/components/ui/badge.tsx` carries `dashed` and `capitalize` variants the registry source lacks. Original reason ("matches recent commit stream") was provenance, not a consumer. |
| D3 | 2026-09-26 | No React Compiler adoption this refactor; `<Activity>`/`<ViewTransition>`/`browser()` only where a concrete existing problem benefits | per brief; compiler = separate wave |
| D4 | 2026-09-26 | Wave order: 1 isolated safe wins → 2 streaming/boundaries → 3 cache conversions in dependency order (settings→templates→audit/programs→action-migration→syllabus) → 4 polish | cache conversions are behavior changes gated on security fixes and the import-form migration; per §3 data-cache report |
| D5 | 2026-09-26 | W1-B resolved by **hardening** `dashboard/actions/update-user-role` in place, not deleting/delegating to admin | live caller `faculty-management-view/role-select.tsx:12,33` exists and there is no declared `dashboard→admin` boundary edge; adding one to enable the deletion would mean editing ESLint boundaries to serve a cleanup, which the brief forbids. True dedup deferred to a W4 boundary pass. |
| D6 | 2026-09-26 | Accepted the W1-D cross-flow guard removal in `program-chair-review-workspace.tsx` as an intentional, disclosed behavior change | the shared `submitting` flag was an incidental side effect of one `useState`, not a designed mutex; splitting it restores per-action pending truth. Concurrent approve + request-revision is now dispatchable and the server rejects the loser via its result envelope (no data corruption). Flagged for product-owner confirmation; revert = one shared flag + 2 labels if the owner objects. |
| D7 | 2026-09-26 | Print-queue `activity` promise is started **before** the page auth guard: acceptable — `fetchSyllabusActivityList` swallows all errors (returns `[]`), so no unhandled rejection, and the backend still denies unauthenticated reads | W2-C reviewer verification |
| D8 | 2026-09-26 | W3-A: cached loaders may store `{ok:false}` error envelopes for the rest of their `cacheLife` window — **accepted**, not worked around | installed docs define no error-caching semantics, so "throw instead of return, to avoid caching" would rely on unverified behavior; the stale-error window is bounded by `cacheLife("hours")` + tag busts. Uniform policy (settings + repository + future loaders) deferred to a Wave-4 decision — tracked as W3-R1. |
| D9 | 2026-09-26 | Cache-lifetime house rule adopted from the amended repo skill (SKILL.md:156): **no explicit `cacheLife` anywhere** — rely on the implicit default (stale 5m / revalidate 15m); freshness comes from `updateTag` on every mutation that can change a tagged view; a `"use cache"` scope without a wired write path is a bug, not a tradeoff. Executed in W3-C: stripped `cacheLife("hours")` from committed W3-A/W3-B loaders (settings + templates); dropped planned `cacheLife` adds on `get-program-plans`/`get-repositories` (untouched, revert-clean); descoped the audit-facets conversion (backend writes audit rows as side effects of any action — no frontend mutation can bust a facets tag). Side effect: D8/W3-R1/W3-R4 stale-error windows shrink from hours to ~15m | Repo-skill precedence ("this file wins"); W3-C worker flagged the brief/skill contradiction; verified against the file's current text before acting |

## 5. Refactor Backlog

Status: `todo` → `assigned` → `impl` → `review` → `done`. File scopes within a wave are disjoint; never two workers in one file.

### Wave 1 — safe isolated wins (no behavior coupling)

| ID | Goal | Files | Risk | Worker | Reviewer | Status |
|----|------|-------|------|--------|----------|--------|
| W1-A | Delete unjustified `"use client"` directives (batch): `phantom-skeleton`, `pdf-pane-skeleton`, `ui/table`, `queue-action-button`, `queue-status-badge`, `activity-feed`, `step-label`, `section-ai-diff-parts`, `import-processing-progress`, `workspace-panel-sheet`, `template-sheet-state` | 11 component files listed in phaseA-useclient (S1,S2,S4–S10,S12) | low (pure deletions; verify zero client constructs per file) | worker-uc | verifier-uc | done |
| W1-B | Actions security: delete/redirect `dashboard/actions/update-user-role` to admin owner **or** hard-validate role against `ROLES`; `save-course.action.ts` use `parsed.data` | `modules/dashboard/actions/update-user-role.action.ts` + its callers, `modules/courses/**/save-course.action.ts` | medium (authz change; check callers) | worker-sec | reviewer-sec | done |
| W1-C | Public syllabus double-fetch dedup: wrap read in `React.cache` shared by `page.tsx` + `generateMetadata` | `src/app/public/syllabus/[token]/*` + its data fetcher | low | worker-pub | reviewer-pub | done |
| W1-D | React-19 wiring, no semantic change: 3-tuple `useActionState` (`assign-instructors-dialog:121`, `syllabi-data-table:137`, `template-data-table:77`, `use-upload-template-dialog:114`); split shared `submitting` flag in `program-chair-review-workspace.tsx:58` into 2× `useTransition` | 5 listed component files | low-med | worker-r19 | reviewer-r19 | done |

Wave 1 residue → backlog:

| ID | Goal | Origin |
|----|------|--------|
| W1-R1 | **Closed 2026-09-26 (`f301abe6`)** — `encodeURIComponent` applied at all 14 verified write-path sites (original list: `z.string().min(1)`/uuid; encoding chosen as the behavior-preserving minimum — well-formed ids unchanged; malformed ids can no longer mutate the request path (they arrive as one literal segment and fail the backend's own lookup)). Worst site (`review/actions/finalization.action.ts` variable `path` segment) also encoded. Data-layer reads deliberately out of scope. Disk-verified: grep for unencoded `API_BASE_URL}...${var}` in actions/lib now returns only `URLSearchParams`/encoded-const forms | W1-B advisory 1; widened twice by 2026-09-26 re-verification (prior count of 4 sites was an undercount) |
| W1-R2 | Align post-write invalidation parity between the admin and dashboard role-update paths (admin invalidates in `finally`, dashboard only on success) | W1-B advisory 2 |
| W1-R3 | Pre-existing empty-id `bind` call in `template-data-table.tsx:73-76` — **Closed 2026-09-26 (`3f072123`)**: `bind` replaced by a `useCallback` that reads `selectedTemplate?.id` at dispatch time, returns the action's own `{ success: false, errors: "Template ID is required." }` envelope when absent (verified byte-matching `delete-template.action.ts:15-16`), else delegates `deleteTemplate(id, prevState)`. Survives the selection-clears-mid-dialog race | W1-D advisory 2 |
| W1-R4 | `activity-timeline.tsx:39-41` uses `toLocaleString` without an explicit locale — pin one if the file is ever server-rendered (hydration drift) | W1-A review note |

### Wave 2 — streaming + boundaries (after W1 verified)

| ID | Goal | Files | Risk | Status |
|----|------|-------|------|--------|
| W2-A | Sidebar fix: `NavItem.icon` → ReactNode; convert 4 role sidebars to Server Components; evaluate dedupe into one parametrized nav-source | 4 `shared/components/layouts/sidebar-*.tsx` + `AppSidebar` | medium (used by 4 layouts) | done |
| W2-B | `admin-dashboard.tsx` → Server Component; handle sync-IO `formatJobTime` (precompute strings server-side or Suspense) | `modules/admin/components/admin-dashboard.tsx` + page | medium (first build-affecting conversion) | done |
| W2-C | Waterfalls: program-chair dashboard + create-syllabus 2-leg; review/print-queue `Promise.all` → Suspense-split with existing skeletons | streaming report items 1,2,4 | medium | done |
| W2-D | Matched skeletons for 5 generic `PageLoadingShell` routes; `syllabus-detail` `fallback={null}` → real skeleton | streaming report items 5,6 | low | done |

Wave 2 residue → backlog:

| ID | Goal | Origin |
|----|------|--------|
| W2-R1 | `PageLoadingShell` now has zero route consumers (all 5 loading.tsx replaced) — delete or justify keeping it | **closed in finale** — deleted `9c8de712` after final fallow re-scan confirmed zero importers |
| W2-R2 | Relative-vs-absolute time consistency: `audit-logs-columns.tsx:26` server-renders `relativeTime()` in a table cell → proven pre-existing hydration error (Playwright 2026-09-26, "41 vs 42 minutes ago"); same pattern in `book-sync-columns.tsx:80`, `book-sync-status-card.tsx:56,82` ("Started " prefix drift) — **Closed 2026-09-26 (`3f072123`)**: new `shared/components/relative-time.tsx` client component renders a mount-gated swap — deterministic UTC fixed-format date until mount (byte-identical server/client first render), then `relativeTime()` via the existing util; reuses the repo's `useSyncExternalStore` mount pattern. All 4 sites converted; Playwright re-verify: `/admin/audit-logs` and `/admin/book-sync` 0 console errors, relative text confirmed live in DOM | W2-D Playwright sweep, W2-A/B reviewer nits |
| W2-R3 | `formatTimestamp` RangeError guard for malformed ISO input (`admin-dashboard.tsx:26-28`) | W2-B review nit |
| W2-R4 | `review-queue/[id]/page.tsx` lacks an explicit `await requireUser(...)` before starting promises — guard is implicit via `getReviewQueueNext`'s internal check (single point of failure) | W2-C reviewer minor |
| W2-R5 | Compliance `Suspense` fallback renders `ProgramComplianceCard` with its internal `DEFAULT_STATS` mock numbers (visually plausible fake data) | W2-C reviewer nit |
| W2-R6 | Users/audit-logs/book-sync loading files duplicate the page-shell wrapper markup (`min-h-page bg-muted/40`) | W2-D review nit |

### Wave 3 — cache conversions (strict order; each needs invalidation story + Playwright proof)

| ID | Goal | Precondition | Status |
|----|------|--------------|--------|
| W3-A | `getSettings` + tag `settings`; fix `update-settings.action` revalidation incl. term-archive side effects | — | done |
| W3-B | Templates: `getTemplates`/`getTemplate` + wire dead `updateTag("templates")` sites | — | done |
| W3-C | Dedupe `get-programs` into the courses module: single cookie-keyed `"use cache"` loader under `cacheTag("courses")`, **no `cacheLife`** per D9. Backend evidence: `/v1/program-plans/programs` is GET-only; `Program` rows written solely by `prisma/seed.js`; invalidation story = deploy-scoped cache namespace + implicit 15m revalidate + existing `updateTag("courses")` helpers (`revalidate-courses.ts`/`revalidate-program-plans.ts`, wired into 4 mutation actions). Deleted `admin/data/get-programs.ts`; `AdminProgram` relocated into `users-table.tsx` (structural `{id,name}` parity with `ProgramOption`, no boundary edge; type-only import in columns); `users/page.tsx` (app layer) adapts to `programsResult.data`. Audit-facets conversion **descoped** per D9 (no frontend write path can bust a facets tag — stays `React.cache` + no-store). ADMIN-gate widening verified harmless: page still aborts via `getUsers`' `requireUser([ROLES.ADMIN])`, backend endpoint itself allows STAFF/PC/INSTRUCTOR, ADMIN passes any role guard | `eae69657` + `641c3390` | done |
| W3-D | Migrate `import-course-setup-form` client POST (`/api/v1/syllabus/import/commit`, :67-82) → new `modules/syllabus/actions/commit-import.action.ts` mirroring `import-syllabus.action.ts` conventions (`requireUser`, cookie-forwarded backend fetch, parsed `error`/`message` surface, `{success,data}` envelope returning the new id so `onCreated` keeps working); pre-staged `contents` record stays a prop, action accepts primitives not whole records. Review-round additions: action re-validates + trims `templateId`/`courseCode`/`title`/`programId` before the backend call (returns the client guard's copy on failure); roles `[INSTRUCTOR,PC,STAFF]` + `requireUser` ADMIN bypass (require-user.ts:57) == backend gate (syllabus.routes.js:45 + requireRole.js:9 ADMIN bypass); **no revalidation, evidence-locked** — no cached view is affected by course creation (`cacheTag("courses")` covers only program plans/programs flat lists; all course rosters are no-store); component `catch` restored so a client-side action rejection still hits `setError`+`toast.error` (pre-refactor parity). Gates: tsc 0 · eslint 0 · `next build` PASS all routes · adversarial reviewer PASS (0 required fixes) · Playwright: `/instructors/syllabi-list` renders, 0 console errors; **commit happy-path e2e intentionally skipped** (would create a real course in the seed DB). *Superseded in part by W3-E: syllabus list/detail are now tagged cached views, so commit-import and course/template writes bust `"syllabus"` too; the "no revalidation, evidence-locked" stance no longer holds.* | — | done (`ddac532a`) |
| W3-E | Syllabus list/detail: `"use cache"` + `cacheTag("syllabus")` reviving 5 dead `updateTag` sites. Converted `get-syllabus-list.ts` (cookie-keyed cached `fetchSyllabusList`; `requireUser` stays outside the scope) and `get-syllabus.ts` (cached scope returns a serializable `{ok,status}` record and **never throws** — the runtime caches errored/partial entries, so 403/404 throws and the fallback-draft decision live in the uncached wrapper; backend-403 authz model preserved, no `requireUser`). No `cacheLife` per D9. Write paths wired: create/import/commit/delete/add-to-repo/update + `updateSyllabusField` (review MAJOR: primary auto-save channel was missing `updateTag("syllabus")`); cross-tag busts (review MAJOR): `revalidate-courses`/`revalidate-program-plans` + configure-structure/delete-template now also bust `"syllabus"`, commit-import also busts `"courses"`. Gates: tsc 0 · eslint 0 (12 files) · adversarial reviewer 2 major/1 minor/2 nit — majors+minor fixed, nit-4 (`cache()` wrapper on `getSyllabus`) skipped as optimization beyond no-logic-change conversion, nit-5 (delete's unconditional `updateTag` on swallowed failure) accepted as harmless over-invalidation matching pre-existing `revalidatePath` · `next build` PASS ×2 · Playwright: list "Showing 1-2 of 2 syllabi", client-nav into IT 101 detail, fresh re-load, 0 console errors; mutation happy-path e2e skipped (would touch real seed data) | W3-D, W1-B | done (`8a7f5566`) |

Wave 3 residue → backlog:

| ID | Goal | Origin |
|----|------|--------|
| W3-R1 | `{ok:false}` error envelopes returned from `fetchSettings` are cached until the next background revalidate (~15m implicit default after D9; the earlier `hours` window is gone) — accepted as bounded-SWR limitation; Wave-4 uniform decision shared with repository loaders that also return errors in-cache | W3-A adversarial review finding 1 (reworded 2026-09-26 per D9) |
| W3-R2 | Per-session-cookie cache-key entries: each distinct cookie string is a separate `fetchSettings` cache entry → entry accumulation per session; revisit if cache-store growth shows up (candidate: extract only the session token, or drop cookie from the key if backend read is session-independent) | W3-A review observation |
| W3-R3 | Same per-cookie cache-key accumulation now exists for `fetchTemplates`/`fetchTemplateById` (tag `templates`) — fold into the W3-R2 decision so all cookie-keyed loaders get one answer | W3-B reviewer MINOR 3 |
| W3-R4 | Cached `{ok:false}` applies to `fetchTemplates`/`fetchTemplateById` too: if the backend is down and no template write ever occurs, nothing busts `templates` until the implicit ~15m revalidate (D9 shrank this window from `hours`) — the "bounded by tag busts" claim only holds while writes happen | W3-B reviewer MINOR 1 (extends W3-R1/D8; reworded per D9) |
| W3-R5 | `configure-structure.action` structure-PATCH branch busts the `templates` tag but never `revalidatePath`s the template routes (the compile branch does both) — pre-existing asymmetry; Wave-4 pass to make the two branches consistent — **Closed 2026-09-26 (`3f072123`)**: `for (const path of REVALIDATE_PATHS) revalidatePath(path);` added after the tag busts in the PATCH branch; stale comment rewritten; branches now symmetric | W3-B reviewer MINOR 2 |

archiveOldTerm→repository invalidation (originally owed by W3-A): **handled** in `75088868` — the settings action busts the `repository` tag on the archive path only.

### Wave 4 — polish + enforce

| ID | Goal |
|----|------|
| W4-A | `useDeferredValue` on 5 per-keystroke filters; `useOptimistic` in `public-share-popover`; remaining manual-flag → `useTransition` |
| W4-B | Boundary guard: comment on `admin/index.ts:8`; move `shared/lib/query-string.ts` → `utils/`; `forwardRef`→ref on the 2 pdf-viewer files |
| W4-C | Verify HIGH-2 bare-`requireUser` actions against backend enforcement; add gates where backend is permissive |
| W4-D | `authHeaders` adoption sweep (12 hand-rolled Cookie headers); `API_BASE_URL` for the 7 `NEXT_PUBLIC_API_URL` sites |

Wave 4 findings → backlog (W4-C authz audit, citations disk-verified 2026-09-26):

| ID | Goal | Origin |
|----|------|--------|
| W4-R1 | **Backend — unscoped hard delete**: `syllabus.service.js` `deleteSyllabus` does `deleteMany({id in ids})` with no ownership/status check; reachable via `delete-syllabus.action.ts:10` and `delete-repository.action.ts:13` (through `repository.service.js:344-346`). Any authenticated user can delete any syllabi by id | W4-C gap 1 |
| W4-R2 | **Backend — field-PATCH bypasses service**: `syllabus.controller.js:126-166` `updateDraft` field branch does direct `prisma.syllabus.update` guarded only by the concurrency lock — no ownership/status check (`update-syllabus.action.ts:52`) | W4-C gap 2 |
| W4-R3 | **Backend — unscoped archive/approve/share**: `repository.service.js:300-316 addToArchive` archives arbitrary ids; `approval.service.js:5-21 submitForReview` flips any syllabus to PENDING (frontend gate `[INSTRUCTOR]` exists); `public-syllabus.service.js:65-93 togglePublicShare` checks APPROVED only; `approval.service.js:65-74 resolveRevisions` has no relation check (frontend gate `[INSTRUCTOR,PC]` exists) | W4-C gaps 3,4,5,7 |
| W4-R4 | **Backend — AI route enforcement**: `ai.routes.js:5` has no `requireRole`, no `syllabusId` ownership check, and job records are unbound to caller (`generate-ai-suggestion.action.ts:35`) | W4-C gap 6 |
| W4-R5 | Backend auth baseline for the above: global `isAuthenticated` at `backend/app.js:65` (whitelist only `book-lookup/healthz` + `syllabus/public`); `requireRole.js:10` ADMIN bypass ⇒ `requireRole(all roles)` ≡ any authenticated user. Frontend `requireUser()` is session-existence-only with a mirrored ADMIN bypass — it is UX gating, never a security boundary | W4-C audit context |
| W4-R6 | **Closed 2026-09-26 (`f301abe6`)** — all 7 JSON sites in the 6 files replaced with `await authHeaders()`; unused `next/headers` imports removed. Note: three previously Cookie-only GETs now also send `Content-Type: application/json` (bundled by `authHeaders()`) — backend ignores it on GET, tsc+eslint clean. Multipart exceptions (`import-syllabus`, `submit-template-file.ts:56`) and the PDF proxy (`app/pdf/_proxy.ts:27`) verified untouched on disk | 2026-09-26 multi-agent re-verification; recount by disk sweep same day (original 5-file list missed get-review-queue) |
| W4-R7 | Client-mutation audit (2026-09-26): the 6 remaining raw client fetches are all by-design non-action channels — PDF blob POSTs to own route handlers (`use-pdf-preview.ts:65`, `use-draft-syllabus-draft-actions.ts:68`), `beforeunload` keepalive PATCH (`use-auto-save.ts:68`; blur-flush normally uses the tag-busting actions), keepalive lock release/claim (`use-syllabus-lock.ts:62,73`; transient, uncached), fire-and-forget notification reads (`use-notification-feed.ts:145,155`; no Next cache). Residual gap: a session whose **only** write is the keepalive PATCH never busts `updateTag("syllabus")` → cached list stale up to the implicit ~15m revalidate. Accepted (bounded, rare); mitigation if ever needed: action call on next mount or `refresh()` | client-mutation re-verification |

Disposition: gaps 1–7 are **backend** authorization fixes, outside the frontend-refactor brief's blast radius → surfaced to the user as W4-R1..R4, not silently rewritten in this wave. The one frontend-side mismatch (gap 8: `courses/lib/submit-program plan.ts` bare `requireUser` where the backend is `requireRole(STAFF,PC)`) is folded into W4-D.

Wave 4 — results (closed 2026-09-26):

| ID | Result |
|----|--------|
| W4-A | done — `useDeferredValue` in template-data-table / syllabi-data-table / workspace-sidebar / course-step (`key={query}` remount keeps checkbox state fresh) / faculty-management-view; `useOptimistic` + `useTransition` in public-share-popover; manual `isSaving` flag → `useTransition` in revise-from-repository-dialog; dead `isSaving` state deleted from import-course-setup-form (8 prop sites) / course-form-drawer / program plan-create-dialog. Post-review fix: popover optimistic base derived from props (single object read at every use site; prop-change effects could not reach `share.*` render sites) + whole transition body in one try/catch — mirrors + reset effects removed |
| W4-B | done — `admin/index.ts` boundary comment (data layer stays out of the barrel); `shared/lib/query-string.ts` → `shared/utils/query-string.ts` (matches existing `get-activity-exports.ts` placement; 2 import sites); `forwardRef` → plain `ref` prop in `pdf-viewer.tsx` + lazy wrapper `index.tsx` (chain typechecked; all 4 consumers pass `ref` positionally to the wrapper) — PDF viewer not live-mounted in Playwright (seed template is DOCX → "No preview available" path) |
| W4-C | done — disk-verified authz audit; findings recorded as W4-R1..R5 + §7 R4; gap 8 frontend fix folded into W4-D |
| W4-D | done — `headers: await authHeaders()` in 15 action files (20 hand-rolled sites; reviewer verified Content-Type addition is accepted by backend endpoints); `authHeaders()` skipped at import-syllabus + submit-template-file multipart uploads (cookie-only headers preserved); `${NEXT_PUBLIC_API_URL}/api/v1/...` → `${API_BASE_URL}/v1/...` in delete-template, configure-structure ×2, create-syllabus, commit-import, import-syllabus (exact-URL equality reviewer-verified), plus submit-template-file refactored to `API_BASE_URL + path` with callers passing `/v1/templates[/:id]`; `submit-program plan.ts` gate → `requireUser([ROLES.STAFF, ROLES.PC])` mirroring backend `requireRole` |

## 6. Wave Log

| Wave | Scope | Workers | Result | Commits | Verification |
|------|-------|---------|--------|---------|--------------|
| 0 | commit design-system tail + actions + test harness | orchestrator | done | `442e8210` state file · `8eb3e4b3` syllabus actions · `0917cba2` repository/program-plans caching · `743a7d32` design-system tail · `24d89837` vitest harness | typecheck PASS · eslint src 0 err/6 warn · vitest 23/23 PASS · tree clean |
| 1 | safe isolated wins: 11 `"use client"` deletions · action payload validation + authHeaders/revalidate hardening · public-syllabus `cache()` dedup · React-19 pending wiring | worker-uc · worker-sec · worker-pub · worker-r19 | done | `29d33a13` W1-A · `5155b5fe` W1-B · `cec0ce4b` W1-C · `41761255` W1-D | typecheck PASS · eslint touched files clean · vitest 23/23 PASS · 2 adversarial reviewers PASS (0 blocking) · **end gate DONE 2026-09-26: `next build` PASS (53/53 routes, no blocking-prerender/sync-IO errors)** · Playwright: W1-A create-syllabus step labels render server-side · W1-B faculty role dropdown omits Admin + live Program-Chair↔Instructor round-trip clean (0 console errors) · W1-C bogus token → "Syllabus Not Found", real token → full render with `cache()`-deduped metadata title · W1-D archive-dialog e2e + template delete dialog cancel · `/program-chair/review-queue` renders (queue empty — no pending syllabus, so `review-queue/[id]` workspace untested live) · QA side effect on record: instructor CS 101 syllabus archived into repository |
| 2 | streaming + boundaries: role sidebars → Server Components with ReactNode icons · admin dashboard Server Component + deterministic timestamps · PC dashboard/create-syllabus/print-queue waterfall splits behind matched Suspense · 5 route-matched loading skeletons + review-workspace fallback | worker-w2a..d · reviewer-w2cd | done | `875e12c3` W2-A · `1e854a3b` W2-B · `a50d3e1a` W2-C · `ef5adc82` W2-D | typecheck PASS · eslint touched files clean · adversarial reviewer: **0 blocking** (1 minor → W2-R4, 2 nits → W2-R5/R6; verified ReactPromise `instanceof Promise` soundness post-client-nav, all `activity` consumers, create-syllabus arg independence, W2-D skeleton determinism) · **`next build` PASS** — restructured routes compile as `◐ (Partial Prerender)` · Playwright: qa-admin ×4 routes + qa-pc dashboard/create-syllabus/review-queue list — 0 console errors except **pre-existing** audit-logs hydration mismatch (W2-R2, proven via untouched `audit-logs-columns.tsx`) · `review-queue/[id]` workspace **untested-live** (queue empty — no pending syllabus; carried from W1) |
| 3 | cache conversions — W3-A: `getSettings` → uncached `React.cache` wrapper (requireUser + cookie cache-key) over private `"use cache"` loader with `cacheTag("settings")` + `cacheLife("hours")`; `update-settings.action` gains `updateTag("settings")` + `revalidateTag("settings","max")`, plus `repository`-tag bust gated on `archiveOldTerm`. W3-B: same cookie-key pattern for `getTemplates`/`getTemplateById` under `cacheTag("templates")` + `cacheLife("hours")`; `updateTag`+`revalidateTag("templates","max")` wired into submit-template-file (previously dead `updateTag("templates")`), delete-template, and both success branches of configure-structure. W3-C/W3-D/W3-E: see §5 rows for full evidence (programs dedupe; commit-import action; syllabus list/detail `"use cache"` + cross-tag write-path wiring) | worker-w3a..w3e · reviewer-w3a/w3b/w3e | done (W3-A..W3-E) | `75088868` W3-A · `18d25039` W3-B · `eae69657`+`641c3390` W3-C · `ddac532a` W3-D · `8a7f5566`+`1268b8c3` W3-E | typecheck PASS · eslint touched files clean (pre- and post-fix) · adversarial reviewer W3-A: **minor, non-blocking** (finding 1 cached-error envelope → W3-R1 accepted; finding 2 repository staleness → fixed in-place, diff verified) · adversarial reviewer W3-B: **0 blocking** (6-point clean-verified: cache-stack purity vs `next-request-in-use-cache`, envelope parity with `fetch-result.ts`, invalidation completeness incl. backend spot-check of `template-analysis.service.js` — no prisma.template writes outside busted paths; minors → W3-R3/R4/R5) · `next build` PASS (W3-B exit 0; template-library routes `◐` PPR) — W3-A build was **on the pre-fix tree** (post-fix delta plain TS, covered by tsc/eslint + Playwright) · Playwright W3-A qa-admin round-trip ×2: 17→18 Save → immediate fresh render no archive dialog → /admin/repository clean after repository bust → restore 17 asserted; Playwright W3-B: fresh load of /admin/template-library renders from cached path, client-nav dashboard→templates→back, hard reload cache-hit — 0 console errors throughout (only benign Lit dev-mode warning); **W3-B live mutation-bust NOT executed** (row menu offers no rename; only Replace File/Configure/Delete, all seed-mutating or needing an unknown-validity docx) — bust paths code-reviewed + mechanism proven live in W3-A same-instance |
| 4 | polish + enforce — W4-A React-19 filter/optimistic/transition wiring (see §5 results); W4-B boundary guard + query-string→utils move + pdf-viewer ref-as-prop; W4-C backend-authz audit (→ W4-R1..R5, §7 R4); W4-D `authHeaders` sweep (15 files) + `API_BASE_URL` normalization + submit-program plan role gate | worker-w4a · worker-w4b · worker-w4c · worker-w4d · reviewer-w4 | done (W4-A..W4-D) | `297b198f` W4 (code) · docs pair is this commit | typecheck PASS ×2 (pre- and post-review-fix, exit 0) · eslint 37 wave files: no new findings (3 pre-existing: `import-course-setup-form` `set-state-in-effect` error at HEAD context lines + 2 RHF `watch()` "Compilation Skipped" warnings) · `next build` PASS exit 0 (PPR `◐` routes intact) — on pre-fix tree; post-fix delta plain TSX covered by tsc/eslint per W3-A precedent · adversarial reviewer: **0 blocking, 2 major** (popover optimistic base frozen to stale derived state + transition body escaping its try/catch — both fixed in-place, gates re-run), W4-D **clean** (exact-URL equality, Content-Type safety, forbidden-API scan, residue scan all pass); minors/nits: `key={query}` remount accepted tradeoff, dead popover effect branches removed by the base fix, `revise-from-repository-dialog` `saving` prop lacks `useEventCallback` (pre-existing → future W5-R3) · Playwright: template-library fresh load 0 console errors · deferred filter live-verified 2→1→0(empty state)→2 rows · template detail dialog open/close 0 errors (**PDF viewer not mounted** — seed template is DOCX; ref chain typecheck-verified only) · client-nav dashboard↔templates + hard reload 0 errors · **share popover untested-live** (instructor-only surface in qa-admin session; not mutated per W3 precedent) |

## 7. Risks / Failed Attempts

- R1: Near-zero automated behavioral coverage (4 test files) for a 676-file frontend → every wave needs targeted test additions or Playwright-MCP manual verification of golden paths.
- R2: (cleared 2026-09-26) First full `next build` on the refactored tree PASSED — 53/53 routes, no blocking-prerender or sync-IO errors.
- R3: fallow miscounts Next entry points (playwright-tagged) → treat its dead-export findings as leads, not truth.
- R4 (2026-09-26, from W4-C): the backend's global `isAuthenticated` + ADMIN-bypass `requireRole` leaves several syllabus mutation routes (delete, field-patch, archive, submit, share-toggle, AI generate) with **no per-record ownership enforcement** — any authenticated user can act on any id. Frontend role gates are UX only. Tracked as W4-R1..R4; needs a user decision on a backend authz wave.
- R5 (F-OPS-3, fixed 2026-09-26): hydration mismatch on all dean-staff routes — root cause: a **server-built JSX element passed as AppSidebar's `footer` prop** while the sidebar streams inside the app-level Suspense boundary (page `loading.tsx`); the streamed HTML contained the footer but client hydration rendered an empty `<li>`. Proven by eliding the prop (0 errors) vs `/admin/dashboard` (same streaming, no footer, 0 errors). Fix: footer markup extracted to `"use client"` `shared/components/layouts/dean-staff-sidebar-footer.tsx`, passed as `footer={<DeanStaffSidebarFooter />}`. Playwright: `/dean-staff/dashboard`, `/settings`, `/print-queue` fresh loads — 0 hydration errors, Settings footer link present in DOM; `tsc --noEmit` and scoped eslint clean.

## 8. Final Completion Checklist

_Final audit gate — nothing checked until a fresh scan proves it. See orchestrator brief §19. All items audited fresh on the final tree at `9c8de712` (2026-09-26); evidence per line._

- [x] All remaining `"use client"` boundaries justified, recorded in §3 — 255 → **237** `"use client"` files (W1-A ×11 deletions, W2-A sidebars ×4, W2-B admin-dashboard, W4 conversions); §3's 24-suspect catalogue fully dispositioned across waves 1–4
- [x] Server-first route/page composition (no client page shells) — `rg '"use client"' src/app` matches only the 4 Next-mandated `error.tsx`; all 50 `page.tsx` remain Server Components
- [x] Cache architecture: every `"use cache"` read has an invalidation story — 9 cached scopes across 5 tags (`settings`, `templates`, `courses`, `repository`, `syllabus`); disk-verified `updateTag` write paths for each tag on every mutation that can change it (W3-A..W3-E evidence in §5/§6); no explicit `cacheLife` anywhere per D9
- [x] Server Actions: authn + authz + validation + result envelope + revalidate-before-redirect — W1-B/W4-C audits complete; remaining gaps are **backend** enforcement (W4-R1..R5), not action-shape defects
- [x] No forbidden APIs — zero matches for `unstable_instant` / `prefetch:"static"` / `cacheRefresh` / `dynamicIO` / `experimental.useCache` / `experimental_ppr`; zero segment exports of `instant`/`dynamic`/`revalidate`/`fetchCache`/`dynamicParams` in `src/app`; zero 1-arg `revalidateTag`
- [x] Suspense/streaming per skill rules — W2-C/D boundaries placed at dynamic leaves with matched skeletons; final build shows routes compiling `◐ (Partial Prerender)` with no blocking-route/sync-IO errors
- [x] Module boundaries: eslint boundaries clean, barrels uncontaminated — final `npx eslint src`: **0 boundary errors**; barrels presentation-only (W4-B guard comment on `admin/index.ts`)
- [x] typecheck / lint / unit tests / Playwright golden paths / production build all green — on final tree: `tsc --noEmit` exit 0 (post `9c8de712`) · vitest 23/23 exit 0 · `next build` exit 0 · eslint: 1 error + 7 warnings, **all pre-refactor-sourced** (see §9 F1) · Playwright golden paths executed per wave (latest full sweep in wave-4 §6 row; the dead-file removal `9c8de712` has no runtime surface)
- [x] No stale imports after moves — zero references to `shared/lib/query-string` or `page-loading-shell`/`PageLoadingShell` anywhere in `src`
- [x] This file reflects final state — §9 finale record added with this commit

## 9. Finale — Fallow Re-scan vs Baseline (2026-09-26, tree at `9c8de712`)

### Health (check_health, hotspots=true for parity with baseline method)

| | Baseline (§2) | Finale |
|---|---|---|
| Score / grade | **58.6 / C** | **86.5 / A** |
| dead_files / dead_exports / unused_deps penalties | 1.7 (dead_exports) · 17.5 (unused_deps) | dead_files 0.1 · dead_exports 0.5 · unused_deps 0.7 |
| unit_size / coupling | 10 · 2.1 | 10 · 2.2 (unchanged — deferred, see below) |
| hotspots / duplication / circular / complexity | 10 hotspots | **0 · 0 · 0 · 0** |

### Analyze (production mode, same issue types as baseline)

| Metric | Baseline | Finale |
|---|---|---|
| Unused exports | 73 | **0** |
| Unused types | 38 | 36 (residue — see F3) |
| Unused files | 4 | 3 → `registry/ui/badge.tsx` + `registry/ui/house-card.tsx` are D2-accepted registry sources; `page-loading-shell.tsx` was genuinely dead → deleted in `9c8de712` (closes **W2-R1**) |
| Unused deps | 1 (`pdfjs-dist`) | **0** |
| Boundary / circular / mixed-barrel / invalid-client-export findings | — | **0** |

### Finale findings (surfaced by the final audit, not silently fixed)

| ID | Finding | Disposition |
|----|---------|-------------|
| F1 | `import-course-setup-form.tsx:55` `react-hooks/set-state-in-effect` **error** — the only eslint error on the final tree. Blame-verified: the effect block landed in wave-0 commit `743a7d32` (pre-refactor design-system tail), disclosed during wave 4 as pre-existing. Proper fix = prefill-on-mount redesign (render-time derivation or keyed remount), not a trivial in-place edit → deferred | backlog |
| F2 | `updateTag("users")` at `admin/lib/patch-user.ts:45` has no cached reader (the last surviving dead bust from §3's list; `syllabus`/`templates` readers were built in W3). Harmless over-invalidation — **Closed 2026-09-26 (`3f072123`)**: dead calls removed from BOTH writers (row undercounted — `dashboard/actions/update-user-role.action.ts:46` held the second); `revalidatePath` calls retained as the real invalidation; zero `cacheTag("users")` readers re-verified by grep after the change | drop the call, or cache a users read → dropped |
| F3 | 36 residual unused **type** exports — mostly `Get*Result` envelope types in `modules/*/data/` referenced only within their own module. Mechanical de-export candidate; would be a full worker wave (public-API judgment per type), deliberately not squeezed into the finale | backlog wave |
| F4 | `unit_size` (10) and `coupling` (2.2) penalties did not move — dominated by pre-existing monsters (`file-upload.tsx` ~1.4k LOC, `TemplateStructureWorkspace`) that §2 listed as "top complexity" but no wave was scoped to split. Splitting them is a behavior-risk refactor beyond the server-first brief | deferred by design; §2 inventory stands |
