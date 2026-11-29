# Topic edit context awareness: GAD and responsible AI in Week 1

Date: 2026-11-30
Deployed HEAD: `5cc9d6c9` (fix `84cd9603` merged into the parent `main`)
Source draft: `cmx267hmv0004swsectkypu88` (IT 101, 14 learning-plan rows)
Instruction: `add AI responsible use and GAD policy in the week 1 of learning plan`

The request was scoped correctly to `learning_plan`, Week 1. The unwanted
assessment task and the malformed list inserts came from three separate
layers, not from week targeting.

## Original pending proposal

`prop_a7ec60f25d02b39e47b73429` was still `PROPOSED` and had not been applied.
Its `learning_plan` group had four operations:

| Field | Target kind | Planned value | Observed result |
|---|---|---|---|
| `content_area` | `block` (`<ul>`) | long policy paragraph | sibling `<p>` outside the bullet list |
| `desired_learning_outcomes` | `cell` | outcome sentence | sibling `<p>` outside the ordered list |
| `teaching_learning_activities` | `cell` | orientation line | unrequested activity line |
| `assessment_tasks` | `cell` | `Learning Task: AI Responsible Use and GAD Policy Acknowledgment` | unrequested task, no continuing number or compact label |

The separate `course_outline` group copied the full plan Content Area,
including `<p data-sdg-focus="true">SDG Focus:...</p>`.

## Layer map

1. **Request strategy** selected `learning_plan` and Week 1 correctly. The
   live event was `Authorized target fixed before generation: Resolve the
   requested changes within learning_plan`.
2. **Requested concepts** extracted `GAD` and `responsible use and GAD`. It
   missed the `AI` qualifier and produced a redundant phrase. The raw
   instruction still carried `AI`, so this was not the cause of the task or
   list formatting; it is a separate context-quality issue.
3. **Operation planner** had `Teaching-activity or assessment edits may
   accompany them` in the cross-cutting theme rule. The model used that
   permission to add the task. The planner also had no rule for appending a
   list item, so the exact prompt targeted the `<ul>`/`<ol>` block or the
   whole cell.
4. **Operation executor** behaved consistently:
   - `insert_text` on a `block`/`cell` with `findText: null` creates a sibling
     `<p>`;
   - `insert_text` on a `list_item` with a non-null `findText` appends inside
     that same item;
   - `insert_text` on a `list_item` with `findText: null` creates a new
     sibling `<li>`.
5. **Outline reprojection** copied the entire learning-plan Content Area into
   `course_outline`, including the learning-plan-only SDG footer.

## Reproductions

Disposable clones of the source draft; no proposal was applied.

| Probe | Instruction | Job | Proposal | Content target | Outcome target | Assessment/activity | Outline SDG |
|---|---|---|---|---|---|---|---|
| Original | user request | - | `prop_a7ec60f25d02b39e47b73429` | `block` | `cell` | yes | yes |
| A | exact prompt | `10de58528a404f085c6f9686` | `prop_060ceca8b98bea15de9c9fcd` | `block` | `cell` | no | yes |
| B | exact + no assessment/activity | `c7ce2c0b40dc19c74eec7009` | `prop_13329e6c60dfec867db03e29` | `list_item` + `findText` | `list_item` + `findText` | no | yes |
| C | Week 1 Content Area wording without "learning plan" | `cadc4392cd71430511afcd99` | none | - | - | - | `SECTION_CHOICE`: Week 1 appears in Learning Plan and Course Outline |
| C2 | explicit list format + no assessment/activity + no outline | `1abe2074abc85d04af0b4ba6` | `prop_2b71a5581699827c664de22f` | `list_item` + `findText: null` | `list_item` + `findText: null` | no | yes |

A and C2 produced proper list items but were told explicitly how to format
them. B produced concatenated text inside the last bullet because it used a
non-null `findText`. The exact prompt (A) produced paragraphs outside the
lists. The original run added the task because the theme rule allowed it.

## Fix

Commit `84cd9603`, merged as `5cc9d6c9`.

- `buildThemePlanningRule` now describes these as topic-content edits, not
  assessment requests. It forbids teaching-activity and assessment edits
  unless the instructor explicitly asks for those cells, keeps the existing
  duplicate-task ban, adds compact per-type numbering for explicitly
  requested tasks, and asks for the instructor's concise theme wording
  without explanatory sub-bullets.
- `LIST_INSERTION_RULE` is shared by the planner and its reviewer: append a
  new item by targeting the last existing `list_item` with `findText: null`
  and position `after`; never target the `<ul>/<ol>` block or use a non-null
  `findText` on a list item.
- `outline-reprojection.js` strips the plan's `data-sdg-focus` footer with
  `removeTopicSdgAnnotation` before projecting the topic into the outline.

No new validation pass or post-generation cleanup layer was added.

## Post-fix live verification

Both runs used the exact original prompt on a fresh clone.

| Probe | Job | Proposal | Operations | Acceptance |
|---|---|---|---|---|
| A2 | `08c2f131ab611981ad2d813c` | `prop_53e36870225d2fee69631852` | 2 | pass |
| A3 | `a010cfbe39314de1611ecffb` | `prop_7dd3a9f02a3c30b1361a63b5` | 2 | pass |

A2 operations:

```text
content_area:              list_item, findText null, after -> "AI responsible use and GAD policy"
desired_learning_outcomes: list_item, findText null, after -> "Explain AI responsible use and GAD policy as they apply to responsible computing practice."
```

A3 operations:

```text
content_area:              list_item, findText null, after -> "AI responsible use and GAD policy"
desired_learning_outcomes: list_item, findText null, after -> "Explain responsible use of AI tools and the application of GAD policy in computing practice."
```

Both runs had no `assessment_tasks` or `teaching_learning_activities`
operations. Both projected `<li>AI responsible use and GAD policy</li>` into
the outline and neither copied `data-sdg-focus` or `SDG Focus`.

The acceptance checker requires: one content and one outcome op, both
targeting `list_item` with `findText: null`, no assessment/activity op,
single-line values of at most 180 characters, and no SDG footer in the
outline. A2 and A3 passed **2/2**.

## Tests

- `ai-crosscutting-fixes.test.js`: **21/21**
- same 19-file regression set: **397/397**
- `ai-update-generation-pipeline.test.js` on parent `main`: **48/48**
- backend ESLint on the changed files: clean

After merging parent `main`, the worktree's generated Prisma client was stale
(`prisma.programCourse` undefined), causing 47 harness failures in the first
run. `npx prisma generate` rebuilt the client and the same set passed
**397/397**. Those failures were test-environment failures, not planner
failures.

## Deployment and cleanup

- At behavior verification, feature, local `main`, parent, remote `main`, and
  remote feature all pointed to `5cc9d6c9`. The docs commit containing this
  report is the final HEAD.
- Book-lookup health: `200`.
- Source draft `updatedAt` unchanged at `2026-11-29T18:29:31.419Z`.
- `qa-v6-*` clones: **0**.
- Original `prop_a7ec60f25d02b39e47b73429` remains `PROPOSED` and unapplied.
  None of the user's other pending proposals was changed.

## Remaining limits

- The fix is prompt-layer plus the deterministic outline strip. A model that
  ignores both the planner rule and its reviewer could still plan an
  assessment/activity edit; the schema still permits it. The two post-fix
  runs were clean, but this is not a hard deterministic guarantee.
- Outline reprojection still runs when the prompt names only the learning
  plan. It now strips the plan-only SDG footer, but it still updates the
  outline. Probe C2 explicitly said "Do not change the course outline" and
  the reprojection still ran, so suppressing that is a separate
  scope-policy decision.
- `extractRequestedConcepts` still returns `["GAD", "responsible use and GAD"]`
  for this prompt. The missing `AI` qualifier did not change the output
  because the raw instruction was preserved, but it is a separate cleanup
  candidate.

Raw compact evidence is in `receipt.json`.
