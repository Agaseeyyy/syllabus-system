"use strict";

const { isAiEnabledVariable, isAiEnabledLoop } = require("../../templates");
const { isAiEditableTemplateField } = require("@syllabus-system/shared");
const { parse, textOf, descendants } = require("./operation-document");

// Section identity is supplied by the template and selection. Natural-language
// operations and internal targets are resolved in edit-scope, not from labels.
function structureEntries(structure) {
  return [...(structure?.loops ?? []), ...(structure?.variables ?? [])];
}

function normalizeSectionTarget(target, structure) {
  if (!target) return null;
  const entry = structureEntries(structure).find(entry => entry.name === target || entry.semantic?.id === target);
  return entry?.name ?? target;
}

function findStructureEntry(structure, target) {
  const key = normalizeSectionTarget(target, structure);
  return structureEntries(structure).find(entry => entry.name === key) ?? null;
}

function roleOfEntry(entry) {
  return entry?.semantic?.confirmed ? entry.semantic.role : null;
}

function sectionRoleOf(section, structure) {
  return roleOfEntry(findStructureEntry(structure, typeof section === "string" ? section : section?.name));
}

function sectionsWithRole(structure, role) {
  return structureEntries(structure).filter(entry => roleOfEntry(entry) === role).map(entry => entry.name);
}

function hasContent(value, entry) {
  if (Array.isArray(value)) return value.some(row => (entry?.fields ?? []).some(field =>
    isAiEditableTemplateField(field, entry) && hasContent(row?.[field.name])));
  if (typeof value !== "string" || !value.trim()) return false;
  const root = parse(value);
  return Boolean(textOf(root).trim()) || ["table", "img", "video", "audio"].some(tag => descendants(root, tag).length > 0);
}

function deriveAuthorization({ targetSection, currentContents, structure }) {
  return { authorization: hasContent(currentContents?.[targetSection], findStructureEntry(structure, targetSection)) ? { mode: "semantic_update", targetSection } : null };
}

function resolveIntent({ instruction, selectedTargetSection, includeKeys, currentContents = {}, structure }) {
  const selections = selectedTargetSection ? [selectedTargetSection] : includeKeys?.length ? includeKeys : [];
  const keys = selections.map(key => normalizeSectionTarget(key, structure));
  const missing = keys.find(key => !findStructureEntry(structure, key));
  if (missing) return { requiresClarification: true, clarificationPrompt: `Select an existing template section; "${missing}" is not present.`, targetSection: null };
  const editable = [...(structure?.variables ?? []).filter(isAiEnabledVariable), ...(structure?.loops ?? []).filter(isAiEnabledLoop)].map(entry => entry.name);
  if (keys.some(key => !editable.includes(key))) return { rejected: true, reason: "One of the selected sections is managed or AI editing is disabled. Select editable content." };
  const candidates = keys.length ? keys : editable;
  const isEmptySection = !candidates.some(key => hasContent(currentContents[key], findStructureEntry(structure, key)));
  const targetSection = keys.length === 1 ? keys[0] : null;
  return {
    operation: isEmptySection ? "REGENERATE" : "REFINE", targetSection, includeKeys: keys.length ? keys : null,
    isEmptySection, minimumAdditions: 1, requiresClarification: false,
    authorization: instruction?.trim() && !isEmptySection ? { mode: "semantic_update", targetSection } : null,
    authorizationSummary: "Resolve the requested changes within the selected content; preserve unrelated content and managed values.",
  };
}

function describeAuthorization(authorization) {
  if (!authorization) return "No authorized target";
  return `Only the saved ${authorization.mode} targets in "${authorization.targetSection}" may change; preserve all other content.`;
}

module.exports = { resolveIntent, deriveAuthorization, normalizeSectionTarget, findStructureEntry, roleOfEntry, sectionRoleOf, sectionsWithRole, hasContent, describeAuthorization };
