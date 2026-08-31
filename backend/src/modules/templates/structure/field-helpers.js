function isTemplateControlField(name) {
  return String(name ?? "").startsWith("show_");
}

function getEditableContentFields(fields = []) {
  return fields.filter(
    (field) => !field.locked && !isTemplateControlField(field.name),
  );
}

module.exports = {
  getEditableContentFields,
  isTemplateControlField,
};
