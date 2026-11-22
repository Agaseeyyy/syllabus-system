# Deploy verification — clone follow-up fix (§79)

## Commits

```
[feature/user-book-selection 3a374796] fix(ai): deliver full evidence to model-attached candidates, preserve Week 17 references, honest clarification copy
 10 files changed, 253 insertions(+), 39 deletions(-)
[feature/user-book-selection 4a65bfd7] docs: record clone follow-up fixes, gates and live verification (§79)
 45 files changed, 34406 insertions(+)
```

## Git invariant (verbatim)

```
$ git merge --ff-only feature/user-book-selection   # parent /home/.../syllabus-system
Updating b30ea865..4a65bfd7
Fast-forward

$ git push Agaseeyyy main:main
To github.com:Agaseeyyy/syllabus-system.git
   b30ea865..4a65bfd7  main -> main

$ git push Agaseeyyy feature/user-book-selection:feature/user-book-selection
To github.com:Agaseeyyy/syllabus-system.git
   b30ea865..4a65bfd7  feature/user-book-selection -> feature/user-book-selection

$ git rev-parse HEAD main Agaseeyyy/main Agaseeyyy/feature/user-book-selection
4a65bfd71db80bbc48c2daa87bc19326e0c551a4   (x4)
$ cd ../syllabus-system-book-selection && git rev-parse HEAD
4a65bfd71db80bbc48c2daa87bc19326e0c551a4
```

## VPS (SSH `my-oracle-vps`, after CI/CD)

```
HEAD=4a65bfd71db80bbc48c2daa87bc19326e0c551a4
│ 3  │ syllabus-system │ default │ fork │ 2020915 │ 22s │ 59 │ online │ ... │ ubuntu │
healthz:200
frontend:200
```

`pnpm install`, `pnpm --filter shared build`, prisma generate/migrate deploy and
`pnpm --filter frontend build` are run by `.github/workflows/deploy.yml` on push to
main. The shared schema change is emitted by that build; no `ai_config` edits, no
new migrations, no history rewrite and no force push were used.

## Post-deploy browser proof

`browser-c1-card.png` shows the candidate-source clarification card rendered on
the clone edit page after a UI-triggered C1 request; copy is honest and no apply
was performed. All clone proposals remain PROPOSED. Source draft snapshot after
all activity: `updatedAt=2026-11-21T05:35:45.967Z`,
`md5=c13d7be4e0c68ae31b80872d1324f8f6` — identical to the pre-verification
snapshot.
