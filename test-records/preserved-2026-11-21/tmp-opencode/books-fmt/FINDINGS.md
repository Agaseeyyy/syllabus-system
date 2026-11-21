# READ-ONLY defect trace — "books have no format again" (fresh generation)

Date: 2026-11-19. Repo HEAD `8548ea7becf4befdbec6491a4c445930ea34f05f`.
Constraints honored: no fixes, no code changes, no DB writes, no accept/reject/apply,
no generation replay (**SKIPPED — stored proposal + DB + preview DOM were sufficient**).
Cookies: refreshed with the `/tmp/opencode/title-center/refresh-login.mjs` pattern;
all HTTP calls used `Cookie:` header (never `-b`).

## Target

Course "Introduction to Computing" (IT 101), 2027-2028, 1st Semester, DRAFT.
Actual draft id (hint id was approximate): **`cmwndkqd80001x5sed52z5jsp`**.
Pending proposal: `prop_73dc1cc52141f727f8672b21`, status `PROPOSED`,
`createdAt/updatedAt = 2026-11-19 09:57:21.007`, 9 groups, `freshGeneration: true`.

## Verdict: A (partially) + C — path divergence; B disproven as root cause (latent risk remains)

### Stored proposal HTML — verbatim, exact counts

`syllabus_ai_update.groups[0].changes` (`targetSection = suggested_additional_references`),
verbatim (JSON string, newlines are `\n`):

```
"Bhardwaj, Akash. 2021. Computer fundamentals. Random Publications. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=11288.\nSharma, Ritika. 2024. Internet and web technologies. Wisdom Press. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=31032.\n3G E.-Learning. 2019. Computer systems and networking technology. 3G E-Learning. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=28069."
```

Counts: len=442; `<ul`=0; `data-list-style`=0; `<li>`=0; `<strong>Books</strong>`=0;
"Books" (any case)=0; `biblionumber=`=3; newlines=2.

Canonical contract (`backend/src/modules/ai/references/reference-html.js:22-29`) that is
ABSENT:
```
'<p style="text-align:justify;margin-top:0pt;margin-bottom:0pt;line-height:1.15"><span><strong>Books</strong></span></p>'
'<ul data-list-style="disc" data-list-indent="36" data-list-hanging="18" style="--list-indent:36pt;--list-hanging:18pt">'
'<li><p style="text-align:left;margin-top:0pt;margin-bottom:0pt;line-height:1"><span>'
```

### Why it happened — file:line root cause

1. Scope=Auto + blank instruction -> frontend `mode="full"`
   (`frontend/src/modules/syllabus/hooks/use-draft-syllabus-ai.ts:263,312,335`:
   `"Generate the selected syllabus sections."` fallback; `scoped.length===0 ? "full" : "segment"`;
   `instruction: … || undefined`).
2. Full generation routes to `generateFullChunked`
   (`backend/src/modules/ai/ai.service.js:1419-1426,1446`: `wholeFullGeneration` ->
   `generateFullChunked`).
3. Coordinated full generation builds the references field from the assessed citation
   plan. `backend/src/modules/ai/generation/generate-chunked.js:842-846` seeds each
   references key with `basePromptArgs.currentContents?.[key] ?? … ?? ""` (EMPTY here:
   `syllabus.contents->'suggested_additional_references'` is `""`).
   `:940-951` skips `rebuildCategorizedReferenceGroups` and `humanizeReferenceKeys`
   when `coordinatedReferenceChunk` is set; only `humanizeReferenceEntries` (author
   spans) runs. **The chunked path never imports/calls `canonicalizeBooksList`.**
4. `backend/src/modules/ai/generation/generate-chunked.js:962-965` calls
   `renderAdditionalReferenceViews`. In
   `backend/src/modules/ai/generation/additional-reference-view.js:45,59-60`:
   ```
   const before = citationLinesFromReferenceText(result[selection.key]);
   updates.push({ key: selection.key, text: additions.length ? updateBibliographyText(result[selection.key], { add: additions.map(canonicalCitation) }) : result[selection.key],
     evidence: [...evidence, ...additions.map(book => ({ bookId: book.id, renderedCitation: canonicalCitation(book) }))] });
   ```
5. `backend/src/modules/ai/references/citation-matching.js:50-55`:
   ```
   function updateBibliographyText(text, { remove = [], add = [] } = {}) {
     const value = String(text ?? "");
     if (!/<(?:ul|ol|p|h[1-6])\b/i.test(value)) {
       if (!remove.length && !add.length) return value;
       return [...value.split("\n").filter(line => !remove.includes(line.trim())), ...add].join("\n").trim();
     }
   ```
   Empty/HTML-free cell + additions -> **newline-joined plain text**, never the F0
   Books wrapper. This is the exact byte shape stored.
6. Contrast with the segment/section path, where Books canonicalization DOES run:
   `backend/src/modules/ai/generation/section-reference-postprocess.js:221`
   `humanizeReferenceKeys(referenceKeys, result);` ->
   `backend/src/modules/ai/generation/reference-postprocess.js:175-184`:
   ```
   if (/<ul\b/i.test(result[key])) result[key] = canonicalizeBooksList(result[key]);
   ```
   That guard requires an existing `<ul>`; the plain-text output here cannot satisfy it.
   The shared choke point `normalizeDeterministicOutputFormatting`
   (`reference-postprocess.js:46-59`) only touches rubric-bearing fields
   (`isRubricBearingEntry`), so it does not normalize Books lists either.

### A — selected books

`syllabus.choiceSelections` verbatim: `{"_courseSdgs": ["SDG4", "SDG9", "SDG16"]}`
-> **no instructor-selected books, no book-selection rows** (no selection table exists
in the schema; only `syllabus.choiceSelections` / `contents` / `book`).
Current saved field `contents->'suggested_additional_references'` = `""` (empty).
However the model/planner DID discover 3 catalog books. Proposal
`groups[0].metadata.referenceEvidence` (verbatim):
```
{"bookId":"cmtj8llq300bc5v8kvzsut52z","renderedCitation":"Bhardwaj, Akash. 2021. Computer fundamentals. Random Publications. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=11288."}
{"bookId":"cmu1kmcn401vnf18k1ea9fkp0","renderedCitation":"Sharma, Ritika. 2024. Internet and web technologies. Wisdom Press. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=31032."}
{"bookId":"cmu1noivn08a5f18k26nkho3l","renderedCitation":"3G E.-Learning. 2019. Computer systems and networking technology. 3G E-Learning. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=28069."}
```
All 3 resolve to real CSPC_LIBRARY `book` rows (titles/years match verbatim).
So "no books selected" is true, but "no catalog books at all" is FALSE — the
expected §51 Books shape should still apply to these 3 catalog-backed entries.

### B — preview stripping: NOT the cause here (latent risk)

Stored HTML has no `<ul>`/`<li>` to strip, and the preview DOM shows the stored
plain text verbatim. `shared/rich-text-review.ts:36`
`const html = centeredBoldTitle ? serializeOuter(node) : serialize(node);`
keeps the list envelope ONLY for centered-bold `<p>` units (§57). A canonical
`<ul data-list-style>` review unit would still be children-only `serialize(node)`,
dropping `<ul>` — a latent regression that will surface once C is fixed.
Consumers: `frontend/src/modules/syllabus/components/editor/rich-text-ai-diff.tsx:22-24`,
`section-ai-diff.tsx:167`.

### C — field variant

Template variable: `name=suggested_additional_references`, `resourceContent=references`,
`semantic.role=references`, `exampleContent` length 1627 beginning verbatim:
`"Books\nMichael T. Kalkbrenne. 2021. A Practical Guide to Instrument Development …"`.
So the field IS the Books-shaped reference view, not a web-sources-only variant;
the plain-text result is a formatting defect, not documented expected behavior.

## User-visible layer: SUGGESTION PREVIEW (Playwright, no accept/reject/apply)

Loaded `?mode=edit` -> "Review 9" -> "Review sections" -> sidebar
"VI. SUGGESTED ADDITIONAL REFERENCES". Observed URL:
`…?mode=edit&section=sec-vars-vi-suggested-additional-references`.
Right panel: Scope = "Auto"; textarea empty with placeholder
"Describe a change, or leave blank to generate." (matches report).
The "Suggested" card renders exactly:
```
<p class="rich-text-content text-xs leading-relaxed whitespace-pre-wrap">Bhardwaj, … biblionumber=11288.
Sharma, … biblionumber=31032.
3G E.-Learning, … biblionumber=28069.</p>
```
No `<ul>`, `data-list-style`, `<li>`, or "Books" heading anywhere in the card.
Screenshots: `refs-preview.png`, `refs-preview-element.png`, `review-sections-live.png`.
Editor field itself is empty (`""`), so this is not yet an editor or export defect;
if accepted unchanged the editor/export would inherit the plain text.

## Severity + minimal fix direction (design only, NOT applied)

Severity: medium (cosmetic/deterministic-contract violation, content/citations intact;
3 catalog books are real and correctly bound). Recurs on every coordinated full
generation of a fresh draft with catalog-discovered books.

1. Primary: make the coordinated/additional-reference view deterministic and
   path-parity with §51 — canonicalize the rendered reference field at the same
   write choke point (extend `renderAdditionalReferenceViews`
   `additional-reference-view.js:59-72` to route through `appendBooksToReferences` /
   `canonicalizeBooksList`, or extend
   `normalizeDeterministicOutputFormatting` to reference-bearing fields), so
   plain-text additions become the canonical `Books` heading + `<ul data-list-style>`
   + `<li><p><span>` shape before the proposal is persisted.
2. Secondary: extend the §57 preview passthrough
   (`shared/rich-text-review.ts:31-36`) to `<ul data-list-style>` units so the
   canonical envelope survives review; otherwise fix 1 will be hidden in preview.
3. Documentation alternative (weaker): state that unselected-book fresh runs emit
   plain bibliography lines — NOT recommended here because 3 real catalog books
   were cited and the template example demands the Books shape.

## Non-mutation verification

`SELECT status, count(*) … GROUP BY status` BEFORE and AFTER the browser work:
`PROPOSED | 1` only; REJECTED=0, APPLIED=0, EXPIRED=0. Proposal id and
`updatedAt = 2026-11-19 09:57:21.007` unchanged. No generation replay used.
