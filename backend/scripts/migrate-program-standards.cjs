#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
require("dotenv").config({ path: path.resolve(__dirname, "../.env"), quiet: true });
const { prisma } = require("../src/shared/lib/db");
const { getTemplateReadiness } = require("../src/modules/templates");
const { resolveSyllabusStandards } = require("../src/modules/syllabus");
const { ProgramSyllabusSettingsInputSchema, ChoiceCatalogInputSchema, SignatorySchema, ChoiceSelectionsSchema } = require("@syllabus-system/shared");

function serializeJson(value) {
  return JSON.stringify(value, (_key, node) => node && typeof node === "object" && !Array.isArray(node)
    ? Object.fromEntries(Object.entries(node).sort(([left], [right]) => left.localeCompare(right)))
    : node);
}

function fingerprint(template) {
  return createHash("sha256").update(serializeJson([template.id, template.version, template.structure, template.lockedFields])).digest("hex");
}

function writeJson(filePath, value) {
  const absolutePath = path.resolve(filePath);
  fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
  fs.writeFileSync(absolutePath, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600, flag: "wx" });
  console.log(`Wrote ${absolutePath}`);
}

function meaningful(value) {
  if (Array.isArray(value)) return value.some(meaningful);
  if (value && typeof value === "object") return Object.values(value).some(meaningful);
  return value !== null && value !== undefined && String(value).trim() !== "";
}

function mapDraftContents(syllabus, target, mapping) {
  const source = syllabus.template.structure ?? {};
  const next = {};
  const sourceFields = [...(source.variables ?? []), ...(source.loops ?? [])];
  const targetFields = [...(target.structure?.variables ?? []), ...(target.structure?.loops ?? [])];
  for (const [key, value] of Object.entries(syllabus.contents ?? {})) {
    if (!meaningful(value)) continue;
    const oldField = sourceFields.find(field => field.name === key);
    const explicitTarget = mapping.fieldMappings?.[key];
    const matches = explicitTarget
      ? targetFields.filter(field => field.name === explicitTarget)
      : targetFields.filter(field => oldField?.binding && field.binding === oldField.binding);
    if (matches.length !== 1) throw new Error(`Draft ${syllabus.id}: review the mapping for nonempty field ${key}.`);
    const newField = matches[0];
    if (Object.hasOwn(next, newField.name)) throw new Error(`Draft ${syllabus.id}: two source fields map to ${newField.name}.`);
    if (Array.isArray(value)) {
      if (!oldField?.fields || !newField.fields) throw new Error(`Draft ${syllabus.id}: ${key} must map to a loop.`);
      next[newField.name] = value.map(row => {
        if (!row || typeof row !== "object" || Array.isArray(row)) throw new Error(`Draft ${syllabus.id}: invalid row in ${key}.`);
        const nextRow = {};
        for (const [column, cell] of Object.entries(row)) {
          if (!meaningful(cell)) continue;
          const oldColumn = oldField.fields.find(field => field.name === column);
          const explicitColumn = mapping.loopColumnMappings?.[key]?.[column];
          const columns = explicitColumn
            ? newField.fields.filter(field => field.name === explicitColumn)
            : newField.fields.filter(field => oldColumn?.binding && field.binding === oldColumn.binding);
          if (columns.length !== 1) throw new Error(`Draft ${syllabus.id}: review ${key}.${column}.`);
          if (Object.hasOwn(nextRow, columns[0].name)) throw new Error(`Draft ${syllabus.id}: duplicate destination column ${columns[0].name}.`);
          nextRow[columns[0].name] = cell;
        }
        return nextRow;
      });
    } else {
      if (newField.fields) throw new Error(`Draft ${syllabus.id}: scalar ${key} cannot map to a loop.`);
      next[newField.name] = value;
    }
  }
  return next;
}

function assertAuthoredContentPreserved(id, before, after, structure) {
  for (const field of structure.variables ?? []) {
    if (["program", "course", "grading", "choice"].includes(field.valueSource)) continue;
    if (meaningful(before[field.name]) && JSON.stringify(before[field.name]) !== JSON.stringify(after[field.name])) {
      throw new Error(`Draft ${id}: resolving standards changes authored field ${field.name}; review this mapping.`);
    }
  }
  for (const loop of structure.loops ?? []) {
    const userColumns = (loop.fields ?? []).filter(field =>
      !["program", "course", "grading", "choice"].includes(field.valueSource) && loop.valueSource !== "grading" &&
      !(loop.valueSource === "program" && ["program_outcomes", "program_indicators"].includes(field.binding)));
    for (const column of userColumns) {
      const oldCells = (before[loop.name] ?? []).map(row => row[column.name]).filter(meaningful);
      const newCells = (after[loop.name] ?? []).map(row => row[column.name]).filter(meaningful);
      if (JSON.stringify(oldCells) !== JSON.stringify(newCells)) throw new Error(`Draft ${id}: resolving standards loses or reorders authored ${loop.name}.${column.name}.`);
    }
  }
}

async function buildReport() {
  const { parseFragment } = await import("parse5");
  const plainText = value => {
    const visit = node => node.nodeName === "#text" ? node.value :
      (node.childNodes ?? []).map(visit).join("") + (["p", "div", "br", "li"].includes(node.nodeName) ? "\n" : "");
    return visit(parseFragment(String(value ?? ""))).trim();
  };
  const [templates, programs, courses, syllabi, settings] = await Promise.all([
    prisma.template.findMany({ orderBy: { name: "asc" } }),
    prisma.program.findMany({ include: { chairs: { select: { id: true, name: true } }, syllabusSettings: true } }),
    prisma.courses.findMany({ select: { id: true, courseCode: true, classes: true } }),
    prisma.syllabus.findMany({ select: { id: true, templateId: true, status: true, archived: true, curriculumId: true, updatedAt: true,
      curriculum: { select: { programId: true } }, selectedProgramOutcomes: true, standardsSnapshot: true } }),
    prisma.systemSettings.findUnique({ where: { id: "default" } }),
  ]);
  return {
    generatedAt: new Date().toISOString(), database: new URL(process.env.DATABASE_URL).pathname.slice(1),
    instructions: "Review candidates with each program chair. Names are not approved program assignments. Apply requires a separate review map and before-state backup.",
    programs,
    templates: templates.map(template => {
      const candidates = [];
      const issues = [];
      const legacyRows = [];
      for (const loop of template.structure?.loops ?? []) {
        const rows = template.lockedFields?.[loop.name];
        if (!Array.isArray(rows)) continue;
        for (const [rowIndex, row] of rows.entries()) {
          if (!row || typeof row !== "object") continue;
          const cells = Object.entries(row).map(([field, value]) => ({ field, text: plainText(value), metadata: loop.fields?.find(entry => entry.name === field) }));
          const outcomeCells = cells.filter(cell => cell.metadata?.binding === "program_outcomes" || /^PO\s*\d+\s*[:.)-]/i.test(cell.text));
          const indicatorCells = cells.filter(cell => cell.metadata?.binding === "program_indicators" || /^PI\s*\d+(?:\.\d+)*\s*[:.)-]/i.test(cell.text));
          if (!outcomeCells.length && !indicatorCells.length) continue;
          legacyRows.push({ loopName: loop.name, rowIndex, row, fields: loop.fields });
          if (outcomeCells.length !== 1 || !indicatorCells.length || (outcomeCells[0].text.match(/\bPO\s*\d+\s*[:.)-]/gi) ?? []).length > 1) {
            issues.push(`Review PO/PI partnership in ${loop.name} row ${rowIndex + 1}; pairing is ambiguous or incomplete.`);
            continue;
          }
          const outcome = outcomeCells[0].text.match(/^\s*(PO\s*\d+)\s*[:.)-]\s*([\s\S]+)$/i);
          const indicators = indicatorCells.flatMap(cell => {
            const matches = [...cell.text.matchAll(/\b(PI\s*\d+(?:\.\d+)*)\s*[:.)-]\s*([\s\S]*?)(?=\bPI\s*\d+(?:\.\d+)*\s*[:.)-]|$)/gi)];
            if (!matches.length) issues.push(`Review indicator code in ${loop.name} row ${rowIndex + 1}, field ${cell.field}.`);
            return matches.map(match => ({ id: match[1].replace(/\s/g, ""), code: match[1].replace(/\s/g, ""), text: match[2].trim() }));
          });
          if (!outcome || !indicators.length) continue;
          const code = outcome[1].replace(/\s/g, "");
          const candidate = { id: code, code, text: outcome[2].trim(), indicators };
          const previous = candidates.find(entry => entry.id === code);
          if (previous && JSON.stringify(previous) !== JSON.stringify(candidate)) issues.push(`Conflicting candidate ${code}; review both rows.`);
          else if (!previous) candidates.push(candidate);
        }
      }
      if (!candidates.length) issues.push("No complete labeled PO/PI pairs found. Enter a reviewed program catalog explicitly.");
      const signatories = (template.structure?.variables ?? []).filter(field => /^(program_chair|dean)_(name|designation)$/.test(field.binding ?? ""))
        .map(field => ({ binding: field.binding, fieldName: field.name, value: plainText(template.lockedFields?.[field.name]) }));
      const programEvidence = [...new Set(syllabi.filter(syllabus => syllabus.templateId === template.id).map(syllabus => syllabus.curriculum?.programId).filter(Boolean))];
      return { id: template.id, name: template.name, version: template.version, status: template.status, fingerprint: fingerprint(template),
        readiness: getTemplateReadiness(template.structure), programEvidence, candidates, signatories, issues, legacyRows };
    }),
    incompleteCourseHours: courses.filter(course => !course.classes.length || course.classes.some(component => !Number.isInteger(component.hours) || component.hours < 0)),
    syllabi, sharedSettings: settings,
    reviewMapExample: {
      programs: [{ programId: "reviewed-program-id", sourceTemplateId: "reviewed-template-id", sourceFingerprint: "report-fingerprint", outcomes: [], chair: { name: "", designation: "Program Chair" } }],
      catalogs: [], drafts: [],
      note: "Draft entries need syllabusId, expectedUpdatedAt, fromTemplateId, toTemplateId, targetFingerprint, fieldMappings, loopColumnMappings, selectedProgramOutcomeIds, rowIdentities, and choiceSelections. Default activation additionally requires defaultTemplateId and defaultDocumentSha256.",
    },
  };
}

async function applyReview(review, { apply, backupPath }) {
  const databaseUrl = new URL(process.env.DATABASE_URL);
  if (process.env.PREVIEW_MODE !== "true" || databaseUrl.pathname !== "/syllabus_standard_fields_preview" ||
      !["localhost", "127.0.0.1"].includes(databaseUrl.hostname)) {
    throw new Error("Reviewed migration writes are restricted to the isolated local preview database. Export a report for production rollout planning.");
  }
  if (apply && (!backupPath || backupPath.startsWith("--"))) throw new Error("--apply requires --backup <new-file.json> for rollback before-state.");
  for (const key of ["programs", "catalogs", "drafts"]) {
    if (review[key] !== undefined && !Array.isArray(review[key])) throw new Error(`Review ${key} must be an array.`);
  }
  if (!["programs", "catalogs", "drafts", "defaultTemplateId", "sharedSignatories"].some(key => Object.hasOwn(review, key))) {
    throw new Error("Review map contains no recognized migration entries.");
  }
  const backup = {
    createdAt: new Date().toISOString(), database: new URL(process.env.DATABASE_URL).pathname.slice(1),
    reviewedInputSha256: createHash("sha256").update(JSON.stringify(review)).digest("hex"),
    sharedSettings: await prisma.systemSettings.findUnique({ where: { id: "default" } }),
    programs: [], catalogs: [], drafts: [], templates: [],
  };
  const report = { programs: [], catalogs: [], drafts: [], defaultTemplate: null };
  for (const entry of review.programs ?? []) {
    const values = ProgramSyllabusSettingsInputSchema.parse({ revision: 0, outcomes: entry.outcomes, chair: entry.chair });
    const [program, source, existing] = await Promise.all([
      prisma.program.findUnique({ where: { id: entry.programId } }),
      prisma.template.findUnique({ where: { id: entry.sourceTemplateId } }),
      prisma.programSyllabusSettings.findUnique({ where: { programId: entry.programId } }),
    ]);
    if (!program || !source || entry.sourceFingerprint !== fingerprint(source)) throw new Error(`Program ${entry.programId}: source template is missing or changed since review.`);
    backup.programs.push({ programId: entry.programId, existing });
    backup.templates.push(source);
    const unchanged = existing && serializeJson(existing.outcomes) === serializeJson(values.outcomes) && serializeJson(existing.chair) === serializeJson(values.chair);
    if (existing && !unchanged) throw new Error(`Program ${entry.programId} already has different settings; update them through settings after review.`);
    report.programs.push({ programId: entry.programId, action: unchanged ? "unchanged" : "create", entry: { ...entry, ...values } });
  }
  for (const entry of review.catalogs ?? []) {
    const validated = ChoiceCatalogInputSchema.parse({ ...entry, revision: 0 });
    if (validated.key === "sdg") throw new Error("SDG is a built-in read-only catalog; do not migrate a replacement.");
    const scopeKey = validated.programId ? `program:${validated.programId}` : "shared";
    const existing = await prisma.choiceCatalog.findUnique({ where: { key_scopeKey: { key: validated.key, scopeKey } } });
    const values = { key: validated.key, scopeKey, programId: validated.programId ?? null, label: validated.label,
      selectionMode: validated.selectionMode, options: validated.options, archived: Boolean(validated.archived) };
    const unchanged = existing && Object.entries(values).every(([key, value]) => serializeJson(existing[key]) === serializeJson(value));
    if (existing && !unchanged) throw new Error(`Catalog ${validated.key}/${scopeKey} already differs. Update it through settings.`);
    backup.catalogs.push({ key: validated.key, scopeKey, existing });
    report.catalogs.push({ action: unchanged ? "unchanged" : "create", values });
  }
  if (review.defaultTemplateId) {
    const template = await prisma.template.findUnique({ where: { id: review.defaultTemplateId } });
    const readiness = getTemplateReadiness(template?.structure);
    if (!template || template.status !== "active" || !readiness.ready || !readiness.hasManagedFields) {
      throw new Error("The reviewed default template must be active with managed grading table and computation bindings.");
    }
    const documentSha256 = createHash("sha256").update(fs.readFileSync(template.path)).digest("hex");
    if (review.defaultDocumentSha256 !== documentSha256) throw new Error("Default template DOCX checksum differs from the reviewed document. Complete document checks before activation.");
    backup.templates.push(template);
    report.defaultTemplate = { id: template.id, documentSha256 };
  }
  if (review.sharedSignatories !== undefined) SignatorySchema.parse(review.sharedSignatories.dean);
  if (new Set((review.drafts ?? []).map(entry => entry.syllabusId)).size !== (review.drafts ?? []).length) throw new Error("Review map contains duplicate draft IDs.");
  for (const entry of review.drafts ?? []) {
    const [syllabus, target] = await Promise.all([
      prisma.syllabus.findUnique({ where: { id: entry.syllabusId }, include: { template: true } }),
      prisma.template.findUnique({ where: { id: entry.toTemplateId } }),
    ]);
    if (!syllabus || !target) throw new Error(`Draft ${entry.syllabusId}: source or target not found.`);
    if (syllabus.templateId === entry.toTemplateId && syllabus.standardsSnapshot?.version === 1) {
      report.drafts.push({ id: syllabus.id, action: "unchanged" });
      continue;
    }
    if (syllabus.archived || !["DRAFT", "REVISION"].includes(syllabus.status)) throw new Error(`Draft ${entry.syllabusId} is protected; historical records cannot be structurally migrated.`);
    if (syllabus.templateId !== entry.fromTemplateId || syllabus.updatedAt.toISOString() !== entry.expectedUpdatedAt) throw new Error(`Draft ${entry.syllabusId} changed since review.`);
    if (!syllabus.curriculumId || entry.targetFingerprint !== fingerprint(target)) throw new Error(`Draft ${entry.syllabusId}: program placement is missing or the target changed.`);
    const readiness = getTemplateReadiness(target.structure);
    if (!readiness.ready || !readiness.hasManagedFields) throw new Error(`Draft ${entry.syllabusId}: target is not ready for managed fields.`);
    if (!Array.isArray(entry.selectedProgramOutcomeIds) || !entry.selectedProgramOutcomeIds.every(id => typeof id === "string")) throw new Error(`Draft ${entry.syllabusId}: review selected program outcome IDs.`);
    ChoiceSelectionsSchema.parse(entry.choiceSelections ?? {});
    const mapped = mapDraftContents(syllabus, target, entry);
    for (const loop of target.structure.loops ?? []) {
      if (!(loop.fields ?? []).some(field => field.valueSource === "program" || loop.valueSource === "program")) continue;
      if (!Array.isArray(entry.rowIdentities?.[loop.name]) || entry.rowIdentities[loop.name].length !== (mapped[loop.name]?.length ?? 0)) {
        throw new Error(`Draft ${entry.syllabusId}: provide reviewed row identities for ${loop.name}.`);
      }
    }
    backup.drafts.push(syllabus);
    backup.templates.push(syllabus.template, target);
    report.drafts.push({ id: syllabus.id, action: "migrate", entry, syllabus, target, mapped });
  }
  if (apply) writeJson(backupPath, backup);
  const result = await prisma.$transaction(async tx => {
    for (const program of report.programs) {
      if (program.action === "create") await tx.programSyllabusSettings.create({ data: {
        programId: program.programId, outcomes: program.entry.outcomes, chair: program.entry.chair,
      } });
    }
    for (const catalog of report.catalogs) {
      if (catalog.action === "create") await tx.choiceCatalog.create({ data: catalog.values });
    }
    // Draft snapshots must use the complete reviewed policy and its new revision.
    if (report.defaultTemplate || review.sharedSignatories !== undefined) {
      const old = backup.sharedSettings;
      if (!old) throw new Error("Create shared settings before applying default template or signatories.");
      const data = { standardsRevision: { increment: 1 } };
      if (report.defaultTemplate) data.defaultTemplateId = report.defaultTemplate.id;
      if (review.sharedSignatories !== undefined) data.sharedSignatories = { dean: SignatorySchema.parse(review.sharedSignatories.dean) };
      const unchanged = (!report.defaultTemplate || old.defaultTemplateId === report.defaultTemplate.id) &&
        (review.sharedSignatories === undefined || serializeJson(old.sharedSignatories) === serializeJson(data.sharedSignatories));
      if (!unchanged) {
        const written = await tx.systemSettings.updateMany({ where: { id: "default", updatedAt: old.updatedAt }, data });
        if (written.count !== 1) throw new Error("Shared settings changed during migration; review them again.");
      }
    }
    const migrated = [];
    for (const draft of report.drafts) {
      if (draft.action !== "migrate") continue;
      const resolved = await resolveSyllabusStandards({
        ...draft.syllabus, templateId: draft.target.id, template: draft.target, contents: draft.mapped,
        standardsSnapshot: { rowIdentities: draft.entry.rowIdentities },
      }, {
        client: tx, strict: true, selectedProgramOutcomeIds: draft.entry.selectedProgramOutcomeIds,
        choiceSelections: draft.entry.choiceSelections ?? {},
      });
      assertAuthoredContentPreserved(draft.id, draft.mapped, resolved.contents, draft.target.structure);
      const written = await tx.syllabus.updateMany({
        where: { id: draft.id, templateId: draft.syllabus.templateId, updatedAt: draft.syllabus.updatedAt,
          status: { in: ["DRAFT", "REVISION"] }, OR: [{ archived: false }, { archived: null }] },
        data: { templateId: draft.target.id, contents: resolved.contents, standardsSnapshot: resolved.snapshot,
          selectedProgramOutcomes: resolved.selectedProgramOutcomes, choiceSelections: draft.entry.choiceSelections ?? {} },
      });
      if (written.count !== 1) throw new Error(`Draft ${draft.id} changed during migration; no changes applied.`);
      migrated.push(draft.id);
    }
    const summary = { programs: report.programs.map(({ programId, action }) => ({ programId, action })),
      catalogs: report.catalogs.map(({ values, action }) => ({ key: values.key, scopeKey: values.scopeKey, action })),
      drafts: report.drafts.map(({ id, action }) => ({ id, action })), defaultTemplate: report.defaultTemplate };
    if (!apply) {
      const rollback = new Error("DRY_RUN_ROLLBACK");
      rollback.summary = summary;
      throw rollback;
    }
    return summary;
  }, { timeout: 30000 }).catch(error => {
    if (error.message === "DRY_RUN_ROLLBACK") return error.summary;
    throw error;
  });
  console.log(JSON.stringify({ mode: apply ? "apply" : "dry-run", ...result }, null, 2));
}

async function main() {
  const args = process.argv.slice(2);
  const value = flag => args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined;
  if (args.includes("--report")) {
    if (args.includes("--apply")) throw new Error("--report cannot be combined with --apply. Review a separate map first.");
    const reportPath = value("--report");
    if (!reportPath || reportPath.startsWith("--")) throw new Error("Provide --report <new-file.json>.");
    writeJson(reportPath, await buildReport());
    return;
  }
  const reviewPath = value("--review");
  if (!reviewPath || reviewPath.startsWith("--")) throw new Error("Use --report <new-file.json>, or --review <reviewed-map.json> [--apply --backup <new-file.json>].");
  const review = JSON.parse(fs.readFileSync(reviewPath, "utf8"));
  if (!review || Array.isArray(review) || typeof review !== "object") throw new Error("Review map must be an object.");
  await applyReview(review, { apply: args.includes("--apply"), backupPath: value("--backup") });
}

if (require.main === module) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
}

module.exports = { applyReview };
