# Syllabus Generation Optimization Plan

## Context
- **Date**: 2026-07-29
- **Goal**: Tune LLM prompts, configuration, and output to match human-made approved syllabi quality without becoming course/program-specific
- **Orchestrator**: DeepSeek v4 Flash (deepseek)
- **Workers**: Groq free-tier models (multi-model pool rotation)
- **Vector DB**: PostgreSQL + pgvector (`book` + `book_chunk` tables)
- **Reference syllabi analyzed**: IT 317 (SIA), IT 3111 (IAS 1), ITEC 321 (Web Systems 3)

---

## 1. Human-Made Syllabus Structure (Common Across All 3)

Every CSPC syllabus follows this exact sequence:

```
HEADER (Rep of the Phils, CSPC, doc code, ISO cert)
VISION / MISSION / QUALITY & ENVIRONMENTAL POLICY
GOALS AND OBJECTIVES (institutional)
CORE VALUES (CSPC CARES: Creativity, Service-Orientation, Passion, Collaboration, Character, Altruism, Responsibility, Excellence, Stewardship)
CCS GENERAL OBJECTIVES

I. COURSE INFORMATION
   A. DEGREE PROGRAM
   B. COURSE CODE
   C. COURSE NAME
   D. CREDIT UNITS
   E. CONTACT HOURS FOR LEC & LAB
   F. CO/PREREQUISITE/S
   G. CONSULTATION HOURS
   H. INSTRUCTOR'S EMAIL ADDRESS
   I. COURSE DESCRIPTION

II. OUTCOME-BASED CURRICULUM FRAMEWORK
    Core Values → ILOs → PEOs → POs → COs (matrix, ~10-15 COs)

III. TEACHING-LEARNING MATRIX
     Duration | COs | Learning Objectives | Course Contents | TLAs (Onsite/Offsite) | Assessment Tasks
     8-14 rows max, weeks grouped (e.g., "Weeks 2-3"), Week 1 = Orientation,
     CARE weeks at midterm (~week 9) and finals (week 18)

IV. COURSE REQUIREMENTS
    Midterm + Finals only. Projects/exams with time frames (2-3 sentences each).

V. GRADING SYSTEM
    Lab course: Class Standing 40% + Examination 30% + Project 30%
    Computation: MG = CS(0.40) + Exam(0.30) + Project(0.30)
    Final Grade = (Midterm Grade + Tentative Final Grade) / 2

VI. COURSE RESOURCES
    A. Instructional Tools (LMS, software list)
    B. References (10-21 ACM-style citations)

VII. CLASSROOM POLICIES
     10-12 enumerated policies about attendance, uniform, conduct, flexi-learning %

SIGNATURES: Prepared by (Instructor) → Reviewed by (Program Chair) → Approved by (Dean)
```

---

## 2. Key Pacing Patterns (TLM)

| Row | Duration | Content |
|-----|----------|---------|
| 1 | Week 1 | Course Orientation only - VMG, grading, policies |
| 2-3 | Weeks 2-3 | Foundational concepts, prerequisites |
| 4-5 | Weeks 4-5 | Intermediate concepts |
| 6-8 | Weeks 6-8 | Advanced concepts building on prior |
| 9 | Week 9 | CARE Week + Midterm Exam |
| 10-11 | Weeks 10-13 | Advanced/integration topics |
| 12-14 | Weeks 14-16 | Project development |
| 15 | Weeks 17 | Final project defense |
| 16 | Week 18 | CARE Week |

- 8-14 rows total (inclusive of CARE weeks)
- Dependency-based progression: fundamentals → components → integration → project

---

## 3. Current System Architecture

### Prompt Flow
1. `getSystemPrompt()` → system prompt (rules, OBE structure, JSON shape)
2. `getSyllabusPrompt()` → user prompt (course info, term weeks)

### Generation Flow (Groq/deepseek/local path)
1. `generateOutlineFirst()` = 3 segments:
   - Skeleton (variables + curriculum_framework)
   - Matrix (teaching_learning_matrix) — with context from skeleton
   - Resources (references, grading, requirements) — with context from both

### For Google/Gemini path
- Single `generateWithBookLookup()` with tool calls for references

### Model Orchestration
- `ORCHESTRATOR_PROVIDER` → deepseek (user's config, no JSON schema support)
- `WORKER_PROVIDER` → groq (free models)
- Deepseek uses `json_object` fallback (no `json_schema`)
- Groq models rotate via live model pool (filtered by `json_mode` + `tools` for orchestrator)

### Reference Retrieval
- `retrieveReferenceBooks()` → `bookLookupService.searchBooks()` → hybrid vector + keyword search on `book` + `book_chunk` tables
- Pre-computed server-side, injected into prompt for non-tool providers

---

## 4. Gap Analysis & Required Optimizations

### 4.1 Prompt Gaps

| Gap | Current State | Required Fix |
|-----|---------------|-------------|
| Week grouping pattern | Not explicitly enforced | Add rule: "Use grouped week ranges like 'Weeks 2-3', 'Weeks 4-5'" |
| Week grouping max spacing | Not specified | Max 3-4 weeks per group; avoid single-week rows after Week 1 |
| Onsite/offsite split % | Not mentioned | Add configurable `ONSITE_PERCENTAGE` / `OFFSITE_PERCENTAGE` param |
| Course contents format | Not specified | "Main topic title, then subtopics on separate bullet lines" |
| CO count guidance | "min(selectedPOCount,3) up to 10" | More precise: "8-15 COs" matching actual syllabi |
| Topic progression detail | "dependency-based" is vague | Add concrete checklist: fundamentals → components → integration → project |
| Grading computation | Not mentioned | Add formula examples matching the actual template |
| Flexi-learning policy | Not mentioned | Add parameterized flexi split (50/50 or 70/30 per term) |
| CARE week content | Generic text | Standardize: "CARE WEEK — Consultation, Assessment, Reflection, Engagement" |
| Reference format | ACM-style | Ensure alignment with actual book DB fields (author, year, title, publisher) |

### 4.2 Reference Verification Gaps
- LLM may cite books not in the vector DB
- Need runtime verification vs `book` table before returning
- Current `retrieveReferenceBooks` uses hybrid search but only gets top 25
- No validation step that checks each cited reference exists in DB

### 4.3 Config Gaps
- No env var for flexi-learning percentages
- No env var for minimum CO count
- No env var for row count range in TLM

---

## 5. Optimization Plan (Ordered by Impact)

### Phase 1: Prompt Improvements (High Impact, Low Risk)

1. **Add week grouping rule to `getSystemPrompt()`**
   - "Group consecutive weeks into ranges (e.g., 'Weeks 2-3', 'Weeks 4-5', 'Weeks 6-8'), never exceed 4 weeks per group"
   - "After Week 1 (orientation), always group at least 2 weeks per row"

2. **Add course contents format to `getSystemPrompt()`**
   - "For COURSE CONTENTS: write main topic title on one line, then related subtopics as indented sub-items on separate lines"

3. **Add flexi-learning context to `getSyllabusPrompt()`**
   - "This term follows a {ONSITE_PCT}/{OFFSITE_PCT} onsite/offsite split"
   - Make `ONSITE_PCT` and `OFFSITE_PCT` configurable via env or template

4. **Strengthen reference citation rules in `getSystemPrompt()`**
   - "Every cited reference MUST be verifiable against the provided list. Do not make up authors, titles, or ISBNs"

5. **Add grading system template guidance**
   - "Include full computation formula: Midterm Grade = Class Standing (0.40) + Examination (0.30) + Project (0.30)"

### Phase 2: Reference Verification (Medium Impact, Medium Risk)

6. **Add post-generation reference validation**
   - After generation, extract reference titles from the output
   - Run `bookLookupService.searchBooks()` for each reference
   - Flag/warn for any reference not found in the DB
   - Can soft-fail (include warning in metadata) instead of hard-fail

7. **Add reference count enforcement**
   - Ensure `minRows`/`maxRows` on reference loop is respected
   - Currently already done for < 10 books retrieved, but not for >= 10

### Phase 3: Configuration & Parameterization (Medium Impact, Low Risk)

8. **Add env vars for syllabus parameters**
   - `SYLLABUS_ONSITE_PCT=70` (default 70)
   - `SYLLABUS_MIN_CO_COUNT=8` (default 8)
   - `SYLLABUS_MAX_TLM_ROWS=14` (default 14)

9. **Add ONSITE_PCT/OFFSITE_PCT to `mock_curriculum` context**
   - Pass through from env → `runSyllabusSuggestion` → `getSyllabusPrompt`

### Phase 4: Testing & Validation (Validates All Changes)

10. **Set up test syllabus generation using courses from PDFs**
    - IT 317 (System Integration & Architecture) — already exists in system
    - IT 3111 (Information Assurance & Security 1) — may need to be added
    - ITEC 321 (Web Systems & Technologies 3) — may need to be added

11. **Comparison checklist for each generated syllabus:**
    - [ ] Week 1 = Orientation only (no core content)
    - [ ] Weeks grouped (no single-week rows except CARE + Week 1)
    - [ ] 8-14 rows total
    - [ ] CARE weeks at midterm and finals
    - [ ] 8-15 Course Outcomes aligned with POs
    - [ ] Learning Objectives use Bloom's verbs
    - [ ] Course Contents = main topic + subtopics format
    - [ ] Grading: two-term only (Midterm + Finals)
    - [ ] Grading: 40/30/30 split + formulas
    - [ ] All references verifiable in vector DB
    - [ ] Progressive complexity (fundamentals → project)

---

## 6. Testing Strategy

### Test Courses (from analyzed PDFs)

| Course Code | Title | Term | Weeks | Prereqs |
|-------------|-------|------|-------|---------|
| IT 317 | System Integration & Architecture | 1st Sem | 18 | ITEC 222 |
| IT 3111 | Information Assurance & Security 1 | 1st Sem | 18 | IT 317 / CCIT 105 |
| ITEC 321 | Web Systems and Technologies 3 | 2nd Sem | 18 | ITEC 311 |

### Test Process
1. Generate syllabus for each course using current production prompt
2. Compare against checklist above
3. Apply prompt changes incrementally
4. Re-generate and re-compare
5. Verify references against `book` table
6. Save pass/fail for each checklist item per phase

### Reference Verification Script
```sql
SELECT b.title, b.authors, b.isbn13
FROM book b
WHERE LOWER(b.title) LIKE LOWER('%<extracted_reference_title>%')
   OR b.isbn13 = '<extracted_isbn>';
```

---

## 7. Risks & Mitigations

| Risk | Impact | Mitigation |
|------|--------|------------|
| Prompt too prescriptive reduces creativity | Medium | Keep rules as "should" not "must", allow exceptions |
| DeepSeek JSON output instability | High | Already has `json_object` fallback; add retry logic |
| Groq free-tier rate limits | Medium | Queue already handles TPM budget + concurrency |
| Reference DB has no matching books | High | Already handled — falls back to LLM knowledge |
| OBE framework varies by program | Low | Prompt is already program-agnostic through `mock_curriculum` |

---

## 8. Files to Modify

| File | Change |
|------|--------|
| `backend/src/modules/ai/utils/prompts.js` | Week grouping, contents format, flexi %, grading formula, reference rules |
| `backend/src/modules/ai/ai.service.js` | Pass flexi % params through context |
| `backend/src/modules/templates/utils/constants.js` | Add display constants if needed |
| `backend/src/modules/book-lookup/bookLookup.service.js` | Add `verifyReferences()` method (optional) |
