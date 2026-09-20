const { isTemplateControlField } = require("./field-helpers");
const { logBindingFallback } = require("../analysis/bindings");

// Context words the analyzer sometimes prepends to a field name (e.g.
// "syllabus_title" vs "course_title"). Stripping them yields the core token
// the COURSE_META_PATTERNS were written against, so auto-binding stays stable
// across the analyzer's non-deterministic naming.
const CONTEXT_PREFIXES = [
  "syllabus",
  "course",
  "subject",
  "template",
  "document",
  "doc",
];

function normalizedMetaKey(name) {
  return String(name ?? "")
    .toLowerCase()
    .replace(/[\s_-]/g, "");
}

// Expand a variable name into candidate keys: the full name plus variants with
// each context prefix removed once (e.g. syllabus_title -> title, course_title).
function expandAliasKeys(name) {
  const key = normalizedMetaKey(name);
  const candidates = new Set([key]);
  for (const prefix of CONTEXT_PREFIXES) {
    if (key.startsWith(prefix) && key.length > prefix.length) {
      candidates.add(key.slice(prefix.length));
    }
  }
  return candidates;
}

function fieldBindingKey(binding) {
  return String(binding ?? "")
    .toLowerCase()
    .replace(/[\s_-]/g, ".");
}

// Canonical scalar bindings emitted by classification. The binding IS the role
// decision, so these resolve metadata directly; the name-pattern table below
// only serves unbound/legacy variables and logs every hit as a fallback.
const META_BY_BINDING = {
  course_title: ({ course }) => course?.title ?? "",
  course_code: ({ course }) => course?.courseCode ?? "",
  credit_units: ({ course }) =>
    course?.units == null ? "" : String(course.units),
  course_description: ({ curriculum }) => curriculum?.courseDescription ?? "",
  prerequisites: ({ curriculum }) => curriculum?.prerequisites ?? "",
  semester: ({ semester }) => semester ?? "",
  academic_year: ({ academicYear }) => academicYear ?? "",
  instructor_email: ({ curriculum }) =>
    (curriculum?.instructors ?? [])
      .map((i) => i?.email ?? "")
      .filter(Boolean)
      .join(", "),
  contact_hours_lec: ({ course }) => {
    const hours = (course?.classes ?? []).find(
      (c) => String(c?.type).toUpperCase() === "LECTURE",
    )?.hours;
    return hours == null ? undefined : String(hours);
  },
  contact_hours_lab: ({ course }) => {
    const hours = (course?.classes ?? []).find(
      (c) => String(c?.type).toUpperCase() === "LAB",
    )?.hours;
    return hours == null ? undefined : String(hours);
  },
};

function valueForMetaBinding(binding, meta) {
  const resolver = binding ? META_BY_BINDING[String(binding).toLowerCase()] : undefined;
  return resolver ? resolver(meta || {}) : undefined;
}

const COURSE_META_PATTERNS = [
  {
    exact: ["title", "coursename", "coursetitle", "nameofcourse", "subject", "subjecttitle", "coursesubject"],
    match: (key) => key.includes("course") && key.includes("title"),
    get: ({ course }) => course?.title ?? "",
  },
  {
    exact: ["coursecode", "code", "subjectcode", "catalognumber", "coursesnumber"],
    match: (key) => key.includes("course") && key.includes("code"),
    get: ({ course }) => course?.courseCode ?? "",
  },
  {
    exact: ["units", "lecunits", "creditunits", "numberofunits", "courseunits"],
    match: (key) => key.endsWith("units") || (key.includes("credit") && key.includes("unit")),
    get: ({ course }) => (course?.units == null ? "" : String(course.units)),
  },
  {
    exact: ["description", "coursedescription", "courseabstract", "overview", "courseoverview"],
    match: (key) => key.includes("course") && key.includes("description"),
    get: ({ curriculum }) => curriculum?.courseDescription ?? "",
  },
  {
    exact: ["semester"],
    get: ({ semester }) => semester ?? "",
  },
  {
    exact: ["semesteracademicyear", "semesterandacademicyear", "semesteray", "semester_ay"],
    get: ({ semester, academicYear }) => {
      const sem = semester ?? "";
      const ay = academicYear ?? "";
      return [sem, ay].filter(Boolean).join(" ").trim();
    },
  },
  {
    exact: ["semestersy"],
    get: ({ semester, academicYear }) => {
      const short = semester === "1st Semester" ? "1st" : "2nd";
      return `${short} Semester S/Y ${academicYear ?? ""}`.trim();
    },
  },
  {
    exact: ["academicyear", "schoolyear", "schyear"],
    get: ({ academicYear }) => academicYear ?? "",
  },
  {
    exact: ["yearlevel", "gradelevel", "studentyear", "yearlvl"],
    get: ({ yearLevel }) => yearLevel == null ? "" : String(yearLevel),
  },
  {
    exact: ["program", "programs", "programname", "degreeprogram", "courseprogram"],
    match: (key) => key.includes("program") && key.includes("name"),
    get: ({ curriculum }) => curriculum?.program?.name ?? "",
  },
  {
    exact: ["prerequisites", "prerequisite", "prereq", "prereqs", "prerequisitecorequisite", "prerequisitesandcorequisites", "precocorequisite", "precocorequisites", "precoreq", "prereqandcoreq"],
    match: (key) => key.includes("requisit") || key.includes("prereq") || key.includes("precoreq") || key.includes("preco") || key.includes("preandco"),
    get: ({ curriculum }) => curriculum?.prerequisites ?? "",
  },
  {
    exact: ["instructoremail", "instructoremails", "instructoremailaddress", "instructoremailaddresses", "instructorsemail", "instructorsemails", "facultyemail", "email", "emailaddress", "emailaddresses"],
    match: (key) => key.includes("email"),
    get: ({ curriculum }) => {
      const instructors = curriculum?.instructors ?? [];
      return instructors.map((i) => i?.email ?? "").filter(Boolean).join(", ");
    },
  },
  {
    exact: ["contacthours", "contacthoursforleclab", "contacthourslecandlab", "hours"],
    match: (key) => key.includes("contact") && key.includes("hour"),
    get: ({ course }) => {
      const classes = course?.classes ?? [];
      if (!Array.isArray(classes) || classes.length === 0) return undefined;
      const lec = classes.find((c) => String(c?.type).toUpperCase() === "LECTURE")?.hours;
      const lab = classes.find((c) => String(c?.type).toUpperCase() === "LAB")?.hours;
      if (lec != null || lab != null) {
        return `Lec: ${lec ?? 0}, Lab: ${lab ?? 0}`;
      }
      return undefined;
    },
  },
];

function isCourseMetadataVariable(v, meta) {
  if (!v || !v.name) return false;
  if (v.binding && v.binding !== "user_input" && v.binding !== "unbound") return true;
  const inferred = inferCourseMetadataByVariableName(v.name, meta || {});
  return inferred !== undefined;
}

function inferCourseMetadataByVariableName(name, meta) {
  const candidates = expandAliasKeys(name);
  for (const pattern of COURSE_META_PATTERNS) {
    const matched = [...candidates].some(
      (key) =>
        pattern.exact.includes(key) || (pattern.match && pattern.match(key)),
    );
    if (matched) return pattern.get(meta || {});
  }
  return undefined;
}

function buildExactCourseMetadataValues({
  course,
  academicYear,
  semester,
  yearLevel,
  curriculum,
}) {
  const unitsStr =
    course.units === undefined || course.units === null
      ? ""
      : String(course.units);
  const yearLevelStr =
    yearLevel === undefined || yearLevel === null ? "" : String(yearLevel);

  const semesterShort = semester === "1st Semester" ? "1st" : "2nd";
  const semesterSy = `${semesterShort} Semester S/Y ${academicYear ?? ""}`.trim();
  const semesterAy = `${semester ?? ""} ${academicYear ?? ""}`.trim();
  const prereqs = curriculum?.prerequisites ?? "";
  const instructors = curriculum?.instructors ?? [];
  const instructorEmails = instructors
    .map((i) => i?.email ?? "")
    .filter(Boolean)
    .join(", ");

  const values = {
    course_title: course.title ?? "",
    courseTitle: course.title ?? "",
    title: course.title ?? "",
    syllabus_title: course.title ?? "",
    subject_title: course.title ?? "",
    course_code: course.courseCode ?? "",
    courseCode: course.courseCode ?? "",
    code: course.courseCode ?? "",
    course_description: curriculum?.courseDescription ?? "",
    courseDescription: curriculum?.courseDescription ?? "",
    description: curriculum?.courseDescription ?? "",
    units: unitsStr,
    semester: semester ?? "",
    semester_sy: semesterSy,
    semester_academic_year: `${semester ?? ""} ${academicYear ?? ""}`.trim(),
    semester_and_academic_year: `${semester ?? ""} ${academicYear ?? ""}`.trim(),
    academic_year: academicYear ?? "",
    academicYear: academicYear ?? "",
    year_level: yearLevelStr,
    yearLevel: yearLevelStr,
    program_name: curriculum?.program?.name ?? "",
    programName: curriculum?.program?.name ?? "",
    degree_program: curriculum?.program?.name ?? "",
  };

  if (semesterAy) values.semester_ay = semesterAy;
  if (prereqs) values.pre_co_requisites = prereqs;
  if (instructorEmails) values.instructor_email_address = instructorEmails;

  return values;
}

function applyCourseMetadataToContents(contents, structure, meta, options = {}) {
  const next = { ...contents };
  const overwrite = Boolean(options?.overwriteMetadata ?? options?.overwrite);

  for (const v of structure?.variables ?? []) {
    if (!(v.name in next)) {
      next[v.name] = "";
    }
  }

  const exactValues = buildExactCourseMetadataValues(meta || {});

  for (const v of structure?.variables ?? []) {
    const cur = next[v.name];
    const isEmpty =
      cur === undefined ||
      cur === null ||
      (typeof cur === "string" && cur.trim() === "");

    // 1. Explicit variable binding (e.g. course.instructors.*)
    const bound = valueForVariableBinding(v.binding, meta);
    if (bound !== undefined) {
      if (isEmpty || overwrite) {
        next[v.name] = bound;
      }
      continue;
    }

    // 1b. Canonical metadata binding from classification (the role decision).
    const metaBound = valueForMetaBinding(v.binding, meta);
    if (metaBound !== undefined) {
      if (isEmpty || overwrite) {
        next[v.name] = metaBound;
      }
      continue;
    }

    // 2. Exact match in exactValues dictionary
    if (v.name in exactValues && exactValues[v.name] !== undefined) {
      logBindingFallback({ slot: v.name, fallbackUsed: "course_metadata_exact_name" });
      if (isEmpty || overwrite) {
        if (exactValues[v.name] !== "" || isEmpty) {
          next[v.name] = exactValues[v.name];
        }
      }
      if (!isEmpty && !overwrite) continue;
    }

    // 3. Pattern-inferred metadata (dynamic aliases, regex matchers, case-insensitive)
    const inferred = inferCourseMetadataByVariableName(v.name, meta || {});
    if (inferred !== undefined) {
      logBindingFallback({ slot: v.name, fallbackUsed: "course_metadata_name_pattern" });
      if (isEmpty || overwrite) {
        if (inferred !== "" || isEmpty) {
          next[v.name] = inferred;
        } else if (overwrite && meta?.latestContents?.[v.name]) {
          next[v.name] = meta.latestContents[v.name];
        }
      }
      continue;
    }

    // 4. Fallback from latest syllabus contents for recognized metadata fields
    if (overwrite && isEmpty && meta?.latestContents?.[v.name]) {
      next[v.name] = meta.latestContents[v.name];
    }
  }

  applyBoundLoopsToContents(next, structure, meta);

  return next;
}

function valueForVariableBinding(binding, meta) {
  const key = fieldBindingKey(binding);
  const instructors = meta.course?.instructors ?? meta.curriculum?.instructors;

  if (!Array.isArray(instructors) || instructors.length === 0) {
    return undefined;
  }

  if (key === "course.instructors.names") {
    return instructors.map((instructor) => instructor.name ?? "").filter(Boolean).join("\n");
  }

  if (key === "course.instructors.titles" || key === "course.instructors.roles") {
    return instructors
      .map((instructor) => instructor.title ?? instructor.designation ?? "")
      .filter(Boolean)
      .join("\n");
  }

  if (key === "course.instructors.emails") {
    return instructors.map((instructor) => instructor.email ?? "").filter(Boolean).join("\n");
  }

  return undefined;
}

function applyBoundLoopsToContents(contents, structure, meta) {
  for (const loop of structure?.loops ?? []) {
    if (loop?.binding !== "course.instructors") continue;

    const instructors = meta.course?.instructors ?? meta.curriculum?.instructors;
    if (!Array.isArray(instructors) || instructors.length === 0) continue;

    const existingRows = Array.isArray(contents[loop.name])
      ? contents[loop.name]
      : [];

    contents[loop.name] = instructors.map((instructor, index) => {
      const existing = existingRows[index] ?? {};
      const row = { ...existing };

      for (const field of loop.fields ?? []) {
        if (!field?.name || isTemplateControlField(field.name)) continue;

        const boundValue = instructorValueForBinding(instructor, field.binding);
        if (boundValue === undefined) {
          row[field.name] ??= "";
        } else {
          row[field.name] = boundValue;
        }
      }

      return row;
    });
  }
}

function instructorValueForBinding(instructor, binding) {
  const key = fieldBindingKey(binding);
  if (key === "instructor.name" || key === "user.name") {
    return instructor.name ?? "";
  }
  if (key === "instructor.email" || key === "user.email") {
    return instructor.email ?? "";
  }
  if (key === "instructor.title" || key === "instructor.designation") {
    return instructor.title ?? instructor.designation ?? "";
  }
  return undefined;
}

module.exports = {
  applyCourseMetadataToContents,
  buildExactCourseMetadataValues,
  inferCourseMetadataByVariableName,
};
