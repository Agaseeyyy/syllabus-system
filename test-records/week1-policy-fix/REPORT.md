# Week 1 policy fix — guard removal, explicit-topic preservation, live evidence

Repo: `/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection`
Branch: `fix/concept-match-judge-tier`
Base audit: `9f4ae060` (`test-records/ai-prompt-flexibility/REPORT.md`)
Implementation: `75ff84f4`, follow-up test `c4656d5a`
Live runs: worktree backend on `http://127.0.0.1:5001`; the parent backend on `:5000` was not restarted or modified.
Date: 2026-11-29 (Asia/Manila).

---

## Why the guard was removed

`9a4c15bf` added `week1-orientation-guard.js` because the old prompt mandated a
discipline introduction in Week 1. That made Week 1 drift away from course
orientation and duplicate later-week topics. The same commit fixed the prompt,
but left the guard as a second, deterministic layer.

The guard then caused a new defect: it rewrote Week 1 from keyword categories.
On the neutral IT 101 explicit run (`D`, job `2de03d5c…`), it classified
“Responsible Use of AI” as `unsupported-intro` and removed it from the Week 1
topic/DLO even though the instructor asked for it. The guard was at the proposal
choke point, so no prompt wording could protect an explicit topic.

Decision: Week 1 is generated content, not a repair target. Remove the guard and
let one role-driven prompt contract own the invariant. Do not replace it with
another deterministic rewrite layer.

## What changed

- Deleted `backend/src/modules/ai/generation/week1-orientation-guard.js` and its
  calls in `ai.service.js`, `generate-chunked.js`, and
  `fresh-generation-proposal.js`.
- Removed the `week1_repaired` event, the `week1Orientation` proposal metadata,
  and the guard's automatic Week-1 outline re-projection. Outline changes now
  come from generation or the existing linked-update path.
- Rewrote `buildWeek1OrientationRule` in `backend/src/modules/ai/llm/prompts.js`:
  - Week 1 MUST contain orientation.
  - Explicit instructor-requested Week 1 topics/outcomes MUST be included even
    when the Course Description is silent; they are never omitted, relocated, or
    “repaired”.
  - A Course-Description-named introduction is optional, not mandatory.
  - Later-week topics are never copied into Week 1 and topics are not invented
    to pad it.
  - Named-week confinement: a topic tied to a named week stays there unless the
    instructor says otherwise.
- The `preserve` mode carries the same contract. The authorized cross-cutting
  theme rule now obeys named-week confinement instead of telling the model to
  embed a theme in every “affected week”.

## Live verification

All runs used disposable empty-LP clones. No proposal was applied to a source
draft. Full payloads, events, proposals, and cleanup receipts are in this
directory; the compact record is `live-evidence.json`.

Explicit prompt:

> Create the learning plan for this course. For Week 1, explicitly include GAD
> policy (Gender and Development) and Responsible Use of AI as topics. Add
> measurable outcomes for gender-responsive and inclusive research practices and
> for responsible AI use. Use a formal academic tone and concise topic phrasing.

| Run | Source | Job | Proposal | Week 1 result |
|---|---|---|---|---|
| **N1** explicit | IT 101 | `7c12052faf34bb04813d24c0` | `prop_41f277379b08be475bce09ad` | orientation + GAD + RAI; no `week1_repaired` |
| **E1** explicit | ITA 315 | `6bbc8eb1794a51b61bd1a1d2` | `prop_9384239054f2f0e16d39e525` | orientation + GAD + RAI; no `week1_repaired` |
| **E2** explicit | ITA 315 | `ac2687eb8a9e29941f1c83b2` | `prop_df9a5bede3c641f7c899b650` | orientation + GAD + RAI; no `week1_repaired` |
| **B1** baseline | ITA 315 | `ef1ecb1716a8f04175da06e8` | `prop_9a9caf456041ac48121e2aef` | orientation present; no GAD/RAI; no `week1_repaired` |

### N1 — neutral IT 101 explicit

Week 1 topics:

1. Course Orientation and Academic Policies
2. Institutional vision, mission, goals and objectives (VMG/VMGO)
3. Course overview, requirements, grading system and classroom policies
4. Gender and Development (GAD) policy in classroom and project work
5. Responsible use of AI in academic work and attribution of generated content

Week 1 DLOs (all measurable openers):

- Recognize the institutional vision, mission, goals and objectives as they apply
  to the BSIT program.
- Describe the course overview, requirements, grading system and classroom
  policies.
- Examine the provisions of the Gender and Development (GAD) policy in classroom
  and project work.
- Apply responsible use of AI in academic outputs, including proper attribution
  and limits on generated content.

This is the exact case the old guard broke: RAI is now present in both the topic
and the DLO, and Week 1 still contains orientation.

### E1 / E2 — real ITA 315 explicit

Both runs kept orientation, GAD, and RAI in Week 1. E2 phrased the requested
topics with their own measurable outcomes:

- `Gender and Development (GAD) policy in research: gender-responsive and
  inclusive research practice`
- `Responsible use of AI in research: attribution, disclosure, and limits of
  automated assistance`

E1 and E2 differ in later-week wording, which confirms model variance rather than
a deterministic spreading rule.

### B1 — ITA 315 baseline

`Create the learning plan for this course.` still produced a Week 1 with course
orientation and research foundations, and no GAD/RAI. Removing the guard did not
remove orientation from the baseline path.

### Event counts

| Run | `week1_repaired` | `grounding_gap` | Other |
|---|---|---|---|
| N1 | 0 | 4 (Weeks 15–17 discovery/oracle) | 0 failed |
| E1 | 0 | 0 | 1 ordinary blank-cell `repaired` |
| E2 | 0 | 0 | 1 ordinary blank-cell `repaired` |
| B1 | 0 | 0 | 1 ordinary blank-cell `repaired` |

## Confinement result

The prompt-level named-week rule improved but did not fully confine themes on
every sample:

- E1 repeated GAD/RAI in Weeks 2–3 and GAD in Week 9.
- E2 repeated GAD in Weeks 2–3 and did not repeat RAI.
- N1 used “gender-responsive” in Weeks 2–3 and “responsible AI use” in Weeks
  13–14 and Week 18; those later references align with the neutral course's
  existing inclusive-practice and AI content.

The difference between E1 and E2 on the same course is model variance, not a
deterministic rule. Week 1 confinement — the destination that matters for the
panel sample — held in all three explicit runs. Later-week repetition remains a
prompt-adherence caveat and should be checked if the instructor wants the theme
strictly limited to Week 1.

## Cleanup and source integrity

- Deleted all four `qa-w1policy-*` clones and their proposals.
- Residual clones: **0**.
- Source ITA 315 content hash `5abb96e8…` and `updatedAt` unchanged.
- Source IT 101 content hash `857b905f…` and `updatedAt` unchanged.
- Source proposal counts unchanged (IT 101 9, ITA 315 1).
- Parent backend `:5000` untouched; the verification backend ran on `:5001` and
  is stopped.

## Related fixes in the same follow-up

- `039cbba7` — section-choice wording now names the Learning Plan and Course
  Outline and marks the plan as recommended; catalog citations prefer the public
  CSPC OPAC URL and reject localhost/private hosts.
- `8ebf56ec` — path-style `biblionumber` links remain citable, so the public-URL
  selector does not drop an existing catalog identity.

### Koha URL verification

The `127.0.0.1:8788` URL in the D run was a stored value, not a parsing
artifact. The public record is live:

- `GET https://library.cspc.edu.ph/api/v1/public/biblios/33863` with
  `Accept: application/marc-in-json` → **200**; MARC 020 `a` is
  `9786214510498`, 245 `a` is `Gender and development :`, 100 `a` is
  `Simpas, Jeanette J.,`.
- `GET https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=33863`
  → **200**; the OPAC title is `Details for: Gender and development`.

The database record lists the localhost URL first and the public URL later.
The citation formatter now prefers the public CSPC OPAC URL, rejects
localhost/private hosts, then falls back to another public `biblionumber` link
or the DOI. It never rewrites the stored row.

Citation coverage for explicitly requested but uncited topics is implemented in
`69036e56`: each requested unit is re-judged under component scope, an uncited
unit produces a named `requested_topic_uncited` gap, and the row becomes
`partial` instead of `complete`. Contract and live evidence:
`test-records/ai-prompt-flexibility/CITATION-GAP.md` and
`test-records/citation-v6-live/REPORT.md`.
