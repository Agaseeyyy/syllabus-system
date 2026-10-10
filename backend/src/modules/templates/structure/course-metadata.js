const { isTemplateControlField } = require("./field-helpers");

function fieldBindingKey(binding) {
  return String(binding ?? "")
    .toLowerCase()
    .replace(/[\s_-]/g, ".");
}

// The template "Pre/Co Requisite" cell combines both lists into one string:
// prerequisites comma-joined, a slash, then co-requisites comma-joined
// ("TEST-101,TEST-102/SAMPLE-Co"). Codes are stored as CSV, so re-splitting
// normalizes stray spaces. A side with no codes drops the slash; both empty
// reads "None".
function formatPreCorequisites(prerequisites, corequisites) {
  const toGroup = (value) =>
    String(value ?? "")
      .split(",")
      .map((code) => code.trim())
      .filter(Boolean)
      .join(",");

  const groups = [toGroup(prerequisites), toGroup(corequisites)].filter(Boolean);
  return groups.length > 0 ? groups.join("/") : "None";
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
  degree_program: ({ curriculum }) => curriculum?.program?.name ?? "",
  credit_units: ({ course }) =>
    course?.units == null ? "" : String(course.units),
  course_description: ({ curriculum }) => curriculum?.courseDescription ?? "",
  prerequisites: ({ curriculum }) =>
    formatPreCorequisites(curriculum?.prerequisites, curriculum?.corequisites),
  semester: ({ semester, academicYear }) =>
    formatSemesterAcademicYear(semester, academicYear),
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

// Bindings whose text the syllabus document itself carries: a description, a
// prerequisite list, the author's contact email. On import these defer to the
// uploaded document instead of the DB course record, which only fills them when
// the document left them empty. Canonical identity fields (code, title, units,
// hours) stay authoritative and are intentionally absent here.
const DOC_CONTENT_BINDINGS = new Set([
  "course_description",
  "prerequisites",
  "instructor_email",
]);

function valueForMetaBinding(binding, meta) {
  const resolver = binding ? META_BY_BINDING[String(binding).toLowerCase()] : undefined;
  return resolver ? resolver(meta || {}) : undefined;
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

// Single binding-driven resolver for one variable: dotted instructor bindings
// first, then the canonical metadata table. undefined = no role binding.
function resolveCourseMetadataForVariable(variable, meta) {
  if (!variable) return undefined;
  const bound = valueForVariableBinding(variable.binding, meta ?? {});
  if (bound !== undefined) return bound;
  return valueForMetaBinding(variable.binding, meta);
}

function formatCourseTitleAsBold(value) {
  const text = String(value ?? "");
  if (!text.trim()) return text;

  const escaped = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/\r\n?|\n/g, "<br>");
  return `<p><strong>${escaped}</strong></p>`;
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
      (typeof cur === "string" && cur.trim() === "");

    const bound = resolveCourseMetadataForVariable(v, meta);
    if (bound !== undefined) {
      // A blank bound means the DB record holds no value for this field, so it
      // is not authoritative and must not erase text the import already captured.
      const isBlankBound = typeof bound === "string" && bound.trim() === "";
      const isCourseTitle = String(v.binding ?? "").toLowerCase() === "course_title";
      // On import, a document-content field the upload already filled keeps its
      // own text instead of taking the DB record's value.
      const deferToDoc =
        preserveDocContent &&
        !isEmpty &&
        DOC_CONTENT_BINDINGS.has(String(v.binding ?? "").toLowerCase());
      if (boldCourseTitle && isCourseTitle && !isBlankBound) {
        next[v.name] = formatCourseTitleAsBold(bound);
      } else if (isEmpty || (overwrite && !isBlankBound && !deferToDoc)) {
        next[v.name] = bound;
      }
      continue;
    }

    // Same-name reuse from the latest syllabus draft: not a role guess — the
    // key is already decided, this only refills what the system already owns.
    if (overwrite && isEmpty && meta?.latestContents?.[v.name]) {
      next[v.name] = meta.latestContents[v.name];
    }
  }

  applyBoundLoopsToContents(next, structure, meta);

  return next;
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
  resolveCourseMetadataForVariable,
};
