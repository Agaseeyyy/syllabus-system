const {
  TEMPLATE_DEFAULT_MAX_ROWS,
  TEMPLATE_DEFAULT_MIN_ROWS,
} = require("../utils/constants");
const {
  withStructureRenderingMetadata,
} = require("../structure/rendering");

function isLoopApplicable(loop) {
  const source = loop.source ?? {};
  return (
    (source.tableBlockId && Number.isInteger(source.templateRowIndex)) ||
    (source.startBlockId && source.endBlockId)
  );
}

function normalizedAiKey(name) {
  return String(name ?? "").toLowerCase().replace(/[\s_-]/g, "");
}

function isCourseInfoVariableName(name) {
  const key = normalizedAiKey(name);
  const fixedExact = new Set([
    "coursetitle",
    "title",
    "coursecode",
    "code",
    "units",
    "semester",
    "academicyear",
    "yearlevel",
    "programname",
    "curriculumname",
    "instructorname",
    "institutionname",
    "departmentname",
    "laboratorysupervisor",
  ]);
  if (fixedExact.has(key)) return true;
  if (key.includes("course") && key.includes("code")) return true;
  if (key.includes("course") && key.includes("title")) return true;
  if (key.endsWith("units")) return true;
  if (key === "semester" || key === "academicyear" || key === "yearlevel") return true;
  return false;
}

function defaultAiConfigForVariable(variable) {
  if (variable.aiConfig && typeof variable.aiConfig.enabled === "boolean") return variable.aiConfig;
  const locked = Boolean(variable.locked);
  if (locked) return { enabled: false };
  if (isCourseInfoVariableName(variable.name)) return { enabled: false };
  return { enabled: true };
}

function defaultAiConfigForLoop(loop) {
  if (loop.aiConfig && typeof loop.aiConfig.enabled === "boolean") return loop.aiConfig;
  return { enabled: true };
}

function generateTaggedStructure(classification) {
  return withStructureRenderingMetadata({
    variables: (classification.variables ?? [])
      .filter(
        (variable) =>
          !variable.defaultOnly &&
          (variable.source?.blockId ||
            (variable.source?.startBlockId && variable.source?.endBlockId)),
      )
      .map((variable) => ({
        name: variable.name,
        label: variable.label,
        locked: Boolean(variable.locked),
        binding: variable.binding,
        source: variable.source,
        richText: variable.richText,
        aiConfig: defaultAiConfigForVariable(variable),
      })),
    loops: (classification.loops ?? [])
      .filter((loop) => !loop.defaultOnly && isLoopApplicable(loop))
      .map((loop) => ({
        name: loop.name,
        label: loop.label,
        minRows: loop.minRows ?? TEMPLATE_DEFAULT_MIN_ROWS,
        maxRows: loop.maxRows ?? TEMPLATE_DEFAULT_MAX_ROWS,
        source: loop.source,
        rendering: loop.rendering,
        fields: (loop.fields ?? []).map((field) => ({
          name: field.name,
          locked: Boolean(field.locked),
          cellIndex: field.cellIndex,
          binding: field.binding,
          richText: field.richText,
        })),
        aiConfig: defaultAiConfigForLoop(loop),
      })),
    removeBlocks: classification.removeBlocks ?? [],
    sections: (classification.sections ?? []).map((section) => ({
      id: section.id,
      label: section.label,
      aiConfig: section.aiConfig ?? { enabled: true },
    })),
  });
}

module.exports = {
  generateTaggedStructure,
};
