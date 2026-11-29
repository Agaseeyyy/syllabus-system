# Handoff §137 — Generation latency waterfall (read-only)

**No code/config/prod/backend changes, no restarts, no applies, no user-draft writes.** Full numbers: `test-records/generation-latency/REPORT.md`. HEAD verified at `3b0014c0` in both worktrees after `git fetch Agaseeyyy` (feature, parent `main`, remote `main`, remote feature).

## Identified run

- Owner's slow run = **20:54 PHT**, proposal `prop_83c6f13b97ad071f0b477b22` (9 groups, `freshGeneration=true`), the only proposal after `3b0014c0`. Job ID is not persisted; stdout of the serving backend (`:5000`, PID 712821, started 20:43) is **socket-bound**; `/tmp/opencode/backend-main.log` ends 20:41. Exact-run timings are therefore metadata + surrogate estimates.
- Measured surrogates with full logs: L1 `41641edb…` **85.6 s**, L2 `336270f8…` **103.5 s** (16 LLM calls each, 0 retries/re-asks/fallbacks).

## Numbers-first findings

- **Waterfall (owner, est ≥150 s):** 9 sequential section passes **≈130–160 s**; week-gap **11,549 ms measured** (2 weeks/10 candidates/0 timeouts); relaxed **12,720 ms measured** (1 week/5 candidates); judge **30–36 s cumulative, peak 1 in flight**; oracle **≤0.4 s, 0 fetches**; assembly/adjudication **2–3 s**; UI poll lag **≤2 s**.
- **TTFB distribution:** L1 n=16, min 468 / median 1,384 / max 3,803 / sum 26,982 ms; L2 n=16, min 530 / median 1,830 / max 9,093 / sum 39,394 ms.
- **API vs clutter:** TTFB floors 31.5 %/38.1 % of wall; measured assessment request time 30.5/35.6 s (35.6 %/34.4 %); extrapolated total LLM request time **≈68 %/74 %**, orchestration remainder **≈32 %/26 %**. Literal clutter (poll 0.9–2.8 s + oracle 0.3–0.4 s + assembly 2–3 s) is **<6 s**. The APIs are the main cost; **serialization** is the avoidable multiplier.
- **Oracle:** ran in L1/L2 with **0 fetches**, 412/319 ms; no oracle key in the owner's proposal metadata. One controlled OFF run on `:5001` failed at plan stage (`SECTION_CHOICE`) before generation, so no valid A/B wall; server stopped, clone deleted, seed hash unchanged, second run budget left unused.
- **§136 structured output:** ON ttfb 1,803 ms / total 2,865 ms / 1,274+90 tokens; OFF ttfb 2,062 ms / total 2,334 ms / 1,274+91 tokens. No measurable regression; consistent with §135's ≈3.1 s/call.
- **Frontend:** `use-draft-syllabus-ai.ts:389` sleeps **2 s** before each poll; UI can overstate backend completion by 0–2 s. Only one `["section"]` progress step, hence the opaque wait.

## Ranked fixes (not implemented)

1. Bounded-concurrency chunked waves for segment/fill sections: **60–80 s** saving; medium/high blast radius.
2. Parallel judge calls (3–4 wide, keep 32/4 min): **20–25 s**; medium (relay concurrency ceiling, existing `parallelStrike` fallback).
3. Cap/adapt multi-section week-gap wall: **34–40 s** on the 60 s-cap fill case, 0 s on this owner run; low/medium.
4. Skip oracle/relaxed when draft already has citations: **≤13 s**; low.
5. Memoize week-gap/refusal per draft/week hash: up to **11.5 s** (owner) / **60 s** (fill) on repeats; medium.
6. Per-section UI progress + honest elapsed breakdown: **0 s** backend, ≤2 s perceived; low.
7. Disable oracle locally by default: **≤0.4 s** measured; owner preference only.

## State

Local flags unchanged (`CITATION_ASSUME_CONTEXT=true`, `EVIDENCE_ORACLE_ENABLED=true`). Backend `:5000` left running. Candidate `:5001` PID 722372 stopped. Clone `latency136_oracle_off` deleted; harness seed `oracle_smoke_web3_20261125` unchanged. No proposal applied. Docs/artifacts only.
