# §102 deploy verification (2026-11-24)

Code / records / handoff commit: **`db69b03b9ecb071ca9aab7632e9f6f169b198a25`**
(`fix(ai): widen empty-week judge pool and enrich evidence handoff`), on branch
`fix/lp-empty-refs-topk-evidence`, based on `a61494f8`. This is the **single revertible
code commit**: `git revert db69b03b` restores `WEEK_GAP_TOP_K = 3` and the old §76-only
evidence payload.

## Git invariant

| Ref | Before | After |
|---|---|---|
| `HEAD` / `fix/lp-empty-refs-topk-evidence` (local) | `a61494f8` | `db69b03b` |
| `Agaseeyyy/fix/lp-empty-refs-topk-evidence` | — (new) | `db69b03b` |
| `Agaseeyyy/main` | `a61494f8` | `db69b03b` (clean fast-forward) |
| local `main` | `8603e43d` | **`8603e43d` (untouched)** |

Push results (verbatim):

```
* [new branch]      HEAD -> fix/lp-empty-refs-topk-evidence
   a61494f8..db69b03b  HEAD -> main
```

Local `main` carries five unrelated unpushed commits (`e61f6a7e`, `148dbc40`, `b207a5b2`,
`852c39d3`, `8603e43d`). It was deliberately **not** fast-forwarded to the feature line —
doing so would have required including those commits. No merge, no force push, no history
rewrite. The remote `main` fast-forward contains only this change.

## Local build / runtime

- Backend restarted from this worktree (`backend/server.js`, `node --watch`) after the code
  edits; startup log in `backend-server.log`.
- `GET http://127.0.0.1:5000/api/v1/book-lookup/healthz` → **200** after restart and again
  after push.
- Frontend :3000 was not changed; no shared/`dist` rebuild was needed (no shared file
  changed).
- VPS deploy is left to the repository's automatic CI/CD on `Agaseeyyy/main` (no manual VPS
  action, no force push).

## Safety

- No `ai_config`, model/provider, reasoning-effort, prompt, judge criteria, policy, template
  or migration change.
- No proposal applied; six live runs used fresh disposable clones and left every draft
  `updatedAt` unchanged (last check: all `lpfclone_l*` rows still at creation timestamps).
- No user-draft write.
