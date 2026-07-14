function getTemplateSourcePath(template) {
  return template?.originalPath || template?.path || null;
}

function getTemplateActivePath(template) {
  return template?.path || template?.originalPath || null;
}

function hasTemplateStructure(structure) {
  return (
    (structure?.variables?.length ?? 0) > 0 ||
    (structure?.loops?.length ?? 0) > 0
  );
}

module.exports = {
  getTemplateSourcePath,
  getTemplateActivePath,
  hasTemplateStructure,
};
