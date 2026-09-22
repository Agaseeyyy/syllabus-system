const CONTROL_FIELD_PREFIX = "show_";

function stripHtml(value) {
  if (typeof value !== "string") return value;
  // Block boundaries survive as newlines: the analysis seed carries the
  // DOCX's multi-paragraph cells (<p>a</p><p>b</p>) and the fill lane renders
  // "\n" as a line break. Deleting the tags without a separator merges the
  // lines ("Compliance1. Stakeholder…").
  return value
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|li|blockquote|h[1-6])>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/\n+$/, "");
}

const SAMPLE_VALUES = {
  coursecode: "IT 4113",
  coursetitle: "Capstone Project and Research 1",
  coursename: "Capstone Project and Research 1",
  course: "Capstone Project and Research 1",
  coursedescription:
    "This course introduces the fundamental concepts of computing systems, hardware, software, and problem solving.",
  instructor: "Dr. Jane Doe",
  instructorname: "Dr. Jane Doe",
  faculty: "Dr. Jane Doe",
  facultyname: "Dr. Jane Doe",
  teacher: "Dr. Jane Doe",
  semester: "1st Semester",
  term: "Term 1",
  academicyear: "2025-2026",
  schoolyear: "2025-2026",
  yearlevel: "1st Year",
  program: "Bachelor of Science in Computer Science",
  programname: "Bachelor of Science in Computer Science",
  college: "College of Computer Studies",
  university: "University of Example",
  institution: "University of Example",
  curriculum: "BSCS Curriculum (2025)",
  curriculumframework: "BSCS Curriculum (2025)",
  units: "3",
  creditunits: "3",
  lecturehours: "2",
  labhours: "1",
  prereq: "None",
  preq: "None",
  email: "sample@example.com",
};

function normalizeKey(name) {
  return String(name ?? "")
    .toLowerCase()
    .replace(/[_\s-]/g, "");
}

function readableName(name) {
  return String(name ?? "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_\s-]+/g, " ")
    .trim();
}

function sampleTextForField(name, label, index = 0) {
  const key = normalizeKey(name);
  if (SAMPLE_VALUES[key]) return SAMPLE_VALUES[key];

  // Heuristic keyword matching for standard syllabus fields
  if (/course.*title|coursetitle|course_name|coursename/i.test(key)) {
    return "Capstone Project and Research 1";
  }
  if (/course.*code|coursecode/i.test(key)) {
    return "IT 4113";
  }
  if (/course.*desc|coursedescription/i.test(key)) {
    return "This course guides students in the development of a capstone project, encompassing research, design, implementation, testing, and documentation of a computing solution addressing real-world problems.";
  }
  if (/course.*outcome|courseoutcome|co[s]?\b/i.test(key)) {
    return "CO1: Demonstrate understanding of full-stack web concepts.\nCO2: Build and deploy server-side architectures.\nCO3: Integrate relational database schemas.";
  }
  if (/programoutcome/i.test(key)) {
    return `PO${index + 1}: Sample Program Outcome ${index + 1} – Demonstrates competence in computing and professional practice.`;
  }
  if (/programindicator/i.test(key)) {
    return `PI ${index + 1}: Sample performance indicator ${index + 1} aligned with PO${index + 1}.`;
  }
  if (/courseassessmentmeasures|course_assessment/i.test(key)) {
    // Rich placeholder: demonstrates that instructors can author any number of
    // rubric tables here; tables render as real nested tables in exports.
    return "<p>Assessment tasks, weights and rubrics for this course:</p><table><tbody><tr><td><p>Assessment Task</p></td><td><p>Weight</p></td><td><p>Schedule</p></td></tr><tr><td><p>Pre-oral defense</p></td><td><p>30%</p></td><td><p>Week 10</p></td></tr><tr><td><p>Final oral defense</p></td><td><p>40%</p></td><td><p>Week 18</p></td></tr><tr><td><p>Project output and documentation</p></td><td><p>30%</p></td><td><p>Week 19</p></td></tr></tbody></table>";
  }
  if (/program|degreeprogram/i.test(key)) {
    return "Bachelor of Science in Information Technology";
  }
  if (/credit|unit/i.test(key)) {
    return "3.0";
  }
  if (/contact.*hour|lec.*lab|hours/i.test(key)) {
    return "Lec: 2 hrs/week  Lab: 3 hrs/week";
  }
  if (/prereq|pre.*req|coreq|co.*req/i.test(key)) {
    return "ITEC 211 (Object-Oriented Programming)";
  }
  if (/consultation/i.test(key)) {
    return "Wed & Fri (10:00 AM – 11:30 AM)";
  }
  if (/email/i.test(key)) {
    return "faculty@cspc.edu.ph";
  }
  if (/instructor|faculty|teacher|professor|preparedby|reviewedby|approvedby/i.test(key)) {
    return "Engr. John Doe, M.Eng.";
  }
  if (/semester|schoolyear|academic.*year/i.test(key)) {
    return "2nd Semester S/Y 2025 – 2026";
  }
  if (/sdg/i.test(key)) {
    return "SDG 4: Quality Education, SDG 9: Industry, Innovation, and Infrastructure";
  }
  if (/course.*resource|instructional.*tool|resource/i.test(key)) {
    return "1. Online Learning Management System (LMS)\n2. Official Course Discord / MS Teams Workspace\n3. Modern Web IDE (VS Code, WebStorm)\n4. Cloud Development Environment and Sandbox";
  }
  if (/classroom.*polic|course.*polic|polic/i.test(key)) {
    return "1. Regular attendance and active participation in class discussions are expected.\n2. All programming assignments and projects must adhere to academic integrity guidelines.\n3. Late submissions are subject to daily deductions unless accompanied by official excuse.\n4. Consultations are available during scheduled faculty office hours.";
  }
  if (/suggested.*ref|reference|textbook|reading/i.test(key)) {
    return "1. Haverbeke, M. (2024). Eloquent JavaScript: A Modern Introduction to Programming (4th ed.). No Starch Press.\n2. Simpson, K. (2022). You Don't Know JS Yet: Get Started (2nd ed.). O'Reilly Media.\n3. Mozilla Developer Network (MDN) Web Docs: Modern JavaScript Reference Guide.";
  }
  if (/continuous.*quality|cqi/i.test(key)) {
    return "1. Regular evaluation of student performance metrics across midterm and final assessment tasks.\n2. Faculty peer reviews and student feedback sessions conducted at mid-semester.\n3. Alignment reviews with industry standards and computing advisory council recommendations.";
  }
  if (key === "week" || key.includes("weeknumber") || key === "duration") {
    return `Week ${index + 1}`;
  }
  if (
    key.includes("date") ||
    key.includes("deadline") ||
    key.includes("calendar")
  ) {
    return `2025-06-${String((index % 28) + 1).padStart(2, "0")}`;
  }
  // Grading-system tables: without these the fallback copies the field label
  // ("Criteria" / "Percentage") into every row, which renders as a table of
  // meaningless repeated headers.
  if (/criteri/i.test(key)) {
    const criteria = [
      "Class Standing (Quizzes, Assignments, Participation)",
      "Examination (Midterm and Finals)",
      "Project / Output",
    ];
    return criteria[index % criteria.length];
  }
  if (/percent/i.test(key)) {
    return "30%";
  }

  const cleanLabel = String(label ?? readableName(name))
    .replace(/^[A-Z0-9IVXLCDM]+[.)]\s*/i, "")
    .trim();
  // No index suffix: appending " 2"/" 3" reads as duplicated numbering inside table cells
  return cleanLabel;
}

function buildSampleLoopRows(loop, lockedValue, defaultValue) {
  const lockedItems = Array.isArray(lockedValue)
    ? lockedValue
    : Array.isArray(defaultValue)
      ? defaultValue
      : [];
  const isSingleRow = loop.rendering?.rowMode === "single";
  const minRows = Math.max(Number(loop.minRows) || 1, 1);
  const maxRows = Number.isFinite(Number(loop.maxRows))
    ? Number(loop.maxRows)
    : Infinity;

  // Detect a 4-col matrix table (Constructive Alignment Matrix or any PO/CO matrix)
  // Detected by: protectedColIndices contains [0, 2] AND fields target cols 1 and 3.
  // Fallback for round-trips that dropped protectedColIndices: a loop with EXACTLY
  // two fields on cols 1 & 3 is the label/data/label/data matrix signature.
  // (Loops like learning_plan also touch cols 1 & 3 but have 5+ fields.)
  const protectedCols = Array.isArray(loop.protectedColIndices) ? loop.protectedColIndices : [];
  const fieldCols = new Set((loop.fields ?? []).map((f) => Number.isInteger(f.cellIndex) ? f.cellIndex : -1));
  const hasMatrixCols = fieldCols.has(1) && fieldCols.has(3);
  const protectedLooksMatrix = protectedCols.length === 2 && protectedCols.includes(0) && protectedCols.includes(2);
  const isMatrixTable = hasMatrixCols &&
    (protectedLooksMatrix || (protectedCols.length === 0 && (loop.fields ?? []).length === 2));

  let count = isSingleRow ? 1 : Math.max(minRows, lockedItems.length, 2);
  // Split halves carry source.rowSpan (12); unsplit matrices span the full 24 rows
  const rowSpan = Number(loop.source?.rowSpan) || 0;
  const matrixTarget = rowSpan > 0 ? rowSpan : 24;
  if (isMatrixTable) count = Math.max(count, matrixTarget);
  if (Number.isFinite(maxRows)) count = Math.min(count, maxRows);
  if (isMatrixTable && count < matrixTarget) count = matrixTarget;
  count = Math.max(count, 1);

  const outcomePrefix = String(loop.source?.outcomePrefix || "PO");
  const courseLevel = outcomePrefix === "CO";

  const rows = [];
  for (let index = 0; index < count; index += 1) {
    let lockedRow = lockedItems[index];
    if (isMatrixTable) {
      // Never duplicate the first row — always generate fresh per-index
      if (!lockedRow) lockedRow = {};
    } else {
      lockedRow = lockedRow ?? lockedItems[0] ?? {};
    }
    const row = {};
    for (const field of loop.fields ?? []) {
      if (String(field.name ?? "").startsWith(CONTROL_FIELD_PREFIX)) continue;
      const value = lockedRow[field.name];
      if (typeof value === "string" && value.trim() !== "") {
        // Analysis seeds every loop column's default with the DOCX's HTML so a
        // later Fixed toggle renders rich text with no reload. Editable columns
        // must not show those marks: their text is sample content and the
        // builder reapplies alignment from the DOCX at render time.
        row[field.name] = field.locked ? value : stripHtml(value);
      } else if (isMatrixTable) {
        // Unsplit matrices carry both halves: rows 0-11 = Program block, 12-23 = Course block.
        // Split loops (rowSpan set) generate their single half via prefixes.
        const col = Number.isInteger(field.cellIndex) ? field.cellIndex : -1;
        const isIndicatorCol = col === 3;
        const legacySecondHalf = rowSpan === 0 && index >= 12;
        const n = legacySecondHalf ? index - 11 : index + 1;
        const ocP = rowSpan > 0 ? outcomePrefix : legacySecondHalf ? "CO" : "PO";
        const courseText = rowSpan > 0 ? courseLevel : legacySecondHalf;
        row[field.name] = isIndicatorCol
          ? ocP === "CO"
            ? `CI ${n}: Sample Course Indicator ${n} aligned with CO${n}.`
            : `PI ${n}: Sample Program Indicator ${n} that measures attainment of PO${n}.`
          : `${ocP} ${n}: Sample ${ocP === "CO" ? "Course Outcome" : "Program Outcome"} ${n} – Demonstrates ${courseText ? "attainment of course-level competencies" : "competency in the field"}.`;
      } else {
        row[field.name] = sampleTextForField(field.name, field.label, index);
      }
    }
    if (Array.isArray(lockedRow.children) && lockedRow.children.length > 0) {
      row.children = lockedRow.children;
    }
    rows.push(row);
  }
  return rows;
}


function buildSampleContents(structure, lockedFields = {}, defaultFields = {}) {
  const contents = {};
  const allVars = [
    ...(structure?.variables ?? []),
    ...(Array.isArray(structure?.lockedFields) ? structure.lockedFields : []),
  ];
  for (const variable of allVars) {
    if (!variable?.name) continue;
    const lockedVal =
      typeof lockedFields === "object" && lockedFields !== null
        ? lockedFields[variable.name]
        : undefined;
    const defaultVal =
      typeof defaultFields === "object" && defaultFields !== null
        ? defaultFields[variable.name]
        : undefined;
    const directVal = variable.value ?? variable.defaultValue;
    const value =
      typeof lockedVal === "string" && lockedVal.trim() !== ""
        ? lockedVal
        : typeof defaultVal === "string" && defaultVal.trim() !== ""
          ? defaultVal
          : typeof directVal === "string" && directVal.trim() !== ""
            ? directVal
            : null;

    // lockedVal is the user's explicit fixed content. defaultVal is the
    // analyze-time seed, which carries the DOCX's HTML for every variable so a
    // later Fixed toggle renders rich text with no reload; an editable field is
    // sample content, so its tags are stripped and the builder reapplies
    // alignment from the DOCX at render time.
    const fromDefault = lockedVal === undefined || lockedVal === null || String(lockedVal).trim() === "";
    contents[variable.name] =
      value !== null
        ? fromDefault && !variable.locked
          ? stripHtml(value)
          : value
        : sampleTextForField(variable.name, variable.label);
  }
  for (const loop of structure?.loops ?? []) {
    contents[loop.name] = buildSampleLoopRows(
      loop,
      lockedFields?.[loop.name],
      defaultFields?.[loop.name],
    );
  }
  return contents;
}

module.exports = {
  buildSampleContents,
};
