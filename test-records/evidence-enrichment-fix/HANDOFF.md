# §116 — Handoff (next free section after §115)

## What shipped

One **data-only** enrichment of a single catalog record (`cmtyr3mfv01bx0g8kat1zmoo7`, Zenodo OA book): `rawData.tableOfContents` = 72 verbatim INDEX lines + `rawData.enrichment` / `rawData.tocProvenance` provenance (URL, CC BY 4.0, md5, `pdftotext`, timestamp). No code, schema, config, judge string, embedding, chunk, env or draft was changed. `:5000` PID 158815 was not restarted. Full detail: `REPORT.md`; source terms: `LICENSE-NOTE.md`.

## Files

- `BACKUP-book-cmtyr3mfv01bx0g8kat1zmoo7.json` + `restore-book-cmtyr3mfv01bx0g8kat1zmoo7.sql` — full-fidelity, verbatim-writable backup (dry-run `UPDATE 1 / DELETE 3 / INSERT 0 3`).
- `backup.cjs`, `apply-enrichment.cjs`, `enrichment-payload.json`, `enrichment-receipt.json`, `toc-lines.json`, `extract-toc.cjs` — reproducible payload/provenance.
- `zenodo-record-17797671.json`, `FullStackZenodo.txt` — fresh fetch + extraction.
- `direct-probe.cjs` / `direct-probe.json` — read-only discovery + addendum before/after.
- `clone.cjs`, `run.cjs`, `K1-*`, `K2-*`, `receipts.json`, `make-receipts.cjs` — two live §108 runs on fresh clones of `cmwv2rcwh0002ucsek6y6vzdl`.

## Integration point (why no code change was needed)

`catalog-evidence.js:179-199` discovers via `rawData.tableOfContents`; `topic-citation-planner.js:244-260` emits those lines as `catalog_contents`; `evidence-bundle.js:88-99,132-141` + `topic-citation-planner.js:567-577` put the best line in the judge's text. Chunks would have meant `identified_page` (a stronger claim than a metadata index) — deliberately not written.

## Verification summary

- Probe: `npm`, `Express.js`, `HTTP requests`, `Node.js` now stage the record with ToC text in the addendum; `CommonJS`, `EJS`, `partials` do not.
- **K1** `prop_acd77e5e6ff2e6c5d4bad20f`: 7 complete / 3 uncovered. Weeks 2–3 gained `Indo-continental Academic Publishers. 2025. Full-Stack Web Development… https://doi.org/10.5281/zenodo.17797670.`, anchored verbatim on `6.2 Understanding NPM & Packages` (`catalog_contents`, `tableOfContents[0]`, `semantic_judgment`). Week 4 and 7–8 empty. Week 5–6 empty (`shortlist_truncated`).
- **K2** `prop_cd81ac68d765e01ec6f22688` (variance repeat): 8 complete / 2 uncovered. Weeks 2–3 gained identically; Week 5–6 back to 3 cites ⇒ K1's dip was variance, not an adverse effect. Week 4 and 7–8 still empty. Caps ≤3, CARE untouched.
- **Week 4 is NOT fixed.** Compound week tsquery is ANDed, so the record never enters the judge pool (`targetStaged:false` in both runs); the real Express/HTTP lines exist in the record and in the direct probe. Fixing staging needs a code change (out of scope) — do not demo Week 4 as passing.

## Rollback / restore

```bash
cd /home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection
DBURL=$(node -e 'require("dotenv").config({path:"./backend/.env"}); console.log(process.env.DATABASE_URL)' | tail -n 1)
psql "$DBURL" -v ON_ERROR_STOP=1 \
  -f test-records/evidence-enrichment-fix/restore-book-cmtyr3mfv01bx0g8kat1zmoo7.sql
```

## Caveats

- One record, two runs; LLM nondeterminism affects the non-target weeks' source mix. Weeks 7–8 honestly empty (PDF has 0 EJS/partials occurrences).
- The PDF is an index, not prose; evidence stays `catalog_contents`, never `identified_page`. CC BY 4.0 attribution is already rendered in citations.

## Deploy

Docs-only commit on `fix/concept-match-judge-tier`; FF push feature + `Agaseeyyy/main`; merge into parent `main`. No backend restart (catalog reads are live DB queries). ONE `/api/v1/book-lookup/healthz` → 200.
