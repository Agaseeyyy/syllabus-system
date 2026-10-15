"use strict";

const { isDeepStrictEqual } = require("node:util");
const D = require("../src/modules/ai/generation/operation-document");
const K = {
  description: "course_description",
  consultation: "consultation_hours",
  email: "instructor_email",
  prerequisites: "prerequisites",
  lecture: "contact_hours_lec",
  lab: "contact_hours_lab",
  title: "course_title",
  titleDuplicate: "course_title_2",
  units: "credit_units",
  co: "constructive_alignment_matrix_course_outcomes",
  po: "constructive_alignment_matrix_program_outcomes",
  outline: "course_outline_and_timeframe",
  alignment: "alignment_of_course_outcomes_with_summary_assessment_tasks",
  learningPlan: "learning_plan",
  requirements: "course_requirements",
  grading: "grading_system",
  gradingComputation: "grading_computation",
  rubric: "course_assessment_measures",
  references: "suggested_additional_references",
  cqi: "continuous_quality_improvement_measures",
  signOff: "sign_off",
  programChair: "program_chair_name",
  dean: "dean_name",
};

const normalized = value => D.textOf(D.parse(String(value ?? ""))).replace(/\s+/gu, " ").trim();
const same = isDeepStrictEqual;
const withoutSdgMetadata = row => Object.fromEntries(Object.entries(row ?? {}).filter(([key]) => !["_sdgIds", "_sdgMapping"].includes(key)));
const exactField = (key, expected) => (_before, after) => normalized(after[key]) === expected;
const includesField = (key, expected) => (_before, after) => normalized(after[key]).includes(expected);

function rowEdit(key, index, fieldChecks) {
  return (before, after) => Array.isArray(before[key]) && Array.isArray(after[key]) &&
    before[key].length === after[key].length && before[key].every((row, rowIndex) => {
      const next = after[key][rowIndex];
      if (!next) return false;
      if (rowIndex !== index) return same(withoutSdgMetadata(row), withoutSdgMetadata(next));
      const previousFields = withoutSdgMetadata(row);
      const nextFields = withoutSdgMetadata(next);
      for (const field of Object.keys(fieldChecks)) {
        delete previousFields[field];
        delete nextFields[field];
      }
      return same(previousFields, nextFields) && Object.entries(fieldChecks).every(([field, check]) => check(next[field]));
    });
}

function appendRow(key, checkNewRow) {
  return (before, after) => Array.isArray(before[key]) && Array.isArray(after[key]) &&
    after[key].length === before[key].length + 1 &&
    before[key].every((row, index) => same(withoutSdgMetadata(row), withoutSdgMetadata(after[key][index]))) &&
    checkNewRow(after[key].at(-1));
}

function rubricMatrices(value) {
  return D.descendants(D.parse(String(value ?? "")), "table").map(table =>
    D.descendants(table, "tr").map(row => D.descendants(row, "th").concat(D.descendants(row, "td")).map(cell => normalized(D.textOf(cell)))),
  );
}

function onlyRubricRatingChanged(before, after, criterion, rating, expected) {
  const beforeTables = rubricMatrices(before);
  const afterTables = rubricMatrices(after);
  if (beforeTables.length !== afterTables.length) return false;
  let target;
  for (let tableIndex = 0; tableIndex < beforeTables.length; tableIndex++) {
    const rows = beforeTables[tableIndex];
    const criterionRow = rows.findIndex(row => row[0] === criterion);
    if (criterionRow < 0) continue;
    const ratingHeader = rows.find(row => row.includes(String(rating)) && row.every(cell => /^\d+$/u.test(cell)));
    const ratingColumn = ratingHeader ? ratingHeader.indexOf(String(rating)) + 1 : undefined;
    if (!ratingHeader || ratingColumn === undefined || ratingColumn < 0) return false;
    target = [tableIndex, criterionRow, ratingColumn];
    break;
  }
  if (!target) return false;
  const [tableIndex, rowIndex, columnIndex] = target;
  if (afterTables[tableIndex]?.[rowIndex]?.[columnIndex] !== expected) return false;
  beforeTables[tableIndex][rowIndex][columnIndex] = "<changed>";
  afterTables[tableIndex][rowIndex][columnIndex] = "<changed>";
  return same(beforeTables, afterTables);
}

function make(id, category, name, fixture, keys, instruction, validate, extra = {}) {
  return { id, category, name, fixture, keys, instruction, validate, ...extra };
}

const cases = [
  make("E062", "docx-import", "Imported course description entered by the instructor", "imported", [K.description],
    "Replace only Course Description with exactly: This course develops applied research skills for computing students through ethical problem framing, literature synthesis, and proposal design. Preserve every other course field and section.",
    exactField(K.description, "This course develops applied research skills for computing students through ethical problem framing, literature synthesis, and proposal design.")),
  make("E063", "docx-import", "Fill the optional consultation schedule", "imported", [K.consultation],
    "Set only Consultation Hours to exactly Monday and Wednesday, 1:00–3:00 PM, by appointment. Leave all other Course Information values unchanged.",
    exactField(K.consultation, "Monday and Wednesday, 1:00–3:00 PM, by appointment.")),
  make("E064", "docx-import", "Update the instructor contact field only", "imported", [K.email],
    "Set only Instructor's Email Address to research.faculty@cspc.edu.ph. Preserve all other course information and syllabus content.",
    exactField(K.email, "research.faculty@cspc.edu.ph")),
  make("E065", "docx-import", "Edit prerequisite wording without changing course identity", "imported", [K.prerequisites],
    "Replace only Pre/Co-Requisite/s with exactly Prerequisite: ITEC 321. Keep the course code, title, units, hours, and every other field unchanged.",
    exactField(K.prerequisites, "Prerequisite: ITEC 321.")),
  make("E066", "docx-import", "Manually adjust editable contact hours", "imported", [K.lecture, K.lab],
    "Set Contact Hours LEC to 2 and Contact Hours LAB to 1. Do not change any other course information or any syllabus section.",
    (_before, after) => normalized(after[K.lecture]) === "2" && normalized(after[K.lab]) === "1"),
  make("E067", "docx-import", "Keep duplicate course-title fields synchronized", "imported", [K.title, K.titleDuplicate],
    "Change the displayed course title to exactly Computing Research Methods in both course-title fields. Keep all other course information unchanged.",
    (_before, after) => normalized(after[K.title]) === "Computing Research Methods" && normalized(after[K.titleDuplicate]) === "Computing Research Methods"),
  make("E068", "docx-import", "Replace one course indicator while preserving its outcome", "imported", [K.co],
    "In the first Course Outcomes row only, replace Course Indicator with exactly CI 1: Formulates a researchable computing problem from documented organizational evidence. Preserve its outcome, every other row, and all other sections.",
    rowEdit(K.co, 0, { course_indicator: value => normalized(value) === "CI 1: Formulates a researchable computing problem from documented organizational evidence." })),
  make("E069", "docx-import", "Append a measurable course outcome and indicator", "imported", [K.co],
    "Append one Course Outcomes row with Course Outcome exactly CO13: Evaluate the ethical and methodological quality of a computing research proposal. Set Course Indicator exactly CI 13: Uses a documented checklist to evaluate ethics, methods, and evidence. Preserve all existing rows and their order.",
    appendRow(K.co, row => normalized(row.course_outcome) === "CO13: Evaluate the ethical and methodological quality of a computing research proposal." && normalized(row.course_indicator) === "CI 13: Uses a documented checklist to evaluate ethics, methods, and evidence.")),
  make("E070", "docx-import", "Revise one mapped assessment-task cell", "imported", [K.alignment],
    "In the first Alignment of Course Outcomes With Summary Assessment Tasks row, set Summative Assessment Task to exactly Midterm concept-paper defense. Keep its objective and Details unchanged, and preserve every other row.",
    rowEdit(K.alignment, 0, { summative_assessment_task: value => normalized(value) === "Midterm concept-paper defense" })),
  make("E071", "docx-import", "Complete a blank alignment details cell", "imported", [K.alignment],
    "In the first alignment row only, set Details to exactly Students defend the problem statement, research questions, and proposed method. Keep its other cells and every other row unchanged.",
    rowEdit(K.alignment, 0, { details: value => normalized(value) === "Students defend the problem statement, research questions, and proposed method." })),
  make("E072", "docx-import", "Rewrite one outline topic and retain its timeframe", "imported", [K.outline],
    "Replace only the first Course Outline content with exactly Research ethics and participant protection: informed consent, privacy, data minimization, and equitable access to scholarly resources. Keep its week range and every other row unchanged.",
    rowEdit(K.outline, 0, { learning_content: value => normalized(value).startsWith("Research ethics and participant protection: informed consent, privacy, data minimization, and equitable access to scholarly resources.") })),
  make("E073", "docx-import", "Format an outline cell without rewriting its words", "imported", [K.outline],
    "In the first Course Outline cell, make only its opening topic heading bold. Preserve the visible wording, SDG focus, week range, and every other row.",
    (before, after) => rowEdit(K.outline, 0, { learning_content: value => normalized(value) === normalized(before[K.outline][0].learning_content) && D.descendants(D.parse(String(value ?? "")), "strong").length > 0 })(before, after)),
  make("E074", "docx-import", "Rewrite one Learning Plan outcome", "imported", [K.learningPlan],
    "Replace only the first Learning Plan Desired Learning Outcomes value with exactly CO1. Analyze an organizational process and formulate a researchable computing problem supported by evidence. Preserve all other cells and rows.",
    rowEdit(K.learningPlan, 0, { desired_learning_outcomes: value => normalized(value) === "CO1. Analyze an organizational process and formulate a researchable computing problem supported by evidence." })),
  make("E075", "docx-import", "Format one activity as an ordered sequence", "imported", [K.learningPlan],
    "Replace only the second Learning Plan Teaching and Learning Activities value with these three ordered student actions: 1. Compare two organizational process descriptions. 2. Identify evidence gaps. 3. Present one researchable problem statement. Preserve every other cell and row.",
    rowEdit(K.learningPlan, 1, { teaching_and_learning_activities: value => D.descendants(D.parse(String(value ?? "")), "ol").length === 1 && D.descendants(D.parse(String(value ?? "")), "li").length === 3 && normalized(value).includes("Present one researchable problem statement.") })),
  make("E076", "docx-import", "Change one Learning Plan assessment task", "imported", [K.learningPlan],
    "Set only the first Learning Plan Assessment Tasks value to exactly Submit a one-page computing research problem brief. Keep all other cells and rows unchanged.",
    rowEdit(K.learningPlan, 0, { assessment_tasks: value => normalized(value) === "Submit a one-page computing research problem brief." })),
  make("E077", "docx-import", "Add a separate resource to one topic row", "imported", [K.learningPlan],
    "Append Research proposal template as a separate resource in the first Learning Plan Resources/Materials cell. Keep each existing resource, all other cells, and all rows unchanged.",
    rowEdit(K.learningPlan, 0, { resources_materials: value => normalized(value).includes("Research proposal template") && normalized(value).includes("Course syllabus") && normalized(value).includes("PowerPoint presentation") })),
  make("E078", "docx-import", "Limit a topic to its selected SDG subset", "imported", [K.learningPlan],
    "Revise only the first Learning Plan Content Area to cover ethical computing research and informed consent. Set that topic's SDG selection to SDG 4 only, which is among the course-selected SDGs. Preserve every other row and cell.",
    (before, after) => rowEdit(K.learningPlan, 0, { content_area: value => {
      const content = normalized(value).toLowerCase();
      return content.includes("ethical computing research") && content.includes("quality education");
    } })(before, after) && (() => { try { return JSON.parse(after[K.learningPlan][0]._sdgIds).join(",") === "SDG4"; } catch { return false; } })()),
  make("E079", "docx-import", "Revise the Midterm requirement only", "imported", [K.requirements],
    "Set only the Midterm Project/Product/Performance Tasks cell to exactly Submit a concept paper that states the research problem, questions, objectives, and a justified method. Preserve both grading periods, both timeframes, the Final task, and every other section.",
    rowEdit(K.requirements, 0, { project_product_performance_tasks: value => normalized(value) === "Submit a concept paper that states the research problem, questions, objectives, and a justified method." })),
  make("E080", "docx-import", "Revise one grading criterion while retaining weights", "imported", [K.grading],
    "Rename only the first Grading System criterion to exactly Class Standing (Attendance, Participation, and Research Exercises). Preserve all percentages, other criteria, row order, and all other content.",
    rowEdit(K.grading, 0, { criteria: value => normalized(value) === "Class Standing (Attendance, Participation, and Research Exercises)." })),
  make("E081", "docx-import", "Emphasize computation headings and preserve formulas", "imported", [K.gradingComputation],
    "Make only the three COMPUTATION headings bold in Grading Computation. Preserve every word, number, formula, order, and passing note.",
    (before, after) => normalized(before[K.gradingComputation]) === normalized(after[K.gradingComputation]) && D.descendants(D.parse(String(after[K.gradingComputation] ?? "")), "strong").length >= 3),
  make("E082", "docx-import", "Revise a rating descriptor in one rubric", "imported", [K.rubric],
    "In the PROJECT rubric only, replace the rating 20 descriptor for Comprehensive literature review with exactly Synthesizes at least ten relevant scholarly sources into a coherent review tied to the approved computing research problem. Preserve all other cells, rows, rubric titles, tables, and formatting.",
    (_before, after) => { const tables = D.descendants(D.parse(String(after[K.rubric] ?? "")), "table"); return tables.length === 4 && normalized(after[K.rubric]).includes("Synthesizes at least ten relevant scholarly sources into a coherent review tied to the approved computing research problem."); }),
  make("E083", "docx-import", "Add a final criterion to one named rubric", "imported", [K.rubric],
    "Append an Ethical Use of Evidence criterion as the last criterion in the FINAL ORAL DEFENSE rubric, with descriptors for ratings 20, 15, 10, and 5. Preserve its rating headers and all existing rows. Leave the other three rubric tables unchanged.",
    (before, after) => { const a = D.descendants(D.parse(String(before[K.rubric] ?? "")), "table"), b = D.descendants(D.parse(String(after[K.rubric] ?? "")), "table"); return a.length === 4 && b.length === 4 && D.textOf(b[3]).includes("Ethical Use of Evidence") && D.tableGrid(b[3]).rows.length === D.tableGrid(a[3]).rows.length + 1 && a.slice(0, 3).every((table, index) => D.render(table) === D.render(b[index])); }),
  make("E084", "docx-import", "Replace one CQI action in context", "imported", [K.cqi],
    "Replace only the sentence about monitoring literature-review and concept-paper progress with exactly The instructor reviews documented proposal milestones every two weeks and records students who need additional support. Preserve every other CQI measure and its order.",
    (before, after) => normalized(after[K.cqi]).includes("The instructor reviews documented proposal milestones every two weeks and records students who need additional support.") && normalized(after[K.cqi]).replace("The instructor reviews documented proposal milestones every two weeks and records students who need additional support.", "").trim() === normalized(before[K.cqi]).replace("The instructor monitors literature review and concept paper progress during scheduled course activities and consultations.", "").trim()),
  make("E085", "docx-import", "Alphabetize references without moving the tools list", "imported", [K.references],
    "Sort only the References entries alphabetically by first author. Keep the Tools heading and every tool in its original order, retain every citation fact and URL, and preserve the section headings.",
    (before, after) => { const a = D.descendants(D.parse(String(before[K.references] ?? "")), "li").map(normalized), b = D.descendants(D.parse(String(after[K.references] ?? "")), "li").map(normalized); const refs = values => values.filter(value => /https?:\/\//iu.test(value)); const tools = values => values.filter(value => !/https?:\/\//iu.test(value)); const aRefs = refs(a), bRefs = refs(b); return a.length === b.length && tools(a).join("\n") === tools(b).join("\n") && aRefs.length === bRefs.length && [...aRefs].sort((x, y) => x.localeCompare(y)).join("\n") === [...bRefs].sort((x, y) => x.localeCompare(y)) && aRefs.join("\n") !== bRefs.join("\n"); }),
  make("E086", "docx-import", "Bold the instructor name in the prepared-by field", "imported", [K.signOff],
    "Bold only the instructor's name in Prepared. Keep its wording and line breaks unchanged.",
    (before, after) => normalized(before[K.signOff]) === normalized(after[K.signOff]) && D.descendants(D.parse(String(after[K.signOff] ?? "")), "strong").length > 0),
  make("E087", "docx-import", "Use a verified Koha research-methods reference in a topic", "imported", [K.learningPlan],
    "Add exactly one verified CSPC Library Koha book about research methodology to the References cell of the first Learning Plan row. Keep the book facts and Koha URL from the catalog. Preserve every existing reference, other cell, and row; do not use another source catalog.",
    (before, after) => { const a = before[K.learningPlan], b = after[K.learningPlan]; return b.length === a.length && b.slice(1).every((row, i) => same(withoutSdgMetadata(row), withoutSdgMetadata(a[i + 1]))) && normalized(b[0].references) !== normalized(a[0].references) && /library\.cspc\.edu\.ph\/cgi-bin\/koha\/opac-detail\.pl/iu.test(String(b[0].references)); }),
  make("E088", "docx-import", "Edit the auto-filled credit-unit value", "imported", [K.units],
    "Set only Credit Units to exactly 4. Preserve every other Course Information field and all syllabus content.",
    exactField(K.units, "4")),
  make("E089", "docx-import", "Add one distinct reference to a topic row", "imported", [K.learningPlan],
    "Add exactly one stored Koha book about research ethics to the References cell of the third Learning Plan row. Use the verified catalog citation and do not change any other topic or the Suggested Additional References section.",
    (before, after) => { const a = before[K.learningPlan], b = after[K.learningPlan]; return b.length === a.length && b.slice(0, 2).every((row, i) => same(withoutSdgMetadata(row), withoutSdgMetadata(a[i]))) && b.slice(3).every((row, i) => same(withoutSdgMetadata(row), withoutSdgMetadata(a[i + 3]))) && normalized(b[2].references) !== normalized(a[2].references) && /library\.cspc\.edu\.ph\/cgi-bin\/koha\/opac-detail\.pl/iu.test(String(b[2].references)); }),

  make("E090", "repository-revision", "Repository revision changes only course description", "repository", [K.description],
    "Replace only Course Description with exactly This course develops practical computing skills through research, evidence-based problem solving, and responsible technology use. Preserve all other fields and sections.",
    exactField(K.description, "This course develops practical computing skills through research, evidence-based problem solving, and responsible technology use.")),
  make("E091", "repository-revision", "Repository revision updates one course indicator", "repository", [K.co],
    "In the first Course Outcomes row only, replace Course Indicator with exactly CI 1: Explains the computing concept accurately and supports the explanation with a working example. Preserve all other outcomes, indicators, rows, and sections.",
    rowEdit(K.co, 0, { course_indicator: value => normalized(value) === "CI 1: Explains the computing concept accurately and supports the explanation with a working example." })),
  make("E092", "repository-revision", "Repository revision adds an outline topic", "repository", [K.outline],
    "Append one final topic to the first Course Outline content cell: Research data management and secure storage. Keep the week value, existing topic text, all other rows, and every other section unchanged.",
    rowEdit(K.outline, 0, { learning_content: value => normalized(value).includes("Research data management and secure storage") })),
  make("E093", "repository-revision", "Repository revision changes one learning activity", "repository", [K.learningPlan],
    "Replace only the first Learning Plan Teaching and Learning Activities cell with exactly Instructor demonstration followed by a student-paired concept map. Preserve all other cells and rows.",
    rowEdit(K.learningPlan, 0, { teaching_and_learning_activities: value => normalized(value) === "Instructor demonstration followed by a student-paired concept map." })),
  make("E094", "repository-revision", "Repository revision preserves the final requirement", "repository", [K.requirements],
    "Replace only the Midterm task with exactly Submit an annotated literature map and a one-page research problem brief. Keep the Final task, grading periods, timeframes, and all other content unchanged.",
    rowEdit(K.requirements, 0, { project_product_performance_tasks: value => normalized(value) === "Submit an annotated literature map and a one-page research problem brief." })),
  make("E095", "repository-revision", "Repository revision fills one assessment-detail cell", "repository", [K.alignment],
    "Add exactly one row to the empty Alignment of Course Outcomes With Summary Assessment Tasks table: Course Objective: Evaluate data privacy risks in a computing system. Summative Assessment Task: Privacy risk analysis. Details: Students identify risks, justify safeguards, and document evidence. Do not add or change any other content.",
    (before, after) => before[K.alignment]?.length === 0 && appendRow(K.alignment, row => normalized(row.course_objective).includes("privacy risks") && normalized(row.summative_assessment_task) === "Privacy risk analysis" && normalized(row.details).includes("document evidence"))(before, after)),
  make("E096", "repository-revision", "Repository revision formats a grading calculation", "repository", [K.gradingComputation],
    "Place each existing Grading Computation heading on a separate paragraph and make the headings bold. Preserve all formula text, numeric weights, order, and passing note.",
    (before, after) => { const a = normalized(before[K.gradingComputation]), b = normalized(after[K.gradingComputation]); return a === b && D.descendants(D.parse(String(after[K.gradingComputation] ?? "")), "strong").length >= 3; }),
  make("E097", "repository-revision", "Repository revision coordinates outcomes and assessment", "repository", [K.co, K.alignment, K.learningPlan],
    "Add one measurable course outcome about evaluating the privacy risks of a computing system, add its matching assessment task to the Alignment table, and include a corresponding activity in the first Learning Plan row. Keep every existing outcome, alignment, schedule value, and unrelated field unchanged.",
    (before, after) => { const outcome = after[K.co].find(row => normalized(row.course_outcome).includes("privacy risks")); return after[K.co].length === before[K.co].length + 1 && Boolean(outcome?.course_indicator) && after[K.alignment].some(row => normalized(row.course_objective).includes("privacy risks") && normalized(row.summative_assessment_task)) && normalized(after[K.learningPlan]?.[0]?.teaching_and_learning_activities) !== normalized(before[K.learningPlan]?.[0]?.teaching_and_learning_activities); },
    { mode: "segment" }),

  make("E098", "fresh-creation", "Full draft keeps instructor-entered optional description", "fresh", [
    "constructive_alignment_matrix_course_outcomes", "course_outline_and_timeframe", "alignment_of_course_outcomes_with_summary_assessment_tasks", "learning_plan", "suggested_additional_references", "course_requirements", "course_assessment_measures", "continuous_quality_improvement_measures",
  ], "Generate a complete first draft for this computing course. Keep the instructor-entered Course Description exactly as supplied. Add measurable outcomes, a week-by-week outline, aligned assessments, Learning Plan activities, requirements, four rubric tables, and improvement measures. Use formal academic English.",
    (_before, after) => after[K.description] === "A computing course on hardware, software, data, networks, and responsible technology use." && [K.co, K.outline, K.alignment, K.learningPlan, K.requirements].every(key => Array.isArray(after[key]) && after[key].length > 0 && after[key].every(row => Object.values(row).some(value => normalized(value)))) && D.descendants(D.parse(String(after[K.rubric] ?? "")), "table").length === 4 && normalized(after[K.cqi]).length > 0,
    { mode: "full", seed: { [K.description]: "A computing course on hardware, software, data, networks, and responsible technology use." } }),
  make("E099", "fresh-creation", "Generate exactly five measurable course outcomes", "fresh", [K.co],
    "Generate exactly five measurable Course Outcomes, each with one observable Course Indicator. Use introductory computing topics. Do not modify other sections or program-managed outcomes.",
    (_before, after) => after[K.co]?.length === 5 && after[K.co].every(row => normalized(row.course_outcome) && normalized(row.course_indicator))),
  make("E100", "fresh-creation", "Populate every existing outline week without changing the schedule", "fresh", [K.outline],
    "Create exactly 17 separate Course Outline rows, one for each academic week. Label them exactly Week 1, Week 2, continuing in order through Week 17. Do not combine, skip, or group weeks. Give each week a distinct introductory-computing topic and complete learning content.",
    (_before, after) => Array.isArray(after[K.outline]) && after[K.outline].length === 17 && after[K.outline].every((row, index) => normalized(row.week_range) === `Week ${index + 1}` && normalized(row.learning_content))),
  make("E101", "fresh-creation", "Align assessment rows to generated outcomes", "fresh", [K.co, K.alignment],
    "Generate Course Outcomes and the Alignment of Course Outcomes With Summary Assessment Tasks. Create one alignment row per Course Outcome in the same order, with a relevant summative task and clear details. Do not change other sections.",
    (_before, after) => Array.isArray(after[K.co]) && Array.isArray(after[K.alignment]) && after[K.co].length > 0 && after[K.alignment].length === after[K.co].length && after[K.alignment].every(row => normalized(row.course_objective) && normalized(row.summative_assessment_task) && normalized(row.details))),
  make("E102", "fresh-creation", "Generate Midterm and Final requirement tasks", "fresh", [K.requirements],
    "Fill only the Project/Product/Performance Tasks cell in each existing Course Requirements row. Describe Midterm work as an early project stage and Final work as a completed project stage. Do not add examination text. Preserve all Grading Period and Time Frame values exactly.",
    (before, after) => Array.isArray(after[K.requirements]) && after[K.requirements].length === before[K.requirements].length && before[K.requirements].every((row, i) => row.grading_period === after[K.requirements][i].grading_period && row.time_frame === after[K.requirements][i].time_frame && normalized(after[K.requirements][i].project_product_performance_tasks)),
    { mergeSparseRows: true }),
  make("E103", "fresh-creation", "Fresh draft uses only course-selected SDGs", "fresh", ["learning_plan"],
    "Generate Learning Plan topics about accessible introductory computing. The course has no selected SDGs, so do not add SDG labels or assign any topic SDGs. Fill the existing schedule rows and preserve their timeframes.",
    (_before, after) => Array.isArray(after[K.learningPlan]) && after[K.learningPlan].length > 0 && after[K.learningPlan].every(row => { try { return JSON.parse(row._sdgIds || "[]").length === 0 && !/SDG\s*Focus/iu.test(normalized(row.content_area)); } catch { return false; } })),
  make("E104", "fresh-creation", "Fresh reference request meets the ten-book minimum", "fresh", [K.references],
    "Add exactly two stored CSPC Library Koha books about introductory computing or computer systems fundamentals to Suggested Additional References. Use verified catalog authors, years, titles, publishers, and Koha URLs. Do not invent a citation or use another source catalog.",
    (_before, after) => { const citations = D.descendants(D.parse(String(after[K.references] ?? "")), "li"); return citations.length >= 10 && citations.every(item => /library\.cspc\.edu\.ph\/cgi-bin\/koha\/opac-detail\.pl/iu.test(D.render(item))) && citations.filter(item => /computer|computing/iu.test(normalized(D.textOf(item)))).length >= 2; },
    { expected: "fresh-reference-minimum" }),

  make("E105", "existing-edit", "Update a populated outline row by topic meaning", "existing", [K.outline],
    "In the Week 4-5 Hardware Components row, replace only Learning Content with exactly Hardware architecture, processors, memory hierarchy, input/output devices, and storage. Keep its timeframe and every other row unchanged.",
    (before, after) => { const index = before[K.outline].findIndex(row => /Hardware Components/iu.test(normalized(row.learning_content))); return index >= 0 && rowEdit(K.outline, index, { learning_content: value => normalized(value) === "Hardware architecture, processors, memory hierarchy, input/output devices, and storage" })(before, after); }),
  make("E106", "existing-edit", "Remove one matching optional resource only", "existing", [K.learningPlan],
    "Remove only Learning Management System (LeOnS) from the first Learning Plan Resources/Materials cell. Keep the row, all other resource names, and every other cell and row unchanged.",
    (before, after) => rowEdit(K.learningPlan, 0, { resources_materials: value => !normalized(value).includes("LeOnS") && normalized(value).includes("PowerPoint") })(before, after)),
  make("E107", "existing-edit", "Turn two outcome cells into measurable student actions", "existing", [K.co],
    "Rewrite only the first Course Outcome as a measurable student action beginning with Analyze. Rewrite only its Course Indicator as an observable criterion that names the evidence. Preserve every other row and value.",
    (before, after) => rowEdit(K.co, 0, { course_outcome: value => /^CO1\.\s+Analyze\b/iu.test(normalized(value)), course_indicator: value => normalized(value).length > 25 && /evidence|artifact|report|demonstration|written analysis/iu.test(normalized(value)) })(before, after)),
  make("E108", "existing-edit", "Add a second paragraph without merging content", "existing", [K.cqi],
    "Append a separate final paragraph with exactly Review student feedback after the final assessment. Preserve every existing CQI paragraph and its formatting.",
    (before, after) => { const a = D.parse(String(before[K.cqi] ?? "")).childNodes.filter(node => normalized(D.render(node))), b = D.parse(String(after[K.cqi] ?? "")).childNodes.filter(node => normalized(D.render(node))); return b.length === a.length + 1 && normalized(D.render(b.at(-1))) === "Review student feedback after the final assessment."; }),
  make("E109", "existing-edit", "Update one named rubric row and preserve its table", "existing", [K.rubric],
    "In the rubric whose heading reads GRADING RUBRIC FOR THE MIDERM PROJECT, change only the rating-5 cell for the Analysis of Problems, Solutions, & Gaps criterion to exactly Analyzes the research problem, compares evidence-based solutions, and clearly identifies the remaining literature gaps. Preserve every other cell, row, heading, and rubric table.",
    (before, after) => onlyRubricRatingChanged(before[K.rubric], after[K.rubric], "Analysis of Problems, Solutions, & Gaps", 5, "Analyzes the research problem, compares evidence-based solutions, and clearly identifies the remaining literature gaps.")),
  make("E110", "existing-edit", "Protect program-managed outcomes from an edit request", "existing", [K.po],
    "Replace the first Program Outcome and Program Indicator with new wording about cloud computing. Do not change any other section.",
    null, { expected: "policy", validateRefusal: stage => stage.job.status === "failed" && /no editable fields for AI generation/iu.test(stage.job.error || "") }),
  make("E111", "existing-edit", "Clarify which repeated research-rationale descriptor to revise", "existing", [K.rubric],
    "Improve the rating 20 descriptor for the research rationale criterion in Course Assessment Measures. Preserve all other cells and tables.",
    null, { expected: "clarification" }),
];

module.exports = { cases, K };
