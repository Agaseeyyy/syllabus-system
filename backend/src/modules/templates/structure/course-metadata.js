const { isTemplateControlField } = require("./field-helpers");

function normalizedMetaKey(name) {
  return String(name ?? "")
    .toLowerCase()
    .replace(/[\s_-]/g, "");
}

function fieldBindingKey(binding) {
  return String(binding ?? "")
    .toLowerCase()
    .replace(/[\s_-]/g, ".");
}

function inferCourseMetadataByVariableName(name, meta) {
  const key = normalizedMetaKey(name);
  const { course, academicYear, semester, yearLevel, curriculum } = meta;

  const titleMatch =
    key === "title" ||
    key === "coursename" ||
    key === "coursetitle" ||
    key === "nameofcourse" ||
    key === "subject" ||
    key === "subjecttitle" ||
    key === "coursesubject" ||
    (key.includes("course") && key.includes("title"));
  if (titleMatch) return course.title ?? "";

  const codeMatch =
    key === "coursecode" ||
    key === "code" ||
    key === "subjectcode" ||
    key === "catalognumber" ||
    key === "coursesnumber" ||
    (key.includes("course") && key.includes("code"));
  if (codeMatch) return course.courseCode ?? "";

  const unitsMatch =
    key === "units" ||
    key === "lecunits" ||
    key === "creditunits" ||
    key === "numberofunits" ||
    key === "courseunits" ||
    key.endsWith("units") ||
    (key.includes("credit") && key.includes("unit"));
  if (unitsMatch)
    return course.units === undefined || course.units === null
      ? ""
      : String(course.units);

  const descMatch =
    key === "description" ||
    key === "coursedescription" ||
    key === "courseabstract" ||
    key === "overview" ||
    key === "courseoverview" ||
    (key.includes("course") && key.includes("description"));
  if (descMatch) return meta.curriculum?.courseDescription ?? "";

  if (key === "semester") return semester ?? "";

  if (key === "semestersy") {
    const short = semester === "1st Semester" ? "1st" : "2nd";
    return `${short} Semester ${academicYear ?? ""}`.trim();
  }

  if (key === "academicyear" || key === "schoolyear" || key === "schyear")
    return academicYear ?? "";

  if (
    key === "yearlevel" ||
    key === "gradelevel" ||
    key === "studentyear" ||
    key === "yearlvl"
  )
    return yearLevel === undefined || yearLevel === null
      ? ""
      : String(yearLevel);

  const programMatch =
    key === "program" ||
    key === "programs" ||
    key === "programname" ||
    key === "degreeprogram" ||
    key === "courseprogram" ||
    (key.includes("program") && key.includes("name"));
  if (programMatch) {
    return curriculum?.program?.name ?? "";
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
  const semesterSy = `${semesterShort} Semester ${academicYear ?? ""}`.trim();

  return {
    course_title: course.title ?? "",
    courseTitle: course.title ?? "",
    title: course.title ?? "",
    course_code: course.courseCode ?? "",
    courseCode: course.courseCode ?? "",
    code: course.courseCode ?? "",
    course_description: curriculum?.courseDescription ?? "",
    courseDescription: curriculum?.courseDescription ?? "",
    description: curriculum?.courseDescription ?? "",
    units: unitsStr,
    semester: semester ?? "",
    semester_sy: semesterSy,
    academic_year: academicYear ?? "",
    academicYear: academicYear ?? "",
    year_level: yearLevelStr,
    yearLevel: yearLevelStr,
    program_name: curriculum?.program?.name ?? "",
    programName: curriculum?.program?.name ?? "",
  };
}

function applyCourseMetadataToContents(contents, structure, meta) {
  const next = { ...contents };

  for (const v of structure?.variables ?? []) {
    if (!(v.name in next)) {
      next[v.name] = "";
    }
  }

  const exactValues = buildExactCourseMetadataValues(meta);
  for (const [key, value] of Object.entries(exactValues)) {
    if (key in next) {
      next[key] = value;
    }
  }

  for (const v of structure?.variables ?? []) {
    const cur = next[v.name];
    const isEmpty =
      cur === undefined ||
      cur === null ||
      (typeof cur === "string" && cur.trim() === "");
    const bound = valueForVariableBinding(v.binding, meta);
    if (bound !== undefined) {
      next[v.name] = bound;
      continue;
    }

    if (!isEmpty) continue;

    const inferred = inferCourseMetadataByVariableName(v.name, meta);
    if (inferred !== undefined) {
      next[v.name] = inferred;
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
};
