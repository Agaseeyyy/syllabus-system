const { AppError } = require("../../shared/utils/AppError");
const { getChoiceCatalogKey, getGradingColumnRole, GRADING_ROW_LABELS, formatGradingCriteria, createGradingComputationTemplate, fillGradingComputationTemplate } = require("@syllabus-system/shared");
const { applyCourseMetadataToContents, normalizeValueSources } = require("../templates");
const { getRequirementColumnRole, isEditableAutofillField } = require("@syllabus-system/shared");
const { COURSE_SDG_SELECTION, COURSE_SDG_MAPPING, readSdgMapping, formatSdgLabel } = require("@syllabus-system/shared");
const { getCourseSdgIds, resolveTopicSdgs } = require("../sdg");

const MANAGED_SOURCES = new Set(["program", "course", "grading", "calendar", "choice"]);

function hasManagedFields(structure) {
  return (structure?.variables ?? []).some(field => MANAGED_SOURCES.has(field.valueSource)) ||
    (structure?.loops ?? []).some(loop => MANAGED_SOURCES.has(loop.valueSource) ||
      (loop.fields ?? []).some(field => MANAGED_SOURCES.has(field.valueSource)));
}

function escapeHtml(text) {
  return String(text ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

function renderLines(lines, richText, boldFirstLine = false) {
  return richText ? lines.map((line, index) => {
    const escaped = escapeHtml(line);
    return `<p>${boldFirstLine && index === 0 ? `<strong>${escaped}</strong>` : escaped}</p>`;
  }).join("") : lines.join("\n");
}

function renderProgramEntries(entries) {
  return entries.map(entry => `<p><strong>${escapeHtml(entry.id)}:</strong> ${escapeHtml(entry.text)}</p>`).join("");
}

function selectedOutcomeValues(outcomes, selectedIds, issues) {
  const byId = new Map(outcomes.map(outcome => [outcome.id, outcome]));
  const selected = [];
  for (const id of [...new Set(selectedIds)]) {
    const outcome = byId.get(id);
    if (!outcome) { issues.push(`Selected outcome ${id} is no longer in this program's catalog.`); continue; }
    selected.push({
      ...outcome, catalogId: outcome.id, catalogCode: outcome.code, id: `PO${selected.length + 1}`,
      indicators: outcome.indicators.map((indicator, index) => ({
        ...indicator, catalogId: indicator.id, catalogCode: indicator.code,
        id: outcome.indicators.length === 1 ? `PI${selected.length + 1}` : `PI${selected.length + 1}.${index + 1}`,
      })),
    });
  }
  return selected;
}

function canOverrideAutofill(field) {
  // Program outcomes and indicators are curriculum-owned identities, not
  // instructor prose: a forged cell there must never survive a refresh. Every
  // other editable autofill field keeps the authored override, locked or not.
  return !["program_outcomes", "program_indicators"].includes(field?.binding) &&
    isEditableAutofillField(field ?? {});
}

function applySnapshot(contents, structure, snapshot, previousSnapshot = snapshot, importedRowIdentities = {}, { restoreTemplateValues = false } = {}) {
  const next = { ...contents };
  for (const [name, managedValue] of Object.entries(snapshot?.managedValues ?? {})) {
    if (!Array.isArray(managedValue)) {
      const field = structure.variables?.find(field => field.name === name);
      const hasOverride = canOverrideAutofill(field) && previousSnapshot &&
        Object.hasOwn(contents, name) && contents[name] !== previousSnapshot.managedValues?.[name];
      if (!hasOverride) next[name] = managedValue;
      continue;
    }
    const loop = (structure.loops ?? []).find(entry => entry.name === name);
    if (!loop) continue;
    const rows = Array.isArray(contents?.[name]) ? contents[name] : [];
    const oldIds = previousSnapshot?.rowIdentities?.[name] ?? importedRowIdentities[name] ?? [];
    const newIds = (snapshot.rowIdentities?.[name] ?? []).slice(0, managedValue.length);
    const isPolicyTable = loop.binding === "grading_system" || loop.valueSource === "calendar";
    if (!isPolicyTable && previousSnapshot === null && rows.some((row, index) =>
      (newIds.includes("stacked") ? oldIds[index] !== "stacked" :
        !oldIds[index] || oldIds.filter(id => id === oldIds[index]).length > 1) && (loop.fields ?? []).some(field =>
      !field.locked && !Object.hasOwn(managedValue[0] ?? {}, field.name) && String(row?.[field.name] ?? "").trim()))) {
      throw new AppError(`Review PO row associations for ${name} before copying legacy authored content.`, 409);
    }
    next[name] = managedValue.map((managedRow, index) => {
      const previousIndex = loop.binding === "grading_system"
        ? index : newIds[index] && oldIds.length ? oldIds.indexOf(newIds[index]) : index;
      const previousRow = newIds.length === 1 && newIds[0] === "stacked" && rows.length > 0
        ? Object.fromEntries((loop.fields ?? []).map(field => [field.name,
          [...new Set(rows.map(row => String(row?.[field.name] ?? "").trim()).filter(Boolean))].join("\n\n"),
        ]))
        : previousIndex >= 0 ? rows[previousIndex] : undefined;
      const templateRow = loop.templateRows?.[index];
      const row = Object.fromEntries((loop.fields ?? []).map(field => [field.name,
        restoreTemplateValues && field.valueSource === "template"
          ? templateRow?.[field.name] ?? previousRow?.[field.name] ?? ""
          : previousRow?.[field.name] ?? "",
      ]));
      const resolvedRow = { ...row, ...managedRow };
      const previousManagedRow = previousSnapshot?.managedValues?.[name]?.[previousIndex];
      for (const field of loop.fields ?? []) {
        if (canOverrideAutofill(field) && previousSnapshot && previousRow &&
          Object.hasOwn(previousRow, field.name) && previousRow[field.name] !== previousManagedRow?.[field.name]) {
          resolvedRow[field.name] = previousRow[field.name];
        }
      }
      return resolvedRow;
    });
    // Preserve removed outcomes' authored cells until the user resolves the selection.
    if (!isPolicyTable && snapshot.readiness?.length && !oldIds.length && managedValue.length === 0) next[name] = rows;
    if (!isPolicyTable && snapshot.readiness?.length && oldIds.length) {
      for (let index = 0; index < oldIds.length; index += 1) {
        if (!newIds.includes(oldIds[index]) && rows[index]) next[name].push(rows[index]);
      }
    }
  }
  return next;
}

function resolveStandardFields({ contents = {}, structure, context, selectedIds, choiceSelections = {}, previousSnapshot, courseMetadata, importedRowIdentities, rowNamespace, strictTopicSdgs = true }) {
  structure = normalizeValueSources(structure);
  let seededContents = contents;
  const issues = [...context.readiness];
  const selected = selectedOutcomeValues(context.outcomes, selectedIds, issues);
  const hasPoTarget = (structure.variables ?? []).some(field => field.binding === "program_outcomes" && field.valueSource === "program") ||
    (structure.loops ?? []).some(loop => (loop.fields ?? []).some(field => field.binding === "program_outcomes" && (field.valueSource === "program" || loop.valueSource === "program")));
  if (hasPoTarget && selected.length === 0) issues.push("Select at least one program outcome.");
  const managedValues = {};
  const rowIdentities = {};
  const courseFields = (structure.variables ?? []).filter(field => field.valueSource === "course");
  const courseSeed = { ...contents, ...previousSnapshot?.managedValues };
  const courseContents = applyCourseMetadataToContents(courseSeed, { ...structure, variables: courseFields }, courseMetadata, {
    overwrite: true, boldCourseTitle: true, preserveDocumentContent: Boolean(contents._importMeta),
  });
  const catalogs = new Map(context.choiceCatalogs.map(catalog => [catalog.key, catalog]));
  const knownChoiceFields = new Set((structure.variables ?? []).filter(field => field.valueSource === "choice").map(field => field.name));
  knownChoiceFields.add(COURSE_SDG_SELECTION);
  const courseSdgIds = getCourseSdgIds(structure, choiceSelections, contents);
  choiceSelections = { ...choiceSelections, [COURSE_SDG_SELECTION]: courseSdgIds };
  for (const field of structure.variables ?? []) {
    if (field.binding === "sdg_focus") delete choiceSelections[field.name];
  }
  for (const key of Object.keys(choiceSelections)) {
    if (!knownChoiceFields.has(key)) throw new AppError(`Unknown selection field: ${key}.`, 400);
  }

  for (const field of structure.variables ?? []) {
    if (!MANAGED_SOURCES.has(field.valueSource)) continue;
    if (field.valueSource === "course") { managedValues[field.name] = courseContents[field.name] ?? ""; continue; }
    if (field.valueSource === "choice") {
      const catalog = catalogs.get(getChoiceCatalogKey(field) ?? "");
      const ids = getChoiceCatalogKey(field) === "sdg" ? courseSdgIds : [...new Set(choiceSelections[field.name] ?? [])];
      const options = catalog?.options ?? [];
      const activeOptions = options.filter(option => !option.archived);
      const hasTemplateFallback = field.choiceFallbackSource === "template" ||
        field.choiceFallbackSource == null && field.locked === true;
      if ((!catalog || activeOptions.length === 0) && hasTemplateFallback) continue;
      if (ids.length === 0 && hasTemplateFallback && !field.required) continue;
      const picked = ids.map(id => options.find(option => option.id === id && !option.archived));
      if (!catalog || activeOptions.length === 0) issues.push(`Configure a selection list for ${field.label ?? field.name}.`);
      if (picked.some(option => !option)) issues.push(`Choose current options for ${field.label ?? field.name}.`);
      if (catalog?.selectionMode === "single" && ids.length > 1) throw new AppError(`Choose only one option for ${field.label ?? field.name}.`, 400);
      if (field.required && ids.length === 0) issues.push(`Select a value for ${field.label ?? field.name}.`);
      const labels = picked.filter(Boolean).map(option => catalog.key === "sdg" ? formatSdgLabel(option.id, option.label) : option.label);
      managedValues[field.name] = renderLines(catalog?.key === "sdg" ? [labels.join("; ")] : labels, field.richText);
      continue;
    }
    const values = {
      program_chair_name: context.signatories.programChair?.name ?? "",
      program_chair_designation: context.signatories.programChair?.designation ?? "",
      dean_name: context.signatories.dean?.name ?? "",
      dean_designation: context.signatories.dean?.designation ?? "",
    };
    if (field.binding === "program_outcomes") {
      managedValues[field.name] = renderProgramEntries(selected);
    } else if (field.binding === "program_indicators") {
      managedValues[field.name] = renderProgramEntries(selected.flatMap(po => po.indicators));
    } else if (field.binding === "grading_computation") {
      const template = field.gradingTemplate ?? createGradingComputationTemplate(field.exampleContent ?? "");
      if (!/\{\{grading\./.test(template)) issues.push(`Review the weight placeholders in ${field.label ?? field.name}.`);
      managedValues[field.name] = fillGradingComputationTemplate(template, context.grading);
    } else if (Object.hasOwn(values, field.binding)) {
      const designationBinding = field.binding === "program_chair_name" ? "program_chair_designation"
        : field.binding === "dean_name" ? "dean_designation" : undefined;
      if (field.source?.combinedSignatory && designationBinding) {
        managedValues[field.name] = renderLines([values[field.binding], values[designationBinding]], field.richText, true);
      } else {
        managedValues[field.name] = field.richText ? renderLines([values[field.binding]], true) : values[field.binding];
      }
      if (field.required && !values[field.binding]) issues.push(`Configure ${field.label ?? field.name} in settings.`);
    } else issues.push(`Configure a supported binding for managed field ${field.label ?? field.name}.`);
  }

  for (const loop of structure.loops ?? []) {
    const fields = loop.fields ?? [];
    if (loop.binding === "course_requirements" && loop.valueSource === "calendar") {
      const templateRows = loop.templateRows ?? loop.exampleRows ?? [];
      if (!templateRows.length) {
        issues.push(`Reanalyze ${loop.label ?? loop.name} to extract its requirement rows.`);
        continue;
      }
      managedValues[loop.name] = templateRows.map((row, index) => {
        const binding = loop.requirementRowBindings?.[index];
        const period = context.requirementSchedule?.periods.find(entry => entry.id === binding);
        if (!binding) issues.push(`Map requirement row ${index + 1} in ${loop.label ?? loop.name} to a grading period.`);
        if (binding && binding !== "template" && !period) {
          issues.push(`Configure the requirement schedule for ${context.academicYear} ${context.semester} in Settings.`);
        }
        return Object.fromEntries(fields.filter(field => field.valueSource === "calendar" || field.valueSource === "template")
          .map(field => {
            if (field.valueSource === "template" || binding === "template") return [field.name, row[field.name] ?? ""];
            const role = getRequirementColumnRole(field);
            if (role === "period" && loop.requirementPeriodContinuations?.[index]) return [field.name, ""];
            const text = role === "period" ? period?.label ?? "" : role === "timeframe" ? period?.timeframe ?? "" : "";
            return [field.name, renderLines([text], field.richText)];
          }));
      });
      rowIdentities[loop.name] = templateRows.map((row, index) => `${loop.requirementRowBindings?.[index] ?? "unmapped"}:${index}`);
      continue;
    }
    if (loop.valueSource === "grading" || loop.binding === "grading_system" && fields.some(field => field.valueSource === "grading")) {
      const hasDescriptions = fields.some(field => getGradingColumnRole(field) === "description");
      const roles = fields.map(field => {
        const role = getGradingColumnRole(field);
        return { field, role: role === "criteria" && hasDescriptions ? "category" : role };
      });
      const templateRows = loop.templateRows ?? loop.exampleRows ?? [];
      if (!templateRows.length) {
        issues.push(`Reanalyze ${loop.label ?? loop.name} to extract its grading rows.`);
        continue;
      }
      const existingRows = Array.isArray(contents[loop.name]) ? contents[loop.name] : [];
      const seededRows = templateRows.map((templateRow, index) => {
        const row = { ...templateRow, ...existingRows[index] };
        const label = GRADING_ROW_LABELS[loop.gradingRowBindings?.[index]];
        for (const { field, role } of roles) {
          const value = existingRows[index]?.[field.name];
          const blank = !String(value ?? "").trim() || /^\[[^\]]+\]$/.test(String(value ?? ""));
          if (!field.locked && role === "description") {
            row[field.name] = blank ? "" : value;
          } else if (!field.locked && role === "criteria" && label) {
            row[field.name] = formatGradingCriteria(blank ? label : value, loop.gradingRowBindings[index]);
          } else if (role === "category" && label) {
            row[field.name] = renderLines([label], true, true);
          } else if ((!previousSnapshot && blank) || /^\[[^\]]+\]$/.test(String(value ?? ""))) {
            row[field.name] = templateRow[field.name] ?? "";
          }
          const oldManaged = previousSnapshot?.managedValues?.[loop.name]?.[index]?.[field.name];
          if (role === "description" && row[field.name] === oldManaged && /^\d+%$/.test(String(oldManaged))) {
            row[field.name] = "";
          }
        }
        return row;
      });
      seededContents = { ...seededContents, [loop.name]: seededRows };
      managedValues[loop.name] = templateRows.map((row, index) => {
        const binding = loop.gradingRowBindings?.[index];
        return Object.fromEntries(roles.flatMap(({ field, role }) => {
          if (role === "percentage") {
            if (!binding && /\d/.test(String(row[field.name] ?? ""))) {
              issues.push(`Map grading row ${index + 1} in ${loop.label ?? loop.name} to a course weight.`);
            }
            if (binding && binding !== "template") {
              const original = String(row[field.name] ?? "");
              const value = binding === "total" ? 100 : context.grading[binding];
              // Retain the cell's markup and surrounding text, including whether it uses %.
              const filled = original.replace(/\d+(?:\.\d+)?(?=\s*%|\s*(?:<\/[^>]+>)*\s*$)/, String(value));
              return [[field.name, filled]];
            }
          }
          if (role === "category" && GRADING_ROW_LABELS[binding]) {
            return [[field.name, renderLines([GRADING_ROW_LABELS[binding]], true, true)]];
          }
          if (field.locked || role === "category") return [[field.name, row[field.name] ?? ""]];
          return [];
        }));
      });
      rowIdentities[loop.name] = templateRows.map((_row, index) => `template_row_${index}`);
      continue;
    }
    const programFields = fields.filter(field => field.valueSource === "program" ||
      loop.valueSource === "program" && ["program_outcomes", "program_indicators"].includes(field.binding));
    if (!programFields.length) continue;
    const stacked = loop.outcomeLayout === "stacked_cell";
    const rows = selected.map(po => Object.fromEntries(programFields.map(field => [field.name,
      field.binding === "program_outcomes" ? renderProgramEntries([po]) :
      field.binding === "program_indicators" ? renderProgramEntries(po.indicators) : "",
    ])));
    managedValues[loop.name] = stacked ? [Object.fromEntries(programFields.map(field => [field.name,
      rows.map(row => row[field.name]).join(""),
    ]))] : rows;
    rowIdentities[loop.name] = stacked ? ["stacked"] : selected.map(po => po.catalogId);
  }
  const snapshot = {
    version: 1, programId: context.programId, revision: context.revision,
    selectedProgramOutcomeIds: [...new Set(selectedIds)], selectedProgramOutcomes: selected,
    choiceSelections, managedValues, rowIdentities, readiness: [...new Set(issues)],
  };
  const resolved = resolveTopicSdgs(applySnapshot(seededContents, structure, snapshot, previousSnapshot ?? null, importedRowIdentities, { restoreTemplateValues: true }), structure, courseSdgIds, rowNamespace, { strict: strictTopicSdgs });
  snapshot.readiness = [...new Set([...snapshot.readiness, ...resolved.issues])];
  const resolvedContents = resolved.contents;
  const sdgHeader = structure.variables?.find(field => field.binding === "sdg_focus");
  if (sdgHeader && resolvedContents[sdgHeader.name] === managedValues[sdgHeader.name]) {
    resolvedContents[COURSE_SDG_MAPPING] = JSON.stringify({ version: 1, status: courseSdgIds.length ? "mapped" : "none",
      content: String(resolvedContents[sdgHeader.name] ?? ""), ids: courseSdgIds });
  } else if (sdgHeader && readSdgMapping(resolvedContents[COURSE_SDG_MAPPING])?.content !== resolvedContents[sdgHeader.name]) {
    delete resolvedContents[COURSE_SDG_MAPPING];
  }
  snapshot.courseSdgIds = courseSdgIds;
  snapshot.topicSdgs = resolved.topics;
  if (snapshot.readiness.length) {
    for (const [name, ids] of Object.entries(rowIdentities)) {
      const retainedIds = (previousSnapshot?.rowIdentities?.[name] ?? []).filter(id => !ids.includes(id));
      if (resolvedContents[name]?.length > ids.length) rowIdentities[name] = [...ids, ...retainedIds];
    }
  }
  return { contents: resolvedContents, snapshot, selectedProgramOutcomes: selected };
}

module.exports = { hasManagedFields, applySnapshot, resolveStandardFields };
