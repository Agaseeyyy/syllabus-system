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
- ~218-file uncommitted changeset (design-system refactor tail + 2 new syllabus Server Actions + vitest harness) is being verified and committed as **Wave 0** before any refactor work. User authorized verify-then-commit and deletion of root scratch files (done: 4 root PNGs + 3 backend tmp scripts deleted; 2 frontend tmp-*.js probes moved to /tmp/syllabus-scratch, unreferenced).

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
- Unused exports: 73 · unused types: 38 · unused files: 4 (incl. `registry/ui/*` — intentional shadcn registry sources, false positive)
- Unused deps: 1 (`pdfjs-dist` — likely dynamic-import false positive, verify before touching)
- Duplication: 0 groups at ≥3 occurrences; 6 pair-only groups (notable: registry badge ↔ shared badge)
- Circular deps: 0
- Top complexity: `inferCourseMetadataByVariableName` (cyc 58), `TemplateStructureWorkspace` (cog 55, 443 LOC), `compareStructures` (cyc 39), `file-upload.tsx` (1415 LOC monster)
- Fallow boundary zones: not configured (repo's real boundaries = eslint-plugin-boundaries; fallow boundary checks are blind)

### Inventory counts
- `"use client"` files: _(pending Wave-A report)_
- Module-boundary lint violations: _(pending)_
- Suspense/loading boundaries, cache usage, Server Actions, direct client REST: _(pending)_

## 3. Discovered Architecture

_(populated from Phase A discovery reports — pending)_

## 4. Decisions Log

| # | Date | Decision | Reason |
|---|------|----------|--------|
| D1 | 2026-09-26 | Wave 0 = verify + commit existing dirty tree in seams before refactor baseline | 197-file in-flight design-system workstream would poison before/after metrics and block safe worker scoping. User approved. |
| D2 | 2026-09-26 | `frontend/registry/ui/*` kept, treated as intentional shadcn registry sources | matches recent commit stream; fallow "unused file" flag is a false positive |
| D3 | 2026-09-26 | No React Compiler adoption this refactor; `<Activity>`/`<ViewTransition>`/`browser()` only where a concrete existing problem benefits | per brief; compiler = separate wave |

## 5. Refactor Backlog

(work items populated after Phase A — format: ID / goal / files / risk / worker / reviewer / status)

_Pending Phase A._

## 6. Wave Log

| Wave | Scope | Workers | Result | Commits | Verification |
|------|-------|---------|--------|---------|--------------|
| 0 | commit design-system tail + actions + test harness | orchestrator | in progress | — | typecheck PASS; lint/test pending |

## 7. Risks / Failed Attempts

- R1: Near-zero automated behavioral coverage (4 test files) for a 676-file frontend → every wave needs targeted test additions or Playwright-MCP manual verification of golden paths.
- R2: `next build` unverified on dirty tree yet; cacheComponents adoption may surface latent blocking-prerender violations in unvisited routes.
- R3: fallow miscounts Next entry points (playwright-tagged) → treat its dead-export findings as leads, not truth.

## 8. Final Completion Checklist

_Final audit gate — nothing checked until a fresh scan proves it. See orchestrator brief §19._

- [ ] All remaining `"use client"` boundaries justified, recorded in §3
- [ ] Server-first route/page composition (no client page shells)
- [ ] Cache architecture: every `"use cache"` read has an invalidation story
- [ ] Server Actions: authn + authz + validation + result envelope + revalidate-before-redirect
- [ ] No forbidden APIs (`unstable_instant`, `prefetch:"static"`, 1-arg `revalidateTag`, `dynamicIO`, segment `dynamic`/`revalidate` exports under Cache Components)
- [ ] Suspense/streaming per skill rules
- [ ] Module boundaries: eslint boundaries clean, barrels uncontaminated
- [ ] typecheck / lint / unit tests / Playwright golden paths / production build all green
- [ ] No stale imports after moves
- [ ] This file reflects final state
