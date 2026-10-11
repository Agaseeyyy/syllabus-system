const { AppError } = require("../../../shared/utils/AppError");
const { getChoiceCatalogKey, getGradingColumnRole, getGradingRowBinding } = require("@syllabus-system/shared");

const VALUE_SOURCES = new Set(["template", "program", "course", "grading", "choice", "user"]);
const MANAGED_VALUE_SOURCES = new Set(["program", "course", "grading"]);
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
    const source = field.valueSource ?? inheritedSource ?? (suggestSources ? BINDING_SOURCES[field.binding] : undefined);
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
      locked: MANAGED_VALUE_SOURCES.has(source) || source === "template",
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
    variables: (structure.variables ?? []).map((field) => normalize(field, undefined, true)),
    loops: (structure.loops ?? []).map((loop) => {
      const normalized = normalize(loop);
      const hasDescriptions = (loop.fields ?? []).some(field => getGradingColumnRole(field) === "description");
      return { ...normalized, fields: (loop.fields ?? []).map((field) => {
        if (normalized.valueSource !== "grading") return normalize(field, undefined, true);
        const role = getGradingColumnRole(field);
        const managed = role === "percentage" || role === "category" || role === "criteria" && hasDescriptions && field.binding !== "grading_criteria";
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
  for (const loop of loops.filter(loop => loop.binding === "grading_system" && loop.valueSource === "grading")) {
    const rows = loop.templateRows ?? loop.exampleRows ?? [];
    const percentageFields = (loop.fields ?? []).filter(field => getGradingColumnRole(field) === "percentage");
    if (!loop.source?.tableBlockId || !rows.length || rows.some((row, index) => {
      const binding = loop.gradingRowBindings?.[index] ?? getGradingRowBinding(row, loop.fields);
      return percentageFields.some(field => /\d/.test(String(row[field.name] ?? ""))) && !binding;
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
    throw new AppError(`Review the grading rows and formula weight placeholders before activating this template. Missing: ${readiness.missingBindings.join(", ")}.`, 422);
  }
}

module.exports = { isManagedField, normalizeValueSources, getTemplateReadiness, assertTemplateReady };
