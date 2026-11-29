# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Equal first-class audiences across three institutional roles, plus a system admin:

- **Instructor** — builds a syllabus from a template, edits it, submits for review, and responds to revision requests.
- **Program Chair (PC)** — reviews submitted syllabi in the review queue, stages page-anchored comments, requests revisions or approves.
- **Dean Staff** — reviews PC-approved syllabi in the print queue for format and standards alignment (margins, font, signatories, vision/mission/goals, course code, overall layout), prints them, and marks them checked. Manages the syllabus repository.
- **Admin** — platform/account administration.

## Product Purpose

Camarines Sur Polytechnic Colleges uses this system to author, review, approve, check, and archive every course syllabus on a single structured template. It replaces ad-hoc document handling so the whole syllabus lifecycle — drafting, review, revision, approval, print-check, and the repository — is tracked, consistent, and versioned.

Success means the full pipeline is meaningfully faster and produces consistent, standards-aligned syllabi: shorter review turnaround, less back-and-forth, enforced template structure, reliable PDF/DOCX output, and a trustworthy archive of approved syllabi.

## Positioning

A template-driven, approval-tracked syllabus workflow for CSPC: the template structure is the source of truth, comments anchor to specific PDF pages, and approved syllabi pass through the Print Queue for format and standards review before printing. A neighboring tool cannot truthfully claim this institution-specific pipeline without the same template structure, role workflow, and print-check controls.

## Operating Context

- Authenticated web app; entry redirects to a login page that signs in with the CSPC account.
- Three operational workspaces by role: Instructors (dashboard, syllabi list, editor, template library, repository), Program Chair (dashboard, review queue, courses, program plans, faculty), Dean Staff (dashboard, print queue, template library, courses, program plans, settings).
- Syllabus statuses: `DRAFT`, `PENDING`, `REVISION`, `APPROVED`; syllabi can be archived or deprecated.
- Review comments anchor to PDF pages (`anchorJson` with page number and section path); revision requests carry structured notes.
- Approved syllabi generate PDF and DOCX (template-based export) and land in the repository.
- Finalization requirements are watermarked controlled copies, per the college's document-control standard.

## Capabilities and Constraints

- Structured syllabus templates (variables, loops, locked fields, rich-text fields, outcomes alignment) defined and maintained by Dean Staff.
- Rich-text syllabus editor (TipTap) with AI-assisted drafting; template classification/analysis tooling.
- PDF preview and printing via the browser, and export as PDF/DOCX.
- Repository of archived syllabi with preview, compare, and download.
- Course catalog with program plans, program outcomes, and faculty management.
- Backend: Node/Express; frontend: Next.js (App Router); shared Zod schemas across the monorepo (`@syllabus-system/shared`). PDF previews use pdf.js.
- Terminology to preserve verbatim: role names (Instructor, Program Chair, Dean Staff, Admin); course/catalog terms (course code, year level, semester, academic year, program plan); workflow terms (review queue, finalization queue, template library, repository, revision request, staged comments).
- Explicitly undecided: none recorded; open decisions are captured in later surface briefs.

## Brand Commitments

- Institution: **Camarines Sur Polytechnic Colleges** (CSPC).
- Official logo asset at `frontend/public/img/cspc.jpg` (used on the login form and document previews); generic `frontend/public/img/logo.png` also present.
- CSPC account sign-in and CSPC email domain (`@cspc.edu.ph`).
- Final documents must be watermarked **"CSPC CONTROLLED COPY"** before release (binding document-control rule).
- Primary brand color is a royal blue (current token `oklch(0.5461 0.2152 262.8809)`); light and dark themes exist. Official institutional colors may include CSPC's full palette; exact institutional color set is a candidate for confirmation, not yet expanded.

## Evidence on Hand

- Real backend and frontend code defining the full workflow, schemas, and routes (monorepo at repo root).
- Shared Zod schemas for syllabus, template, template-structure, course, and template analysis.
- Official CSPC logo asset (`frontend/public/img/cspc.jpg`), login form referencing CSPC account and CSPC policies/privacy URLs.
- Mock faculty-management data using `@cspc.edu.ph` emails (dashboard module).
- No live production data, real syllabi, testimonials, or deployment URLs are present in the repo.

## Product Principles

- The template structure is the source of truth for every syllabus; authoring and review must never drift from it.
- Each role sees a focused workspace for its part of the lifecycle, not a shared catch-all.
- Approval and revision decisions are traceable: comments, notes, approver, and timestamps persist.
- Final output is controlled and institutional: watermarked, template-conformant, and archived.
- Consistency across all syllabi matters as much as individual editing convenience.

## Accessibility & Inclusion

- No product-specific accessibility standard was confirmed in the repo or interview. The UI uses Tailwind/shadcn components (built for keyboard and screen-reader support by default) and supports light and dark themes. Record a target standard here once the college specifies one.
