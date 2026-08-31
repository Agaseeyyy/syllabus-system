const fs = require("fs");
const path = require("path");

function resolveTemplateFilePath(p) {
  if (!p) return null;
  if (path.isAbsolute(p) && fs.existsSync(p)) return p;

  const candidates = [
    path.resolve(p),
    path.resolve(process.cwd(), p),
    path.resolve(process.cwd(), "backend", p),
    path.resolve(__dirname, "../../..", p),
    path.resolve(__dirname, "../../..", "backend", p),
    path.resolve(__dirname, "../../../..", p),
    path.resolve(__dirname, "../../../..", "backend", p),
    path.resolve(__dirname, "../..", p),
    path.resolve(__dirname, "../..", "backend", p),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return path.resolve(p);
}

function getTemplateSourcePath(template) {
  const p = template?.originalPath || template?.path || null;
  return resolveTemplateFilePath(p);
}

function getTemplateActivePath(template) {
  const p = template?.path || template?.originalPath || null;
  return resolveTemplateFilePath(p);
}

function hasTemplateStructure(structure) {
  return (
    (structure?.variables?.length ?? 0) > 0 ||
    (structure?.loops?.length ?? 0) > 0
  );
}

module.exports = {
  resolveTemplateFilePath,
  getTemplateSourcePath,
  getTemplateActivePath,
  hasTemplateStructure,
};
