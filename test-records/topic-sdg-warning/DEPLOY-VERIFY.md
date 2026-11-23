# Deploy verification — §88 topic SDG warning card

## Commit deployed

```
c2e17615ad08ee98b919fdd3c64207d7f2a63cb2  feat(ai): warn when topic SDGs are unmapped in SAM Assist
```

Rollback: `git revert c2e17615`. No backend, `ai_config`, migration, history
rewrite or force push. Pre-existing unrelated user work was left untouched.

## Git invariant (verbatim)

```
$ git merge --ff-only c2e17615ad08ee98b919fdd3c64207d7f2a63cb2   # parent main
Updating cc51fa99..c2e17615
Fast-forward

$ git push Agaseeyyy feature/user-book-selection
   cc51fa99..c2e17615  feature/user-book-selection -> feature/user-book-selection
$ git -C /home/agaseeyyy/Documents/projects/personal/syllabus-system push Agaseeyyy main
   cc51fa99..c2e17615  main -> main

$ git rev-parse HEAD                                   # feature worktree
c2e17615ad08ee98b919fdd3c64207d7f2a63cb2
$ git -C /home/agaseeyyy/Documents/projects/personal/syllabus-system rev-parse HEAD
c2e17615ad08ee98b919fdd3c64207d7f2a63cb2
$ git rev-parse Agaseeyyy/main Agaseeyyy/feature/user-book-selection
c2e17615ad08ee98b919fdd3c64207d7f2a63cb2
c2e17615ad08ee98b919fdd3c64207d7f2a63cb2
```

## VPS (SSH `my-oracle-vps`, `/home/ubuntu/projects/syllabus-system`)

```
HEAD=c2e17615ad08ee98b919fdd3c64207d7f2a63cb2 BRANCH=main
TRACKED_DIRTY=0
│ 3  │ syllabus-system    │ default     │ 0.40.7  │ fork    │ 2064260  │ 9s     │ 80   │ online    │ 0%       │ 100.8mb  │ ubuntu   │ disabled │
backend-health=200
frontend=200
```

`pm2` is at `~/.local/share/pnpm/pm2` and requires `node` from
`~/.nvm/versions/node/v22.23.4/bin` on `PATH` in the non-interactive shell.

## Post-deploy UI sanity (local)

After the fast-forward, the already-running `:3000` dev server (parent main
checkout) served the new card on the disposable unmapped clone:

```
card before dismiss: 1
dismiss button count: 1
card after dismiss: 0
card after reload/remount: 1
```

This confirms the deployed code path, not just ref equality. Automated CI/CD
on the `main` push performed the VPS fetch/reset, build and pm2 restart
(no new migration; shared schema and generated Prisma client unchanged).

The final docs-only handoff/evidence commit below leaves all refs converged
on its own HEAD after its automatic deploy.
