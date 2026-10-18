"use strict";

const proposalService = require("./proposal-service");
const { isAiEditableTemplateField, TOPIC_SDG_IDS, TOPIC_SDG_MAPPING } = require("@syllabus-system/shared");
const { AppError } = require("../../../shared/utils/AppError");

// Full-generation review uses the same durable baseline and apply path as edits.
async function persistFreshGenerationProposal({ suggestion, structure, currentContents, ...context }) {
  const groups = [];
  for (const entry of [...(structure?.variables ?? []), ...(structure?.loops ?? [])]) {
    if (!Object.hasOwn(suggestion, entry.name)) continue;
    const isLoop = Array.isArray(entry.fields);
    const fields = isLoop ? entry.fields.filter(field => isAiEditableTemplateField(field, entry)) : [];
    if (isLoop ? fields.length === 0 : !isAiEditableTemplateField(entry)) continue;
    const generated = suggestion[entry.name];
    if (isLoop && (!Array.isArray(generated) || generated.length < Math.max(1, entry.minRows ?? 1))) {
      throw new AppError(`Generated table "${entry.name}" is empty or incomplete. Retry generation. Your saved table has not changed.`, 422);
    }
    const changes = isLoop && Array.isArray(generated) ? generated.map((row, index) => {
      const baseline = currentContents?.[entry.name]?.[index] ?? {};
      return { ...baseline, ...Object.fromEntries([TOPIC_SDG_IDS, TOPIC_SDG_MAPPING]
        .filter(key => Object.hasOwn(row, key)).map(key => [key, row[key]])),
        ...Object.fromEntries(fields.filter(field => Object.hasOwn(row, field.name))
        .map(field => [field.name, row[field.name]])) };
    }) : generated;
    groups.push({
      id: `group_${groups.length + 1}`,
      operation: "REGENERATE",
      targetSection: entry.name,
      metadata: { freshGeneration: true },
      authorization: { mode: isLoop ? "section_rows" : "section_text", targetSection: entry.name,
        ...(isLoop ? { fields: fields.map(field => field.name) } : {}) },
      changes,
    });
  }
  const proposal = proposalService.createProposal({ ...context, template: structure,
    baselineContents: currentContents, groups });
  const validation = proposalService.validateProposal(proposal, currentContents ?? {}, { structure });
  if (!validation.valid) {
    throw new AppError(`Generated draft failed review validation: ${validation.errors.join(" ")}`, 422);
  }
  return proposalService.persistProposal(proposal);
}

module.exports = { persistFreshGenerationProposal };
