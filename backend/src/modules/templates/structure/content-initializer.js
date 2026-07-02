const { getEditableContentFields } = require("./field-helpers");

function initializeSyllabusContent(structure) {
  const buildContent = {};
  const variables = structure.variables || [];
  const loops = structure.loops || [];

  variables.forEach((v) => {
    buildContent[v.name] = "";
  });

  loops.forEach((loop) => {
    const editableFields = getEditableContentFields(loop.fields || []);

    if (editableFields.length === 0) {
      buildContent[loop.name] = [];
      return;
    }

    const emptyItem = {};
    editableFields.forEach((field) => {
      emptyItem[field.name] = "";
    });

    buildContent[loop.name] = [emptyItem];
  });

  return buildContent;
}

module.exports = {
  initializeSyllabusContent,
};
