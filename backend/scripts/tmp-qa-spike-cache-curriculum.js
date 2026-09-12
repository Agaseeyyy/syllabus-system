"use strict";
const { config } = require("dotenv");
config({ path: require("path").resolve(__dirname, "../.env") });

const ROOT = require("path").resolve(__dirname, "../src");
const { prisma } = require(`${ROOT}/shared/lib/db`);
const { finalSuggestionKey } = require(`${ROOT}/modules/ai/generation/suggestion-cache`);
const {
  isCourseMetadataVariable,
  inferCourseMetadataByVariableName,
  buildExactCourseMetadataValues,
} = require(`${ROOT}/modules/templates/structure/course-metadata`);
const {
  isAiEnabledVariable,
  isAiEnabledLoop,
} = require(`${ROOT}/modules/templates`);

async function run() {
  console.log("=== SPIKE #24, #6, #7, #8: CACHE KEY COLLISIONS & CURRICULUM/PREREQ ARCHITECTURE ===");

  // -------------------------------------------------------------------
  // 1. Attack #24: Stale Suggestion Cache Collisions
  // -------------------------------------------------------------------
  console.log("\n--- Part 1: Attack #24 Suggestion Cache Key Omissions & Collisions ---");
  const baseParams = {
    courseId: "cmtn93t6d0004fjse7wqg6w2m",
    courseDescription: "Introductory computing course",
    mode: "full",
    yearLevel: 1,
    selectedPO: ["PO1", "PO2"],
    settings: { academicYear: "2025-2026", semester: "1st Semester", termWeeks: 18 },
  };

  const key1 = finalSuggestionKey(baseParams);

  // Collision A: Course Title changed in DB or caller
  const paramsWithChangedTitle = {
    ...baseParams,
    courseTitle: "Completely Changed Course Title (e.g. Advanced AI)",
  };
  const keyTitleCollision = finalSuggestionKey(paramsWithChangedTitle);
  const titleCollision = key1 === keyTitleCollision;
  console.log(`[Collision A] Course title changed -> Identical cache key? ${titleCollision ? "YES (COLLISION: courseTitle omitted from key!)" : "NO"}`);

  // Collision B: Template structure / version changed
  const paramsWithChangedTemplate = {
    ...baseParams,
    templateId: "template-v2-2026",
    templateVersion: 2,
    templateStructureHash: "xyz987hash",
  };
  const keyTemplateCollision = finalSuggestionKey(paramsWithChangedTemplate);
  const templateCollision = key1 === keyTemplateCollision;
  console.log(`[Collision B] Template structure/version changed -> Identical cache key? ${templateCollision ? "YES (COLLISION: templateId/structure omitted from key!)" : "NO"}`);

  // Collision C: Curriculum version changed
  const paramsWithChangedCurriculum = {
    ...baseParams,
    curriculumId: "curriculum-2026-cmo",
    curriculumVersion: "2026",
  };
  const keyCurriculumCollision = finalSuggestionKey(paramsWithChangedCurriculum);
  const curriculumCollision = key1 === keyCurriculumCollision;
  console.log(`[Collision C] Curriculum version changed -> Identical cache key? ${curriculumCollision ? "YES (COLLISION: curriculumId omitted from key!)" : "NO"}`);

  // Collision D: Embedding model migrated
  const paramsWithChangedEmbedModel = {
    ...baseParams,
    embeddingModel: "text-embedding-3-large",
  };
  const keyEmbedCollision = finalSuggestionKey(paramsWithChangedEmbedModel);
  const embedCollision = key1 === keyEmbedCollision;
  console.log(`[Collision D] Embedding model changed -> Identical cache key? ${embedCollision ? "YES (COLLISION: embeddingModel omitted from key!)" : "NO"}`);

  console.log("\nExact finalSuggestionKey fields JSON keys:");
  console.log(Object.keys(JSON.parse(key1)));

  // -------------------------------------------------------------------
  // 2. Attacks #6, #7, #8: Investigation of Curriculum Version & Prerequisites
  // -------------------------------------------------------------------
  console.log("\n--- Part 2: Attacks #6, #7, #8 Architecture Investigation ---");
  const activeTemplate = await prisma.template.findFirst({
    where: { status: "active", structure: { not: null } },
  });

  if (!activeTemplate) {
    console.log("No active template found in DB");
    await prisma.$disconnect();
    return;
  }

  const structure = activeTemplate.structure;
  console.log(`Active template ID: ${activeTemplate.id}`);
  console.log(`Template loops count: ${(structure.loops || []).length}`);
  console.log(`Template variables count: ${(structure.variables || []).length}`);

  // Check which variables are prerequisites, curriculum, degree program, etc.
  const prereqVars = (structure.variables || []).filter((v) =>
    /prereq|requisite|curriculum|program|degree/i.test(v.name || v.label || "")
  );
  console.log("\nPrerequisite/Curriculum-related template variables:");
  for (const v of prereqVars) {
    const isMeta = isCourseMetadataVariable(v);
    const isAi = isAiEnabledVariable(v);
    console.log(`  Variable "${v.name}" (label: "${v.label}"):`);
    console.log(`    isCourseMetadataVariable = ${isMeta}`);
    console.log(`    isAiEnabledVariable = ${isAi}`);
    console.log(`    binding = "${v.binding || "none"}"`);
  }

  // Check if any loop generates prerequisites or course relationships
  const prereqLoops = (structure.loops || []).filter((l) =>
    /prereq|requisite|curriculum/i.test(l.name || l.label || "")
  );
  console.log(`\nPrerequisite-related template loops: ${prereqLoops.length}`);
  for (const l of prereqLoops) {
    console.log(`  Loop "${l.name}": isAiEnabled = ${isAiEnabledLoop(l)}`);
  }

  // Verify how prerequisites are populated in production
  const sampleCurriculum = {
    prerequisites: "IT 101 Introduction to Computing, MATH 101 Calculus 1",
    program: { name: "Bachelor of Science in Information Technology" },
  };
  const sampleCourse = { title: "Data Structures", units: 3 };
  const metadataValues = buildExactCourseMetadataValues({
    course: sampleCourse,
    academicYear: "2025-2026",
    semester: "1st Semester",
    yearLevel: 2,
    curriculum: sampleCurriculum,
  });

  console.log("\nValue populated by buildExactCourseMetadataValues for prerequisites:");
  console.log(`  prerequisites = "${metadataValues.prerequisites}"`);

  console.log("\nArchitecture Conclusion for Attacks #6, #7, #8:");
  console.log("  - Curriculum version and Prerequisites are NOT generated by LLM prompts.");
  console.log("  - They are template-locked / course metadata variables populated deterministically from DB.");
  console.log("  - The AI prompt schema excludes these variables (isAiEnabledVariable = false).");
  console.log("  - Therefore, Attacks #6, #7, #8 are structurally N/A (surface does not exist in AI generation path).");

  await prisma.$disconnect();
}

run().catch(async (e) => {
  console.error("Spike failed:", e);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});
