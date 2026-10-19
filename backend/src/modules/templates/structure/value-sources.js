const { AppError } = require("../../../shared/utils/AppError");
const { getChoiceCatalogKey, getGradingColumnRole, getRequirementColumnRole, getTemplateColumnDefaults, isEditableAutofillField } = require("@syllabus-system/shared");

const VALUE_SOURCES = new Set(["template", "program", "course", "grading", "calendar", "choice", "user"]);
const MANAGED_VALUE_SOURCES = new Set(["program", "course", "grading", "calendar"]);
const BINDING_SOURCES = {
  program_outcomes: "program", program_indicators: "program",
  program_chair_name: "program", program_chair_designation: "program",
  dean_name: "program", dean_designation: "program",
  grading_system: "grading", grading_computation: "grading", sdg_focus: "choice",
  course_title: "course", course_code: "course", degree_program: "course",
  credit_units: "course", course_description: "course", prerequisites: "course",
  contact_hours_lec: "course", contact_hours_lab: "course", semester: "course", academic_year: "course",
};

function isManagedField(field) {
  return MANAGED_VALUE_SOURCES.has(field?.valueSource);
}

function normalizeValueSources(structure, { suggestSources = false } = {}) {
  const normalize = (field, inheritedSource, isScalar = false) => {
    const role = field.semanticRole ?? field.semantic?.role;
    const roleSource = getTemplateColumnDefaults(role)?.valueSource ??
      (field.binding === "course_outcomes" ? "user" : undefined);
    const useConfiguredSource = field.semantic?.confirmed && ["template", "user"].includes(roleSource) &&
      ["template", "user"].includes(field.valueSource);
    const source = (useConfiguredSource ? field.valueSource : roleSource) ?? field.valueSource ?? inheritedSource ?? (suggestSources ? BINDING_SOURCES[field.binding] : undefined);
    if (source !== undefined && !VALUE_SOURCES.has(source)) {
      throw new AppError(`Invalid value source for '${field.name}'. Select a supported field source.`, 400);
    }
    if (source === "choice" && !isScalar) {
      throw new AppError("Selection lists can only fill scalar fields. Map this field as a variable.", 422);
    }
    if (source === undefined) return { ...field };
    const normalized = {
      ...field,
      valueSource: source,
      locked: (field.locked === true || !isEditableAutofillField({ ...field, valueSource: source })) &&
        (MANAGED_VALUE_SOURCES.has(source) || source === "template"),
    };
    if (source === "choice" && !field.choiceCatalogKey?.trim()) {
      normalized.choiceCatalogKey = getChoiceCatalogKey(field) ?? undefined;
    }
    if (source === "choice" && !normalized.choiceFallbackSource) {
      normalized.choiceFallbackSource = field.locked ? "template" : "user";
    }
    return normalized;
  };
  return {
    ...structure,
    variables: (structure.variables ?? []).map((field) => normalize(
      field.valueSource === "calendar" ? { ...field, valueSource: "user", locked: false } : field,
      undefined, true,
    )),
    loops: (structure.loops ?? []).map((loop) => {
      // Older saved mappings can omit the analysis layout flag. A single
      // source row shared with institutional columns is an aggregate matrix,
      // not a prototype to repeat for each selected program outcome.
      const fields = loop.fields ?? [];
      if (!loop.outcomeLayout && loop.templateRows?.length === 1 &&
        (loop.source?.rowSpan === undefined || loop.source.rowSpan === 1) &&
        !loop.protectedColIndices?.length &&
        fields.some(field => field.binding === "program_outcomes" ||
          (field.semanticRole ?? field.semantic?.role) === "program_outcome") &&
        fields.some(field => ["core_value", "institutional_learning_outcome", "program_educational_objective"]
          .includes(field.semanticRole ?? field.semantic?.role))) {
        loop = { ...loop, outcomeLayout: "stacked_cell" };
      }
      // Schedule sources are valid only inside a semantically mapped requirements table.
      // A repeated word such as "timeframe" is not evidence of that table's purpose.
      if (loop.binding !== "course_requirements") {
        loop = {
          ...loop,
          ...(loop.valueSource === "calendar" ? { valueSource: "user", locked: false } : {}),
          fields: (loop.fields ?? []).map(field => field.valueSource === "calendar" ||
            (loop.valueSource === "calendar" && !field.valueSource) || getRequirementColumnRole(field)
            ? { ...field, valueSource: "user", locked: false,
              binding: getRequirementColumnRole(field) ? "user_input" : field.binding }
            : field),
        };
        delete loop.requirementRowBindings;
      }
      if (loop.binding === "course_requirements" && (loop.fields ?? []).some(field =>
        ["period", "timeframe"].includes(getRequirementColumnRole(field)))) {
        const fields = (loop.fields ?? []).map(field => {
          const role = getRequirementColumnRole(field);
          const managed = role === "period" || role === "timeframe";
          return normalize({ ...field,
            binding: role ? `requirement_${role}` : field.binding,
            valueSource: managed ? "calendar" : role === "tasks" || field.valueSource === "calendar" ? "user" : field.valueSource ?? "user",
          }, undefined, true);
        });
        const rows = loop.templateRows ?? loop.exampleRows;
        return { ...loop, valueSource: "calendar", fields,
          requirementRowBindings: rows ? rows.map((row, index) => loop.requirementRowBindings?.[index] ?? null) : loop.requirementRowBindings,
        };
      }
      const normalized = normalize(loop);
      const hasDescriptions = (loop.fields ?? []).some(field => getGradingColumnRole(field) === "description");
      return { ...normalized, fields: (loop.fields ?? []).map((field) => {
        if (normalized.valueSource !== "grading") return normalize(field, undefined, true);
        let role = getGradingColumnRole(field);
        // A separately mapped description column owns assessment descriptions.
        // This depends on saved roles, not on the spelling of either header.
        if (role === "criteria" && hasDescriptions) {
          role = "category";
          field = { ...field, binding: "grading_category",
            ...(field.semanticRole ? { semanticRole: "grading_category" } : {}),
            ...(field.semantic ? { semantic: { ...field.semantic, role: "grading_category", confirmed: false } } : {}),
          };
        }
        const managed = role === "percentage" || role === "category";
        return normalize({ ...field, valueSource: managed ? "grading" : "user" }, undefined, true);
      }) };
    }),
  };
}

function getTemplateReadiness(structure) {
  const variables = structure?.variables ?? [];
  const loops = structure?.loops ?? [];
  const hasManagedFields = [...variables, ...loops, ...loops.flatMap((loop) => loop.fields ?? [])].some(isManagedField);
  const missingBindings = [];
  for (const loop of loops.filter(loop => loop.valueSource === "calendar")) {
    const rows = loop.templateRows ?? loop.exampleRows ?? [];
    const fields = loop.fields ?? [];
    if (!loop.source?.tableBlockId || !rows.length || !fields.some(field => getRequirementColumnRole(field) === "period") ||
      rows.some((row, index) => !(loop.requirementRowBindings?.[index]))) {
      missingBindings.push("course_requirements");
    }
  }
  for (const loop of loops.filter(loop => loop.binding === "grading_system" && loop.valueSource === "grading")) {
    const rows = loop.templateRows ?? loop.exampleRows ?? [];
    const percentageFields = (loop.fields ?? []).filter(field => getGradingColumnRole(field) === "percentage");
    if (!loop.source?.tableBlockId || !rows.length || rows.some((row, index) => {
      const binding = loop.gradingRowBindings?.[index];
      return percentageFields.length > 0 && !binding;
    })) missingBindings.push("grading_system");
  }
  for (const field of variables.filter(field => field.binding === "grading_computation" && field.valueSource === "grading")) {
    const template = field.gradingTemplate ?? "";
    if (!field.source?.blockId || !/\{\{grading\.(classStanding|examination|project)(Percent)?\}\}/.test(template) ||
      /\{\{grading\.(?!(?:classStanding|examination|project)(?:Percent)?\}\})/.test(template)) missingBindings.push("grading_computation");
  }
  return { ready: !hasManagedFields || missingBindings.length === 0, hasManagedFields, missingBindings };
}

function assertTemplateReady(structure) {
  const readiness = getTemplateReadiness(structure);
  if (!readiness.ready) {
    throw new AppError(`Review the managed table rows and formula mappings before activating this template. Missing: ${readiness.missingBindings.join(", ")}.`, 422);
  }
}

module.exports = { isManagedField, normalizeValueSources, getTemplateReadiness, assertTemplateReady };
