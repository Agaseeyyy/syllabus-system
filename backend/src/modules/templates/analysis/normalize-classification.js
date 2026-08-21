const {
  cleanupLockedText,
  isTemplatePlaceholder,
  normalizeName,
  singularizeName,
} = require("./naming");
const {
  TEMPLATE_DEFAULT_MAX_ROWS,
  TEMPLATE_DEFAULT_MIN_ROWS,
} = require("../utils/constants");
const {
  withLoopRenderingMetadata,
} = require("../structure/rendering");

function normalizeAiConfig(aiConfig, locked, name) {
  if (aiConfig && typeof aiConfig.enabled === "boolean") {
    return {
      enabled: Boolean(aiConfig.enabled),
      promptHint: typeof aiConfig.promptHint === "string" ? aiConfig.promptHint : undefined,
      dependsOn: Array.isArray(aiConfig.dependsOn) ? aiConfig.dependsOn.map(String) : undefined,
    };
  }
  if (locked) return { enabled: false };
  // Fixed course info detection for extractor defaults
  const key = String(name ?? "").toLowerCase().replace(/[\s_-]/g, "");
  const fixed = new Set(["coursetitle","title","coursecode","code","units","semester","academicyear","yearlevel","programname","institutionname","departmentname"]);
  if (fixed.has(key) || (key.includes("course") && key.includes("code")) || (key.includes("course") && key.includes("title")) || key.endsWith("units")) {
    return { enabled: false };
  }
  return { enabled: true };
}

function normalizeClassification(aiResult) {
  return {
    variables: (aiResult.variables ?? [])
      .map((variable) => {
        const source = normalizeVariableSource(variable.source);
        if (variable.sectionTitle && source) {
          source.sectionTitle = variable.sectionTitle;
        }
        const locked = Boolean(variable.locked);
        return {
          ...variable,
          name: normalizeName(variable.name),
          label: variable.label,
          sectionTitle: variable.sectionTitle,
          locked,
          aiConfig: normalizeAiConfig(variable.aiConfig, locked, variable.name),
          source,
        };
      })
      .filter((variable) => variable.name),
    loops: (aiResult.loops ?? [])
      .map((loop) =>
        withLoopRenderingMetadata({
          ...loop,
          name: normalizeName(loop.name),
          minRows: loop.minRows ?? TEMPLATE_DEFAULT_MIN_ROWS,
          maxRows: loop.maxRows ?? TEMPLATE_DEFAULT_MAX_ROWS,
          fields: normalizeLoopFields(loop),
          aiConfig: normalizeAiConfig(loop.aiConfig, false, loop.name),
        }),
      )
      .filter((loop) => loop.name && loop.fields.length > 0),
    lockedFields: (aiResult.lockedFields ?? [])
      .map((field) => ({
        ...field,
        name: normalizeName(field.name),
        value: cleanupLockedText(field.value),
      }))
      .filter(
        (field) =>
          field.name && field.value && !isTemplatePlaceholder(field.value),
      ),
  };
}

/**
 * LLM output can address a variable's location two ways: paragraph sources
 * use `source.blockId` ("p_12"), table-cell sources use `source.tableBlockId`
 * ("tbl_3") plus `rowIndex`/`cellIndex`. The tag applicator and structure
 * builder only read `source.blockId`, so unify both shapes here.
 */
function normalizeVariableSource(source) {
  if (!source || typeof source !== "object" || Array.isArray(source)) {
    return source;
  }

  const next = { ...source };
  if (!next.blockId && next.tableBlockId) {
    next.blockId = next.tableBlockId;
  }
  if (!Number.isInteger(next.rowIndex) && Number.isInteger(next.templateRowIndex)) {
    next.rowIndex = next.templateRowIndex;
  }
  return next;
}

function normalizeLoopFields(loop) {
  const fields = (loop.fields ?? []).map((field) => ({
    ...field,
    name: normalizeName(field.name),
    locked: Boolean(field.locked),
  }));

  if (fields.length > 0) return fields;

  const source = loop.source ?? {};
  const loopOver = source.loopOver;
  if (
    source.startBlockId &&
    source.endBlockId &&
    (loopOver === "list" || loopOver === "paragraph" || loopOver === "content")
  ) {
    return [
      {
        name: singularizeName(normalizeName(loop.name || "item")),
        label: loop.label || "Item",
        locked: false,
      },
    ];
  }

  return fields;
}

module.exports = {
  normalizeClassification,
};
