const { isTemplateControlField } = require("./field-helpers");

function fieldBindingKey(binding) {
  return String(binding ?? "")
    .toLowerCase()
    .replace(/[\s_-]/g, ".");
}

// Keep the prerequisite/co-requisite sides explicit. A missing side is NONE;
// when both lists are empty, render a single NONE.
function formatPreCorequisites(prerequisites, corequisites) {
  const toGroup = (value) =>
    String(value ?? "")
      .split(",")
      .map((code) => code.trim())
      .filter((code) => code && code.toUpperCase() !== "NONE")
      .join(", ");

  const prerequisiteCodes = toGroup(prerequisites);
  const corequisiteCodes = toGroup(corequisites);
  if (!prerequisiteCodes && !corequisiteCodes) return "NONE";
  return `${prerequisiteCodes || "NONE"}/${corequisiteCodes || "NONE"}`;
}

// The template "Semester, Academic Year" cell combines the term and the year
// into one rich-text string: "1<sup>st</sup> Semester, S/Y 2027-2028". The
// ordinal suffix is wrapped in <sup> because the field renders as rich text.
// A term with no ordinal ("Summer") and a missing year degrade instead of
// emitting a dangling comma or a stray "S/Y".
function formatSemesterAcademicYear(semester, academicYear) {
  const term = String(semester ?? "")
    .trim()
    .replace(
      /^(\d+)(st|nd|rd|th)\b/i,
      (_match, n, suffix) => `${n}<sup>${suffix.toLowerCase()}</sup>`,
    );
  const year = String(academicYear ?? "").trim();

  const parts = [];
  if (term) parts.push(term);
  if (year) parts.push(`S/Y ${year}`);
  return parts.join(", ");
}

// Canonical scalar bindings emitted by classification. The binding IS the role
// decision: metadata resolves only through this table. The name-pattern
// dictionaries that guessed roles from variable names were deleted in
// Phase 5 — an unbound metadata slot is a validator issue (missing_binding),
// never a fill-time guess.
const META_BY_BINDING = {
  course_title: ({ course }) => course?.title ?? "",
  course_code: ({ course }) => course?.courseCode ?? "",
  degree_program: ({ programCourse }) => programCourse?.program?.name ?? "",
  credit_units: ({ course }) =>
    course?.units == null ? "" : String(course.units),
  course_description: ({ programCourse }) => programCourse?.courseDescription ?? "",
  prerequisites: ({ programCourse }) =>
    formatPreCorequisites(programCourse?.prerequisites, programCourse?.corequisites),
  semester: ({ semester, academicYear }) =>
    formatSemesterAcademicYear(semester, academicYear),
  academic_year: ({ academicYear }) => academicYear ?? "",
  instructor_email: ({ programCourse }) =>
    (programCourse?.instructors ?? [])
      .map((i) => i?.email ?? "")
      .filter(Boolean)
      .join(", "),
  contact_hours_lec: ({ course }) => {
    const hours = (course?.classes ?? []).find(
      (c) => String(c?.type).toUpperCase() === "LECTURE",
    )?.hours;
    return hours == null ? "0" : String(hours);
  },
  contact_hours_lab: ({ course }) => {
    const hours = (course?.classes ?? []).find(
      (c) => String(c?.type).toUpperCase() === "LAB",
    )?.hours;
    return hours == null ? "0" : String(hours);
  },
};

// Description and contact email prefer uploaded wording. Other bound academic
// metadata comes from the course/placement records, even when those are empty.

// Credentials are stored as a plain list; commas belong to the rendering.
function instructorCredentials(instructor) {
  return String(instructor?.credentials ?? "")
    .split(/[\s,]+/)
    .filter(Boolean)
    .join(", ");
}

function instructorDisplayName(instructor) {
  const name = String(instructor?.name ?? "").trim();
  return [name, instructorCredentials(instructor)].filter(Boolean).join(", ");
}

// Signatories uppercase the name but keep the credential casing ("PhD", "MIT").
function instructorSignatoryName(instructor) {
  const name = String(instructor?.name ?? "").trim().toUpperCase();
  return [name, instructorCredentials(instructor)].filter(Boolean).join(", ");
}

function valueForMetaBinding(binding, meta) {
  const resolver = binding ? META_BY_BINDING[String(binding).toLowerCase()] : undefined;
  return resolver ? resolver(meta || {}) : undefined;
}

function valueForVariableBinding(binding, meta) {
  const key = fieldBindingKey(binding);
  const instructors = meta.course?.instructors ?? meta.programCourse?.instructors;

  if (!Array.isArray(instructors) || instructors.length === 0) {
    return ["course.instructors.names", "course.instructors.titles", "course.instructors.roles", "course.instructors.emails"].includes(key) ? "" : undefined;
  }

  if (key === "course.instructors.names") {
    return instructors.map(instructorDisplayName).filter(Boolean).join("\n");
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

// Single binding-driven resolver for one variable: dotted instructor bindings
// first, then the canonical metadata table. undefined = no role binding.
function resolveCourseMetadataForVariable(variable, meta) {
  if (!variable) return undefined;
  const bound = valueForVariableBinding(variable.binding, meta ?? {});
  if (bound !== undefined) return bound;
  return valueForMetaBinding(variable.binding, meta);
}

function formatMetadataParagraph(value, bold = false) {
  const text = String(value ?? "");
  if (!text.trim()) return text;

  const escaped = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/\r\n?|\n/g, "<br>");
  return bold ? `<p><strong>${escaped}</strong></p>` : `<p>${escaped}</p>`;
}

function applyCourseMetadataToContents(contents, structure, meta, options = {}) {
  const next = { ...contents };
  const overwrite = Boolean(options?.overwriteMetadata ?? options?.overwrite);
  const preserveDocContent = Boolean(options?.preserveDocumentContent);
  const boldCourseTitle = Boolean(options?.boldCourseTitle);

  for (const v of structure?.variables ?? []) {
    if (!(v.name in next)) {
      next[v.name] = "";
    }
  }

  for (const v of structure?.variables ?? []) {
    const cur = next[v.name];
    const isEmpty =
      cur === undefined ||
      cur === null ||
      (typeof cur === "string" && cur.replace(/<[^>]*>/g, "").replace(/&nbsp;|&#160;/gi, " ").trim() === "");

    if (options.seedPreparedBy && isEmpty && !v.locked && v.valueSource === "user" && v.binding === "sign_off" &&
      (v.source?.signatoryRole === "prepared" || v.name === "prepared_by")) {
      const instructors = meta?.programCourse?.instructors ?? meta?.course?.instructors ?? [];
      // One signatory block per instructor: bold uppercase name with
      // post-nominals, the stored position below it, and an empty paragraph
      // between blocks when more than one instructor is assigned.
      next[v.name] = instructors.filter(instructor => String(instructor.name ?? "").trim()).map(instructor =>
        formatMetadataParagraph(instructorSignatoryName(instructor), true) + formatMetadataParagraph(String(instructor.title ?? instructor.designation ?? "")),
      ).join("<p></p>");
      continue;
    }

    const bound = resolveCourseMetadataForVariable(v, meta);
    if (bound !== undefined) {
      const isBlankBound = typeof bound === "string" && bound.trim() === "";
      const isCourseTitle = String(v.binding ?? "").toLowerCase() === "course_title";
      // On import, a document-content field the upload already filled keeps its
      // own text instead of taking the DB record's value.
      const deferToDoc =
        preserveDocContent &&
        !isEmpty &&
        ["course_description", "instructor_email", "course.instructors.emails"].includes(String(v.binding ?? "").toLowerCase());
      // Repeated title cells share the metadata binding, but only the cover
      // paragraph receives the creation-time emphasis.
      if (boldCourseTitle && isCourseTitle && !Number.isInteger(v.source?.cellIndex) && !isBlankBound) {
        next[v.name] = formatMetadataParagraph(String(bound).toUpperCase(), true);
      } else if (isEmpty || (overwrite && !deferToDoc)) {
        next[v.name] = bound;
      }
      continue;
    }

    // Same-name reuse from the latest syllabus draft: not a role guess — the
    // key is already decided, this only refills what the system already owns.
    // Imports opt out: an uploaded document is the authority for authored
    // sections, so a prior draft must never backfill a field the model left
    // empty (that is how fabricated rubric/CQI text became a stored draft).
    if (overwrite && isEmpty && options.reuseLatestContents !== false && meta?.latestContents?.[v.name]) {
      next[v.name] = meta.latestContents[v.name];
    }
  }

  applyBoundLoopsToContents(next, structure, meta);

  return next;
}

function applyBoundLoopsToContents(contents, structure, meta) {
  for (const loop of structure?.loops ?? []) {
    if (loop?.binding !== "course.instructors") continue;

    const instructors = meta.course?.instructors ?? meta.programCourse?.instructors;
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
    return instructorDisplayName(instructor);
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
  resolveCourseMetadataForVariable,
};
