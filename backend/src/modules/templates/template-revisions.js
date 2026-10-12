const fs = require("node:fs/promises");
const { prisma } = require("../../shared/lib/db");
const { resolveTemplateFilePath } = require("./utils/template-paths");
const { AppError } = require("../../shared/utils/AppError");

// Syllabi reference a template record directly. Content changes to a referenced
// record must create a draft revision so old exports keep their exact mapping.
async function writeTemplateRevision(template, data) {
  // Optional inputs must not erase preserved file paths or turn metadata edits
  // into content revisions when an upload was not supplied.
  data = Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined));
  return prisma.$transaction(async (transaction) => {
    const contentChanged = ["path", "originalPath", "structure", "lockedFields"].some((key) => key in data);
    const settings = await transaction.systemSettings.findUnique({ where: { id: "default" }, select: { defaultTemplateId: true } });
    const isDefault = settings?.defaultTemplateId === template.id;
    if (isDefault && data.status !== undefined && data.status !== "active" && !contentChanged) {
      throw new AppError("Select another shared default template in settings before deactivating this template.", 409);
    }
    const usageCount = contentChanged ? await transaction.syllabus.count({ where: { templateId: template.id } }) : 0;
    if (contentChanged && (usageCount > 0 || isDefault)) {
      return transaction.template.create({
        data: {
          name: template.name,
          description: template.description,
          path: template.path,
          originalPath: template.originalPath,
          structure: template.structure,
          lockedFields: template.lockedFields,
          ...data,
          status: "inactive",
          version: template.version + 1,
        },
      });
    }
    return transaction.template.update({
      where: { id: template.id },
      data: { ...data, version: { increment: 1 } },
    });
  });
}

async function deleteUnreferencedTemplateFiles(paths) {
  for (const filePath of new Set(paths.filter(Boolean))) {
    const owners = await prisma.template.count({ where: { OR: [{ path: filePath }, { originalPath: filePath }] } });
    if (owners > 0) continue;
    try { await fs.unlink(resolveTemplateFilePath(filePath)); }
    catch (error) { if (error.code !== "ENOENT") console.error("Error deleting template file:", filePath, error.message); }
  }
}

module.exports = { writeTemplateRevision, deleteUnreferencedTemplateFiles };
