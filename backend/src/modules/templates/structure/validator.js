const { AppError } = require("../../../shared/utils/AppError");
const { getEditableContentFields } = require("./field-helpers");

function validateTemplateData(structure, data) {
  if (!structure) {
    return;
  }

  const editableVars = (structure.variables ?? []).filter((v) => !v.locked);
  for (const variable of editableVars) {
    const value = data[variable.name];
    if (value === undefined || value === null) {
      throw new AppError(`Missing required variable: ${variable.name}`, 400);
    }
    // Objects/arrays would stringify to "[object Object]" downstream: reject
    // the drift here instead of shipping garbage into the document.
    if (typeof value !== "string" && typeof value !== "number") {
      throw new AppError(
        `Variable '${variable.name}' must be a string or number, got ${Array.isArray(value) ? "array" : typeof value}`,
        400,
      );
    }
  }

  for (const loop of structure.loops ?? []) {
    const editableFields = getEditableContentFields(loop.fields ?? []);

    if (editableFields.length === 0) {
      continue;
    }

    if (!Array.isArray(data[loop.name])) {
      if (data[loop.name] === undefined || data[loop.name] === null) {
        throw new AppError(`Missing required loop data: ${loop.name}`, 400);
      }
      throw new AppError(
        `Field '${loop.name}' should be an array for loop processing`,
        400,
      );
    }

    data[loop.name].forEach((item, index) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        throw new AppError(
          `Loop '${loop.name}' item at index ${index} must be an object`,
          400,
        );
      }

      for (const field of editableFields) {
        if (item[field.name] === undefined || item[field.name] === null) {
          throw new AppError(
            `Missing required field '${field.name}' in loop '${loop.name}' at index ${index}`,
            400,
          );
        }
      }
    });
  }
}

module.exports = {
  validateTemplateData,
};
