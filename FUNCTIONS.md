# FUNCTIONS.md — System Functionality

What the Syllabus System actually does, grouped by capability (not by file).
Each section = a feature area, with the concrete functionality it provides.

---

## 1. Syllabus Authoring (Instructor)
- **Draft editor**: instructors build a syllabus from a chosen template, editing variable fields and repeating table/list "loop" sections (e.g. weekly topics, assessments).
- **Section navigation & progress**: jump between sections, see per-section completion %, landing on the most relevant section first.
- **Auto-save**: debounced automatic save of edited contents; manual Save, PDF preview, and download handlers.
- **Rich-text editing**: Tiptap-based editor for formatted fields (bold/italic/underline/lists/tables/indent) plus read-only renderer; HTML is rendered natively into DOCX/PDF via ONLYOFFICE DocumentBuilder.
- **AI copilot**: generate section content via an LLM (job-based, with retry + caching), accept/replace suggestions inline; per-section context inference.
- **Suggested references**: search the book library and attach reference citations to the syllabus.
- **Submit for review**: send a draft into the approval pipeline.
- **Revision comments**: when returned, instructors see who rejected/why plus per-comment actor; resolve comments; edit mode reopens the same editor.

## 2. Syllabus Approval Workflow
- **Status pipeline**: `DRAFT → PENDING (submitted) → APPROVED → CHECKED` with a `REVISION` loop back to the instructor.
- **Submit**: instructor submits; logs a SUBMITTED activity entry.
- **Request revision** (program chair / dean-staff): returns syllabus to instructor with notes; logs REVISION.
- **Approve** (program chair / staff): moves to APPROVED; logs APPROVED.
- **Resolve revisions**: instructor marks individual revision comments as resolved.
- **Check / finalize** (dean-staff): marks an approved syllabus as CHECKED; returns a checked syllabus to REVISION.
- **Activity log**: every transition is recorded (actor, note, timestamp) and surfaced in the UI.

## 3. Review Workspace (Program Chair)
- **Review queue**: list of submitted syllabi pending approval, with status stats and a sortable table.
- **Side-by-side document + comments**: PDF viewer on the right, revision/comment panel on the left; comments anchor to PDF highlights.
- **Commenting**: select PDF text to drop a comment; staged comments warn before leaving the page.
- **Approve / request revision** actions directly from the workspace.

## 4. Print / Finalization Queue (Dean-Staff)
- **Print queue**: list of approved syllabi awaiting format/standards check, with pending/checked/returned counts.
- **Finalization workspace**: view the PDF, verify, print, and mark checked; return-for-revision when needed.
- **Export**: download syllabus as PDF or DOCX.

## 5. Repository (Archived Syllabi)
- **Grid view**: filterable/sortable cards of archived syllabi (by academic year, program, instructor).
- **Detail view**: open a single archived syllabus in a document viewer (compare against another record).
- **Compare**: pick a second syllabus and view two PDFs side by side.
- **Archive**: move syllabi into the repository (batch) and delete records.

## 6. Template Management (Dean-Staff)
- **Upload DOCX template**: upload a pristine Word template; system extracts its semantic structure without corrupting the file.
- **AI schema analysis**: LLM analyzes the DOCX and outputs a clean JSON Structure Schema (variables, repeating loops, locked institutional fields, rich text types).
- **Structure configuration**: configure variables, locked fields, and nested loop editors (with row conditions e.g. care-week rows and default rows).
- **Locked fields**: lock institutional constants (logo, vision/mission, grading formulas, program outcomes) so instructors can't edit them.
- **ONLYOFFICE DocumentBuilder compilation & preview**: compiles populated DOCX and pixel-perfect PDF directly using ONLYOFFICE DocumentBuilder (`x2t`); live sample preview and export.
- **Program outcomes**: parse/format POs and prefill them into syllabus content.

## 7. Book Library & Lookup
- **Source sync**: nightly (and manual) sync of books from Koha, OAPEN, and OpenAlex with de-duplication.
- **Embeddings & vector search**: local transformer embeddings stored in pgvector; hybrid (keyword + vector Reciprocal Rank Fusion) book search.
- **RAG content ingestion**: scrape/extract book HTML/PDF, chunk + embed for chunk-level search.
- **AI tool integration**: book lookup exposed as a Gemini function tool for the syllabus AI copilot.
- **Enrichment**: backfill descriptions and CSPC-library metadata via web search; purge stale books.

## 8. AI Syllabus Generation
- **Async suggestion jobs**: generate a full or section syllabus via LLM (DeepSeek/Gemini), with concurrency limiting, transient-error retry, and LRU/TTL caching keyed by inputs.
- **Context building**: pulls course info, active template structure, and program outcomes into the prompt.
- **Job polling**: clients start a job and poll for the result (202 + jobId pattern).

## 9. Courses & Curriculum
- **Course CRUD**: create/edit/delete courses with class types (lecture/lab/online) and curriculum entries.
- **Curriculum management**: create/edit/delete curricula with associated courses; program listing.
- **Instructor assignment**: assign instructors to a course+curriculum, which syncs the syllabus's instructor list.
- **Instructor course view**: instructors see assigned courses and their syllabus status.

## 10. Dashboards
- **Instructor dashboard**: recent syllabi with completion %, quick actions (new / continue draft).
- **Program-chair dashboard**: faculty submission progress, recent revisions, program compliance donut.
- **Dean-staff dashboard**: print-queue status counts and items.
- **Faculty management**: searchable faculty table with submission progress (program chair).

## 11. Settings
- **Academic year**: set the active academic year (used across syllabi, dashboards, PDFs).

## 12. Authentication & Roles
- **Auth**: email + Google OAuth (Better Auth); session guarding on server and client.
- **Role-based access**: ADMIN / INSTRUCTOR / PROGRAM_CHAIR / STAFF with per-route guards, role-based sidebars/headers, and role→dashboard redirects.
- **PDF/doc infrastructure**: High-performance DOCX→PDF conversion via native ONLYOFFICE `x2t` engine (~80ms, parallel execution) with automatic fallback to LibreOffice (`soffice`), rich-text HTML rendering via DocumentBuilder, IndexedDB PDF cache, print-from-buffer, comment layers over PDF.js.

## 13. Cross-Cutting UI / Infrastructure
- **App shell**: role layouts with branded sidebar, sticky site header, theme toggle, mobile slide-in panels, nav remount on route change.
- **Data fetching**: cached server fetches (`getSyllabus`, `getRepositories`, dashboard data…), server actions for mutations with revalidation and toast feedback.
- **Tables & pagination**: TanStack column builders for syllabi/courses/templates/faculty; loop/section pagination.
- **Shared design system**: Radix-based UI primitives (dialog, sheet, popover, select, table, tabs, tooltip, etc.) plus motion/animated cards and skeletons.

---

*Functionality inventory derived from a full read of `backend/src`, `frontend/src`, and `shared/`.*
