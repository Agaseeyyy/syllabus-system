const { randomUUID } = require("node:crypto");
const { TEMPLATE_SECTION_ROLES, TEMPLATE_COLUMN_ROLES, getGradingColumnRole, getTemplateColumnDefaults, TemplateStructureSchema } = require("@syllabus-system/shared");
const { AppError } = require("../../../shared/utils/AppError");

const SECTION_BINDINGS = {
  course_outline: "course_outline", learning_plan: "learning_plan", course_outcomes: "course_outcomes",
  program_outcomes: "program_outcomes", program_indicators: "program_indicators",
  constructive_alignment: "alignment", grading_system: "grading_system",
  grading_computation: "grading_system", references: "references",
  course_requirements: "course_requirements", cqi_measures: "cqi_measures",
};

// Analysis supplies semantic roles; unknown meanings require configuration.
function suggestSectionRole(entry) {
  if (TEMPLATE_SECTION_ROLES.includes(entry.semanticRole)) return entry.semanticRole;
  if (SECTION_BINDINGS[entry.binding]) return SECTION_BINDINGS[entry.binding];
  return "generic";
}

function suggestColumnRole(field, sectionRole) {
  if (TEMPLATE_COLUMN_ROLES.includes(field.semanticRole)) return compatibleColumnRole(field.semanticRole, sectionRole);
  if (field.binding === "program_outcomes") return "program_outcome";
  if (field.binding === "program_indicators") return "program_indicator";
  if (field.binding === "course_outcomes") return "course_outcome";
  if (TEMPLATE_COLUMN_ROLES.includes(field.binding)) return compatibleColumnRole(field.binding, sectionRole);
  if (sectionRole === "grading_system") {
    const role = getGradingColumnRole(field);
    return role ? `grading_${role}` : "generic";
  }
  return "generic";
}

function compatibleColumnRole(role, sectionRole) {
  if ((role.startsWith("grading_") && sectionRole !== "grading_system") ||
      (role.startsWith("requirement_") && sectionRole !== "course_requirements")) return "generic";
  return role;
}

function invalidLearningPlanColumnRoles(loop) {
  const role = loop.semanticRole ?? loop.semantic?.role ?? suggestSectionRole(loop);
  if (role !== "learning_plan") return [];
  return ["week_range", "learning_content"].filter(requiredRole =>
    (loop.fields ?? []).filter(field =>
      (field.semanticRole ?? field.semantic?.role ?? suggestColumnRole(field, role)) === requiredRole,
    ).length !== 1,
  );
}

function sameAnchor(entry, previous) {
  if (entry.semantic?.id && previous.semantic?.id) return entry.semantic.id === previous.semantic.id;
  if (entry.source?.tableBlockId && previous.source?.tableBlockId) {
    return entry.source.tableBlockId === previous.source.tableBlockId &&
      entry.source.templateRowIndex === previous.source.templateRowIndex;
  }
  return entry.name === previous.name &&
    JSON.stringify(entry.source ?? null) === JSON.stringify(previous.source ?? null) &&
    JSON.stringify((entry.fields ?? []).map(field => [field.name, field.cellIndex])) ===
      JSON.stringify((previous.fields ?? []).map(field => [field.name, field.cellIndex]));
}

function withSemanticMappings(structure, previousStructure) {
  const mapEntry = (entry, previousEntries) => {
    const matches = (previousEntries ?? []).filter(previous => sameAnchor(entry, previous));
    const previous = matches.length === 1 ? matches[0] : undefined;
    const suggestedRole = suggestSectionRole(entry);
    const semantic = entry.semantic ?? (previous?.semantic?.confirmed ? previous.semantic : {
      id: previous?.semantic?.id ?? randomUUID(), role: suggestedRole,
      confirmed: Boolean(previous?.semantic?.confirmed && previous.semantic.role === suggestedRole),
    });
    const rest = { ...entry };
    delete rest.semanticRole;
    return {
      ...rest, semantic,
      ...(previous?.topicSdgFieldId !== undefined && entry.topicSdgFieldId === undefined
        ? { topicSdgFieldId: previous.topicSdgFieldId } : {}),
      ...(Array.isArray(entry.fields) ? {
        fields: entry.fields.map(field => {
          const candidates = (previous?.fields ?? []).filter(candidate => field.semantic?.id
            ? candidate.semantic?.id === field.semantic.id
            : field.cellIndex !== undefined ? candidate.cellIndex === field.cellIndex : candidate.name === field.name);
          const previousField = candidates.length === 1 ? candidates[0] : undefined;
          const fieldRest = { ...field };
          delete fieldRest.semanticRole;
          const suggestedColumnRole = suggestColumnRole(field, semantic.role);
          const proposedRole = field.semanticRole ?? field.semantic?.role ?? field.binding ?? suggestedColumnRole;
          const automaticRole = field.semantic && !field.semantic.confirmed
            ? compatibleColumnRole(proposedRole, semantic.role) : null;
          const incompatibleSuggestion = !field.semantic?.confirmed && compatibleColumnRole(proposedRole, semantic.role) !== proposedRole;
          if (incompatibleSuggestion) Object.assign(fieldRest, { binding: "user_input", valueSource: "user", locked: false });
          const role = automaticRole ?? field.semanticRole ?? field.semantic?.role ?? suggestedColumnRole;
          const priorMapping = field.semantic ?? previousField?.semantic;
          const changedRole = priorMapping?.role !== role;
          const mappingDefaults = getTemplateColumnDefaults(role);
          const useConfiguredSource = priorMapping?.confirmed && !changedRole &&
            ["template", "user"].includes(mappingDefaults?.valueSource) &&
            ["template", "user"].includes(field.valueSource);
          const locked = mappingDefaults?.valueSource === "program"
            ? field.locked === true && !changedRole
            : useConfiguredSource ? field.valueSource === "template" : mappingDefaults?.locked ?? field.locked;
          return {
            ...fieldRest,
            ...(mappingDefaults ? { binding: mappingDefaults.binding, valueSource: useConfiguredSource ? field.valueSource : mappingDefaults.valueSource, locked } : {}),
            semantic: {
              id: priorMapping?.id ?? randomUUID(),
              role,
              confirmed: Boolean(priorMapping?.confirmed && !changedRole),
            },
          };
        }),
      } : {}),
    };
  };
  return {
    ...structure,
    variables: (structure.variables ?? []).map(entry => mapEntry(entry, previousStructure?.variables)),
    loops: (structure.loops ?? []).map(entry => mapEntry(entry, previousStructure?.loops)),
  };
}

function confirmSemanticMappings(structure) {
  const validation = TemplateStructureSchema.safeParse(structure);
  if (!validation.success) {
    throw new AppError(`Invalid template mapping: ${validation.error.issues.map(issue => `${issue.path.join(".")}: ${issue.message}`).join("; ")}. Review configuration before saving.`, 422);
  }
  const mapped = withSemanticMappings(structure);
  const ids = new Set();
  const confirm = (entry, roles) => {
    if (entry.referencePurpose && (entry.resourceContent === "tools" ||
      entry.semantic.role !== "references" && !["references", "mixed"].includes(entry.resourceContent))) {
      throw new AppError(`Reference purpose is not applicable to '${entry.label || entry.name}'. Map its reference region before saving.`, 422);
    }
    if (!roles.includes(entry.semantic.role) || ids.has(entry.semantic.id)) {
      throw new AppError(`Invalid or duplicate mapping for '${entry.label || entry.name}'. Review its template mapping.`, 422);
    }
    ids.add(entry.semantic.id);
    return { ...entry, semantic: { ...entry.semantic, confirmed: true } };
  };
  return {
    ...mapped,
    variables: mapped.variables.map(entry => confirm(entry, TEMPLATE_SECTION_ROLES)),
    loops: mapped.loops.map(entry => {
      const loop = confirm(entry, TEMPLATE_SECTION_ROLES);
      const fields = loop.fields.map(field => {
        const mappedField = confirm(field, TEMPLATE_COLUMN_ROLES);
        const role = mappedField.semantic.role;
        const policyRole = role.startsWith("grading_") || role.startsWith("requirement_");
        if ((role.startsWith("grading_") && loop.semantic.role !== "grading_system") ||
            (role.startsWith("requirement_") && loop.semantic.role !== "course_requirements")) {
          throw new AppError(`The '${field.label || field.name}' mapping does not match '${loop.label || loop.name}'. Choose the table purpose first, then its column roles.`, 422);
        }
        const oldPolicy = String(field.binding).startsWith("grading_") || String(field.binding).startsWith("requirement_");
        const source = getTemplateColumnDefaults(role);
        return {
          ...mappedField,
          binding: role === "generic" ? oldPolicy ? "user_input" : field.binding :
            (source?.binding ?? role),
          ...(source ? { valueSource: mappedField.valueSource, locked: mappedField.locked } : !policyRole && ["calendar", "grading"].includes(field.valueSource)
            ? { valueSource: "user", locked: false } : {}),
        };
      });
      if (loop.semantic.role === "learning_plan") {
        for (const role of invalidLearningPlanColumnRoles({ ...loop, fields })) {
          throw new AppError(`Map exactly one '${role === "week_range" ? "Week range" : "Learning content"}' column in '${loop.label || loop.name}' before saving.`, 422);
        }
      }
      const role = loop.semantic.role;
      const topicField = role === "learning_plan" ? fields.find(field => field.semantic.role === "learning_content") : undefined;
      if (topicField && loop.topicSdgFieldId != null && loop.topicSdgFieldId !== topicField.semantic.id) {
        throw new AppError(`The topic SDG target in '${loop.label || loop.name}' no longer matches its Learning content column. Review the column mapping before saving.`, 422);
      }
      const binding = Object.entries(SECTION_BINDINGS).find(([key, value]) => value === role && key !== "grading_computation")?.[0];
      const rows = loop.templateRows ?? loop.exampleRows ?? [];
      return { ...loop, fields,
        topicSdgFieldId: topicField?.semantic.id ?? null,
        binding: binding ?? (role === "generic" ? "user_input" : loop.binding),
        ...(role === "grading_system" ? { gradingRowBindings: rows.map((row, index) => loop.gradingRowBindings?.[index] ?? null) } : {}),
        ...(role === "course_requirements" ? { requirementRowBindings: rows.map((row, index) => loop.requirementRowBindings?.[index] ?? null) } : {}),
        ...(!["grading_system", "course_requirements"].includes(role) && ["calendar", "grading"].includes(loop.valueSource)
          ? { valueSource: "user" } : {}),
      };
    }),
  };
}

// Additional-reference views do not own the weekly source registry. Require
// explicit, confirmed configuration on EVERY reference region; names and sample
// wording must never silently change a stored template's membership rules.
function allowsIndependentWeeklySources(structure) {
  const entries = [...(structure?.variables ?? []), ...(structure?.loops ?? [])].filter(entry =>
    entry.resourceContent !== "tools" && (entry.semantic?.role === "references" || ["references", "mixed"].includes(entry.resourceContent)));
  return entries.length > 0 && entries.every(entry => entry.semantic?.confirmed === true && entry.referencePurpose === "additional");
}

module.exports = { withSemanticMappings, confirmSemanticMappings, invalidLearningPlanColumnRoles, allowsIndependentWeeklySources };
