const CONTROL_FIELD_PREFIX = "show_";

const SAMPLE_VALUES = {
  coursecode: "CSPC 101",
  coursetitle: "Introduction to Computing",
  coursename: "Introduction to Computing",
  course: "Introduction to Computing",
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
    return "Web Systems and Technologies";
  }
  if (/course.*code|coursecode/i.test(key)) {
    return "ITEC 321";
  }
  if (/course.*desc|coursedescription/i.test(key)) {
    return "This course provides a comprehensive dive into building data-driven, full-stack web applications, server architecture, templating, and relational database management.";
  }
  if (/course.*outcome|courseoutcome|co[s]?\b/i.test(key)) {
    return "CO1: Demonstrate understanding of full-stack web concepts.\nCO2: Build and deploy server-side architectures.\nCO3: Integrate relational database schemas.";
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

  const cleanLabel = String(label ?? readableName(name))
    .replace(/^[A-Z0-9IVXLCDM]+[\.\)]\s*/i, "")
    .trim();
  return index > 0 ? `${cleanLabel} ${index + 1}` : cleanLabel;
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

  let count = isSingleRow ? 1 : Math.max(minRows, lockedItems.length, 2);
  if (Number.isFinite(maxRows)) count = Math.min(count, maxRows);
  count = Math.max(count, 1);

  const rows = [];
  for (let index = 0; index < count; index += 1) {
    const lockedRow = lockedItems[index] ?? lockedItems[0] ?? {};
    const row = {};
    for (const field of loop.fields ?? []) {
      if (String(field.name ?? "").startsWith(CONTROL_FIELD_PREFIX)) continue;
      const value = lockedRow[field.name];
      row[field.name] =
        typeof value === "string" && value.trim() !== ""
          ? value
          : sampleTextForField(field.name, field.label, index);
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
  for (const variable of structure?.variables ?? []) {
    const lockedVal = lockedFields?.[variable.name];
    const defaultVal = defaultFields?.[variable.name];
    const value =
      typeof lockedVal === "string" && lockedVal.trim() !== ""
        ? lockedVal
        : typeof defaultVal === "string" && defaultVal.trim() !== ""
          ? defaultVal
          : null;

    contents[variable.name] =
      value !== null
        ? value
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
