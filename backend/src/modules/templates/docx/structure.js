const {
  TEMPLATE_DEFAULT_MAX_ROWS,
  TEMPLATE_DEFAULT_MIN_ROWS,
} = require("../../../constants/template");

function generateTaggedStructure(classification) {
  return {
    variables: (classification.variables ?? [])
      .filter((variable) => !variable.defaultOnly)
      .map((variable) => ({
        name: variable.name,
        label: variable.label,
        locked: Boolean(variable.locked),
        binding: variable.binding,
        source: variable.source,
      })),
    loops: (classification.loops ?? [])
      .filter((loop) => !loop.defaultOnly)
      .map((loop) => ({
        name: loop.name,
        label: loop.label,
        minRows: loop.minRows ?? TEMPLATE_DEFAULT_MIN_ROWS,
        maxRows: loop.maxRows ?? TEMPLATE_DEFAULT_MAX_ROWS,
        source: loop.source,
        fields: (loop.fields ?? []).map((field) => ({
          name: field.name,
          locked: Boolean(field.locked),
          cellIndex: field.cellIndex,
          binding: field.binding,
        })),
      })),
    removeBlocks: classification.removeBlocks ?? [],
  };
}

module.exports = {
  generateTaggedStructure,
};
