const {
  cleanupLockedText,
  isTemplatePlaceholder,
  normalizeName,
  singularizeName,
} = require("./naming");
const {
  TEMPLATE_DEFAULT_MAX_ROWS,
  TEMPLATE_DEFAULT_MIN_ROWS,
} = require("../../../constants/template");
const {
  withLoopRenderingMetadata,
} = require("../structure/rendering");

function normalizeClassification(aiResult) {
  return {
    variables: (aiResult.variables ?? [])
      .map((variable) => ({
        ...variable,
        name: normalizeName(variable.name),
        locked: Boolean(variable.locked),
      }))
      .filter((variable) => variable.name),
    loops: (aiResult.loops ?? [])
      .map((loop) =>
        withLoopRenderingMetadata({
          ...loop,
          name: normalizeName(loop.name),
          minRows: loop.minRows ?? TEMPLATE_DEFAULT_MIN_ROWS,
          maxRows: loop.maxRows ?? TEMPLATE_DEFAULT_MAX_ROWS,
          fields: normalizeLoopFields(loop),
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
