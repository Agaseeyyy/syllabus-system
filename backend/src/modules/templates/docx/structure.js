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
      })),
    removeBlocks: classification.removeBlocks ?? [],
  });
}

module.exports = {
  generateTaggedStructure,
};
