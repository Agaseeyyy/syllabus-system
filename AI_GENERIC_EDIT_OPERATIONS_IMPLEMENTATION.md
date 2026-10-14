# Shared SAM editing operations

Implemented on main, 2026-10-14.

## Execution

Populated-document edits use proposal contract v3. The server builds an opaque target catalogue from template semantic IDs, saved row IDs, and the parsed document structure. Table titles provide context to the model; their wording is not an identifier. Embedded addresses belong to the proposal snapshot and are checked against its content hash.

The model plans explicit operations, an independent model call checks the scope, and strict generation supplies only the requested new text or cell values. The server executes replacement, insertion, deletion, marks, lists, row operations, embedded column operations, and cell merge/split. Multiple operations and sections are supported. Repairs cannot widen the frozen scope.

Regular table columns and section fields remain template-defined. Managed and locked fields remain unavailable to AI. Existing untouched markup, row identities and auxiliary cells are preserved. New regular rows receive server-issued IDs.

The existing transactional apply path checks ownership, versions, permissions, preservation, standards and template validity. Independent operation decisions apply directly. Linked decisions stage until their prerequisites can apply together; rejecting a prerequisite rejects dependent operations. Section acceptance remains available. Pending previews come from the server after each review.

Stored v2 proposals and their executor remain supported. Production requests choose v3; the request body cannot select internal dependency overrides. Empty-section generation keeps its existing path.

## Reliability fixes

- Fixed the concurrency limiter's slot-transfer leak, which could stall requests after a concurrent batch.
- Added an eight-minute editing deadline, provider cancellation, removal of aborted queue waiters, and protection against late results/proposals.
- Polling retains the same job during authentication expiry. Session storage resumes that job after returning to the editor without starting another generation.
- Fixed unchanged retained rows appearing as changes after same-count row deletion/insertion; regular row moves align by saved identity.
- Cell span changes are visible. Empty auxiliary rubric Score cells remain valid. Both diff renderers preserve native column groups and widths without invalid table/div nesting.

## Validation

- 132 focused backend tests passed; subsequent deadline/guard checks passed.
- 19 focused frontend tests passed. TypeScript passed. Backend lint passed; scoped frontend lint has two existing hook dependency warnings.
- The last two complete live API batches each produced 18 valid supported edits and correctly denied two fixed-column edits.
- Each of the 21 supported scenarios has three successful live outputs across the recorded repeats. One earlier split attempt was correctly rejected for targeting the wrong table; adding preceding-title context resolved the observed ambiguity. A separate Week 20 request was correctly rejected against a 17-week term.
- Additional preservation checks confirmed untouched tables, regular rows/cells, and unselected sections remained identical.
- Visible Brave: accepted one descriptor, rejected another, confirmed saved values; staged a dependent row removal/addition, then applied the section and confirmed both changes.
- Existing ONLYOFFICE pipeline exported DOCX and a 19-page PDF. Recursive native reopen inspection found 13 tables, the new Timeliness criterion, no removed criterion, and no rejected descriptor. PDF page 17 was inspected visually.

Reports: [validation overview](test-results/ai-operation-validation/report.html), with links to raw model outputs, requests, preservation checks, screenshots and exports.

## Limits

### Inline review follow-up

Operation review controls now render inside the affected cell, block or row instead of a section-level operation list. The executor records structural addresses before and after the edit; moved rows use their destination and removed rows use their original location. Linked operations at one location share one Accept/Reject action. Remaining locations are recalculated after partial review. Section acceptance is unchanged.

Follow-up validation: 46 focused backend tests, 21 frontend tests, TypeScript and scoped lint passed (the same two existing hook warnings remain). Visible Brave confirmed a linked move/rename has one review control inside its destination criterion cell. Screenshot: `test-results/inline-operation-review.png`.

An LLM can still choose an incorrect or ambiguous target. Such plans are rejected or repaired; this implementation does not guarantee every possible prompt succeeds. Unsafe operations across merged-cell boundaries require splitting the affected cells first. Separate column groups must be combined before column operations.

The top-level semantic extraction adapter did not expose all generated content inside content controls during an initial export probe. Recursive native ONLYOFFICE inspection and PDF inspection did expose it. That adapter behavior was recorded, not changed in this task.

Export checks establish that the tested tables survive this workflow. They do not certify every template's pagination or accreditation compliance. No database migration was needed.
