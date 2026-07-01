const fs = require("fs");
const PizZip = require("pizzip");
const { AppError } = require("./app-error.utils");
const { extractText } = require("./docx-semantic-extractor");

function normalizedMetaKey(name) {
  return String(name ?? "")
    .toLowerCase()
    .replace(/[\s_-]/g, "");
}

function isTemplateControlField(name) {
  return String(name ?? "").startsWith("show_");
}

function getEditableContentFields(fields = []) {
  return fields.filter(
    (field) => !field.locked && !isTemplateControlField(field.name),
  );
}

function fieldBindingKey(binding) {
  return String(binding ?? "")
    .toLowerCase()
    .replace(/[\s_-]/g, ".");
}

/**
 * Map template variable names (often locked placeholders) to course / syllabus values.
 * Uses normalized matching so uploads like "Course Title" or "lec_units" still fill.
 */
function inferCourseMetadataByVariableName(name, meta) {
  const key = normalizedMetaKey(name);
  const { course, academicYear, semester, yearLevel } = meta;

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
  if (descMatch) return course.courseDescription ?? "";

  if (key === "semester") return semester ?? "";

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
    const programs = course.programs ?? [];
    return programs.map((p) => p.name).join(", ");
  }

  return undefined;
}

function buildExactCourseMetadataValues({
  course,
  academicYear,
  semester,
  yearLevel,
}) {
  const unitsStr =
    course.units === undefined || course.units === null
      ? ""
      : String(course.units);
  const yearLevelStr =
    yearLevel === undefined || yearLevel === null ? "" : String(yearLevel);

  return {
    course_title: course.title ?? "",
    courseTitle: course.title ?? "",
    title: course.title ?? "",
    course_code: course.courseCode ?? "",
    courseCode: course.courseCode ?? "",
    code: course.courseCode ?? "",
    course_description: course.courseDescription ?? "",
    courseDescription: course.courseDescription ?? "",
    description: course.courseDescription ?? "",
    units: unitsStr,
    semester: semester ?? "",
    academic_year: academicYear ?? "",
    academicYear: academicYear ?? "",
    year_level: yearLevelStr,
    yearLevel: yearLevelStr,
    program_name:
      course.programs?.map((program) => program.name).join(", ") ?? "",
    programName:
      course.programs?.map((program) => program.name).join(", ") ?? "",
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
  const instructors = meta.course?.instructors;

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

    const instructors = meta.course?.instructors;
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

/**
 * Initializes syllabus content with empty values based on the template structure.
 * Returns an object with keys for each variable and loop field, all set to empty strings or empty arrays.
 */
function initializeSyllabusContent(structure) {
  const buildContent = {};
  const variables = structure.variables || [];
  const loops = structure.loops || [];

  // Include locked variables so course metadata can populate docx placeholders (title, units, …).
  variables.forEach((v) => {
    buildContent[v.name] = "";
  });

  loops.forEach((loop) => {
    const editableFields = getEditableContentFields(loop.fields || []);

    if (editableFields.length === 0) {
      buildContent[loop.name] = [];
      return;
    }

    const emptyItem = {};
    editableFields.forEach((field) => {
      emptyItem[field.name] = "";
    });

    buildContent[loop.name] = [emptyItem];
  });

  return buildContent;
}

function isPlainObject(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function reconcileExtractedStructureWithLockedFields(
  structure,
  lockedFieldsRaw,
) {
  if (!structure || typeof structure !== "object" || Array.isArray(structure)) {
    return {
      structure,
      lockedFields: isPlainObject(lockedFieldsRaw)
        ? { ...lockedFieldsRaw }
        : {},
    };
  }

  const lockedFields = isPlainObject(lockedFieldsRaw)
    ? { ...lockedFieldsRaw }
    : {};

  const merged = JSON.parse(JSON.stringify(structure));
  const variables = merged.variables ?? [];
  const loops = merged.loops ?? [];

  const variableNames = new Set(variables.map((v) => v?.name).filter(Boolean));

  const loopFieldNamesByLoop = new Map();
  for (const loop of loops) {
    if (!loop?.name) continue;
    const names = new Set(
      (loop.fields ?? []).map((f) => f?.name).filter(Boolean),
    );
    loopFieldNamesByLoop.set(loop.name, names);
  }

  const pruned = {};

  for (const v of variables) {
    const key = v?.name;
    if (!key || !variableNames.has(key)) continue;
    const raw = lockedFields[key];
    if (typeof raw === "string") {
      v.locked = true;
      pruned[key] = raw;
    }
  }

  for (const loop of loops) {
    const loopName = loop?.name;
    if (!loopName) continue;
    const allowed = loopFieldNamesByLoop.get(loopName);
    if (!allowed?.size) continue;

    const rawLoop = lockedFields[loopName];
    const rows = Array.isArray(rawLoop) ? rawLoop : [];

    const sanitized = [];
    for (const row of rows) {
      if (!row || typeof row !== "object" || Array.isArray(row)) continue;
      const next = {};
      for (const fname of allowed) {
        if (Object.prototype.hasOwnProperty.call(row, fname)) {
          next[fname] = row[fname];
        }
      }
      if (Object.keys(next).length > 0) {
        sanitized.push(next);
      }
    }

    const fields = loop.fields ?? [];
    for (const field of fields) {
      const fname = field?.name;
      if (!fname) continue;
      field.locked = sanitized.some((row) =>
        Object.prototype.hasOwnProperty.call(row, fname),
      );
    }

    if (sanitized.length > 0) {
      pruned[loopName] = sanitized;
    }
  }

  return { structure: merged, lockedFields: pruned };
}

function normalizeStructureFieldKey(name) {
  return String(name ?? "")
    .toLowerCase()
    .replace(/_/g, "");
}

function formatProgramOutcomesMultiline(selectedProgramOutcomes) {
  if (
    !Array.isArray(selectedProgramOutcomes) ||
    selectedProgramOutcomes.length === 0
  ) {
    return "";
  }

  return selectedProgramOutcomes
    .map((po) => {
      if (typeof po === "string") return po.trim();
      if (!po || typeof po !== "object") return "";
      const id = po.id ?? po.code ?? po.name ?? "";
      const body = po.description ?? po.label ?? "";
      if (id && body) return `${id}: ${body}`;
      return String(id || body).trim();
    })
    .filter(Boolean)
    .join("\n");
}

/**
 * Fills the editable PO column on loops that expose a PO field (e.g. curriculum_framework).
 * One matrix row, newline-separated PO lines — avoids pagination for “list of selected POs”.
 */
function prefillSelectedProgramOutcomesInContents(
  contents,
  structure,
  selectedProgramOutcomes,
) {
  const lines = formatProgramOutcomesMultiline(selectedProgramOutcomes);
  if (!lines) return contents;

  const next = { ...contents };

  for (const loop of structure.loops ?? []) {
    const editable = (loop.fields ?? []).filter((f) => !f.locked);
    const poField = editable.find(
      (f) => normalizeStructureFieldKey(f.name) === "po",
    );
    if (!poField) continue;

    const emptyRow = {};
    editable.forEach((f) => {
      emptyRow[f.name] = "";
    });
    emptyRow[poField.name] = lines;
    next[loop.name] = [emptyRow];
  }

  return next;
}

/**
 * Extracts {variables} and {#loops} from a DOCX file.
 * Returns: { variables: string[], loops: { name: string, fields: string[] }[] }
 */
async function extractTemplateStructure(filePath) {
  const content = fs.readFileSync(filePath, "binary");
  const zip = new PizZip(content);
  // Re-read raw XML to extract tags reliably
  const xmlContent = zip.files["word/document.xml"].asText();
  const fullText = extractText(xmlContent);

  const loopSpans = extractLoopSpans(fullText);
  const topLevelLoops = loopSpans.filter((loop) => !loop.parentName);

  // Extract fields inside outer loops. Nested condition names are row fields,
  // not separate template sections.
  const loops = [];
  for (const loop of topLevelLoops) {
    const fields = new Set();

    for (const nested of loopSpans) {
      if (nested.parentName === loop.name) {
        fields.add(nested.name);
      }
    }

    const innerContent = fullText.slice(loop.startTagEnd, loop.endTagStart);
    const fieldRegex = /\{([\w]+)\}/g;
    let fieldMatch;
    while ((fieldMatch = fieldRegex.exec(innerContent)) !== null) {
      fields.add(fieldMatch[1]);
    }

    loops.push({ name: loop.name, fields: Array.from(fields) });
  }

  // Extract top-level variables (exclude loop tags)
  const allTagRegex = /\{([\w]+)\}/g;
  const allTags = new Set();
  let tagMatch;
  while ((tagMatch = allTagRegex.exec(fullText)) !== null) {
    allTags.add(tagMatch[1]);
  }

  const loopNames = new Set(loopSpans.map((loop) => loop.name));
  const loopFieldNames = new Set(loops.flatMap((l) => l.fields));
  const variableNames = Array.from(allTags).filter(
    (tag) => !loopNames.has(tag) && !loopFieldNames.has(tag),
  );

  // Return enriched structure — all fields start as unlocked (admin configures later)
  return {
    variables: variableNames.map((name) => ({ name, locked: false })),
    loops: loops.map((loop) => ({
      name: loop.name,
      fields: loop.fields.map((name) => ({ name, locked: false })),
    })),
  };
}

function extractLoopSpans(text) {
  const tagRegex = /\{([#/])([\w]+)\}/g;
  const stack = [];
  const spans = [];
  let match;

  while ((match = tagRegex.exec(text)) !== null) {
    const [, marker, name] = match;

    if (marker === "#") {
      stack.push({
        name,
        parentName: stack.at(-1)?.name,
        startTagStart: match.index,
        startTagEnd: tagRegex.lastIndex,
      });
      continue;
    }

    const openIndex = stack.findLastIndex((item) => item.name === name);
    if (openIndex === -1) continue;

    const [open] = stack.splice(openIndex, 1);
    spans.push({
      ...open,
      endTagStart: match.index,
      endTagEnd: tagRegex.lastIndex,
    });
  }

  return spans.sort((a, b) => a.startTagStart - b.startTagStart);
}

/**
 * Validates that user-provided data matches the template structure.
 * Throws a descriptive Error on the first validation failure.
 */
function validateTemplateData(structure, data) {
  if (!structure) {
    console.warn(
      "[template.utils] No structure on template — skipping validation.",
    );
    return;
  }

  // Only validate fields the instructor is responsible for (unlocked ones)
  const editableVars = (structure.variables ?? []).filter((v) => !v.locked);
  for (const variable of editableVars) {
    if (data[variable.name] === undefined || data[variable.name] === null) {
      throw new AppError(`Missing required variable: ${variable.name}`, 400);
    }
  }

  for (const loop of structure.loops ?? []) {
    const editableFields = getEditableContentFields(loop.fields ?? []);

    // If every field in the loop is locked, the loop can come entirely from lockedFields.
    if (editableFields.length === 0) {
      continue;
    }

    if (!Array.isArray(data[loop.name])) {
      throw new AppError(
        `Field '${loop.name}' should be an array for loop processing`,
        400,
      );
    }

    data[loop.name].forEach((item, index) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        throw new AppError(
          `Loop '${loop.name}' item at index ${index} must be an object`,
          400,
        );
      }

      for (const field of editableFields) {
        if (item[field.name] === undefined || item[field.name] === null) {
          throw new AppError(
            `Missing required field '${field.name}' in loop '${loop.name}' at index ${index}`,
            400,
          );
        }
      }
    });
  }
}

module.exports = {
  initializeSyllabusContent,
  extractTemplateStructure,
  validateTemplateData,
  isTemplateControlField,
  prefillSelectedProgramOutcomesInContents,
  applyCourseMetadataToContents,
  reconcileExtractedStructureWithLockedFields,
};
