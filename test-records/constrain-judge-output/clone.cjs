"use strict";
// Disposable clones ONLY. The seed is never written. Source drafts on the
// off-limits list are never read or touched.
require("dotenv").config({ path: "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/.env" });
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { prisma } = require("../../backend/src/shared/lib/db");
const ROOT = __dirname;
const SEED = "oracle_smoke_web3_20261125";
const CLONES = ["constrain136_L1_fullauto", "constrain136_L2_fillauto", "constrain136_L3_spare"];
const clean = v => String(v ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const ACCESS = "<p>Digital Accessibility, Ethics and E-Portfolio Construction</p><ul><li>WCAG web accessibility practices</li><li>E-portfolio construction and professional reflection</li></ul>";
const EPORTFOLIO = "<p>E-Portfolio Construction and Professional Reflection</p><ul><li>Accessible portfolio pages</li><li>Self-directed learning and development planning</li></ul>";
const INTEGRATION = "<p>Final Integration of Course Lessons</p><ul><li>Web standards and accessibility</li><li>Database-backed portfolio implementation</li></ul>";

(async () => {
  const seed = await prisma.syllabus.findUnique({ where: { id: SEED }, include: { instructors: true } });
  if (!seed) throw new Error("seed missing");
  const seedHash = crypto.createHash("sha256").update(JSON.stringify(seed)).digest("hex");
  const receipt = { seed: SEED, seedHashBefore: seedHash, clones: [] };
  for (const id of CLONES) {
    await prisma.syllabus.deleteMany({ where: { id } });
    await prisma.syllabus.create({ data: {
      id, academicYear: `9999-CONSTRAIN-136-${Date.now()}`, semester: seed.semester, yearLevel: seed.yearLevel,
      status: "DRAFT", archived: false, checkedAt: seed.checkedAt, contents: structuredClone(seed.contents),
      selectedProgramOutcomes: seed.selectedProgramOutcomes, choiceSelections: seed.choiceSelections,
      standardsSnapshot: seed.standardsSnapshot, standardsRevision: seed.standardsRevision,
      standardsReadiness: seed.standardsReadiness, templateId: seed.templateId, courseId: seed.courseId,
      curriculumId: seed.curriculumId, creatorId: seed.creatorId, isPublic: false, publicShareToken: null,
      editLockUserId: null, editLockUserName: null, editLockExpiresAt: null,
      instructors: { connect: seed.instructors.map(i => ({ id: i.id })) },
    } });
    const shaped = [];
    if (id === CLONES[0]) {
      const fresh = await prisma.syllabus.findUnique({ where: { id } });
      const contents = structuredClone(fresh.contents);
      const lp = contents.learning_plan;
      for (const [row, topic] of [[7, ACCESS], [9, EPORTFOLIO], [10, INTEGRATION]]) {
        shaped.push({ row, before: clean(lp[row].content_area).slice(0, 120), after: clean(topic).slice(0, 120) });
        lp[row].content_area = topic;
        lp[row].references = "";
        delete lp[row]._sdgMapping;
        delete lp[row]._referenceMapping;
      }
      await prisma.syllabus.update({ where: { id }, data: { contents } });
    }
    const clone = await prisma.syllabus.findUnique({ where: { id } });
    receipt.clones.push({ id, shaped, refsTotal: (clone.contents?.learning_plan ?? []).reduce((n, r) => n + String(r.references ?? "").length, 0),
      rows: clone.contents?.learning_plan?.length ?? 0 });
  }
  const afterSeed = await prisma.syllabus.findUnique({ where: { id: SEED }, include: { instructors: true } });
  receipt.seedHashAfter = crypto.createHash("sha256").update(JSON.stringify(afterSeed)).digest("hex");
  receipt.seedUnchanged = receipt.seedHashAfter === seedHash;
  receipt.createdAt = new Date().toISOString();
  fs.writeFileSync(path.join(ROOT, "clones.json"), JSON.stringify(receipt, null, 2) + "\n");
  console.log(JSON.stringify({ seedUnchanged: receipt.seedUnchanged, clones: receipt.clones.map(c => ({ id: c.id, rows: c.rows, shaped: c.shaped.length })) }));
})().catch(e => { console.error(e.stack); process.exit(1); }).finally(() => prisma.$disconnect());
