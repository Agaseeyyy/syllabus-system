"use strict";

// One-time cleanup for drafts created before the aiConfig chunk-filter fix
// (112f246, landed on the VPS 2026-09-08 05:27 UTC). Pre-fix full-draft
// generation emitted the metadata chunk; its output landed in draft contents
// even for variables whose template aiConfig is enabled:false. Regeneration
// never clears disabled keys, so that stale AI-era text persists.
//
// For every draft, for every template variable with aiConfig.enabled === false,
// draft string content for that key is replaced by the system's course-metadata
// auto-fill value (course title/code/description/units/semester AY/prereqs/
// emails — see course-metadata.js) when one resolves. Keys whose system source
// does not resolve are reported and LEFT UNTOUCHED by default; pass
// --clear-unresolved to blank them instead. Loop rows and richText regions are
// NOT touched; keys already empty are NOT touched. AI-enabled and
// lockedFields-snapshotted keys are never touched.
//
// Read-only by default. Pass --apply to write.
//
// Usage (from backend/):
//   node scripts/cleanup-stale-metadata.js                       # preview, all templates
//   node scripts/cleanup-stale-metadata.js --apply               # write (replace-from-source only)
//   node scripts/cleanup-stale-metadata.js --clear-unresolved    # also blank keys with no source
//   node scripts/cleanup-stale-metadata.js --template=<id>       # scope to one template

const { config } = require("dotenv");
if (process.env.DATABASE_URL === undefined) config({ path: require("path").resolve(__dirname, "../.env") });

const { prisma } = require("../src/shared/lib/db");
const { inferCourseMetadataByVariableName } = require("../src/modules/templates/structure/course-metadata");

const APPLY = process.argv.includes("--apply");
const CLEAR_UNRESOLVED = process.argv.includes("--clear-unresolved");
const templateArg = process.argv.find((a) => a.startsWith("--template="));
const TEMPLATE_ID = templateArg ? templateArg.split("=")[1] : null;

// --- mock meta for name-inference only (no value resolution here) -----------
const INFER_META = {
  course: { courseCode: " ", title: " ", units: 1, courseDescription: " " },
  programs: [{ name: " " }],
  academicYear: " ",
  semester: " ",
  yearLevel: 1,
};

function isMetadataVariableName(name) {
  return inferCourseMetadataByVariableName(name, INFER_META) !== undefined;
}

async function loadCourseContext(syllabus) {
  if (!syllabus.courseId) return null;
  const course = await prisma.courses.findUnique({
    where: { id: syllabus.courseId },
    include: { classes: true },
  });
  if (!course) return null;
  const curriculumCourse = await prisma.curriculumCourse.findFirst({
    where: { courseId: course.id },
    include: { instructors: true, curriculum: true },
  });
  return { course, curriculumCourse };
}

function systemValueFor(variable, ctx, syllabus) {
  if (!ctx) return undefined;
  const { course, curriculumCourse } = ctx;
  const meta = {
    course: {
      courseCode: course.courseCode,
      title: course.title,
      units: course.units,
      courseDescription: curriculumCourse?.courseDescription ?? null,
      classes: course.classes ?? [],
    },
    programs: curriculumCourse?.curriculum?.program ? [{ name: curriculumCourse.curriculum.program.name }] : [],
    academicYear: syllabus.academicYear ?? undefined,
    semester: syllabus.semester ?? undefined,
    yearLevel: syllabus.yearLevel ?? undefined,
    curriculum: curriculumCourse ?? undefined,
    instructors: curriculumCourse?.instructors ?? [],
  };
  return inferCourseMetadataByVariableName(variable.name, meta);
}

async function main() {
  const templates = await prisma.template.findMany({
    where: TEMPLATE_ID ? { id: TEMPLATE_ID } : undefined,
    select: { id: true, name: true, structure: true, lockedFields: true },
  });
  if (templates.length === 0) {
    console.log("No templates matched", TEMPLATE_ID ?? "(all)");
    return;
  }

  let totalDrafts = 0;
  let totalKeysChanged = 0;

  for (const template of templates) {
    const structure = template.structure ?? {};
    const lockedNames = new Set(Object.keys(template.lockedFields ?? {}));
    // Targets: AI-disabled variables only (lockedFields snapshot wins).
    const targets = (structure.variables ?? []).filter(
      (v) => v?.name && v.aiConfig?.enabled === false && !lockedNames.has(v.name),
    );
    if (targets.length === 0) {
      console.log(`\ntemplate ${template.id} (${template.name}): no AI-disabled variables, skipping`);
      continue;
    }

    const drafts = await prisma.syllabus.findMany({
      where: { templateId: template.id },
      select: {
        id: true, contents: true, academicYear: true, semester: true,
        yearLevel: true, courseId: true, updatedAt: true,
      },
    });
    console.log(`\ntemplate ${template.id} (${template.name}): ${targets.length} disabled keys, ${drafts.length} draft(s)`);
    if (drafts.length === 0) continue;

    for (const draft of drafts) {
      const contents = draft.contents ?? {};
      const ctx = await loadCourseContext(draft);
      const patch = {};
      const preview = [];

      for (const variable of targets) {
        const current = contents[variable.name];
        // Only string metadata keys with actual content are stale-candidates.
        if (typeof current !== "string" || current.trim() === "") continue;
        const systemValue = systemValueFor(variable, ctx, draft);
        const resolved = typeof systemValue === "string" && systemValue.trim() !== "";
        if (!resolved && !CLEAR_UNRESOLVED) {
          preview.push(`    ${variable.name}: KEPT (no system source resolved; use --clear-unresolved to blank)`);
          continue;
        }
        const nextValue = resolved ? systemValue : "";
        if (nextValue === current) continue;
        patch[variable.name] = nextValue;
        preview.push(
          `    ${variable.name}: ${JSON.stringify(current.slice(0, 80))}${current.length > 80 ? `… (${current.length} chars)` : ""}` +
            ` -> ${nextValue === "" ? '"" (cleared)' : JSON.stringify(nextValue.slice(0, 80))}`,
        );
      }

      totalDrafts += 1;
      const patchCount = Object.keys(patch).length;
      totalKeysChanged += patchCount;
      console.log(`  draft ${draft.id} (updated ${draft.updatedAt?.toISOString?.() ?? draft.updatedAt}):`);
      for (const line of preview) console.log(line);

      if (APPLY) {
        await prisma.syllabus.update({
          where: { id: draft.id },
          data: { contents: { ...contents, ...patch } },
        });
      }
    }
  }

  console.log(`\n${APPLY ? "APPLIED" : "DRY RUN"}: ${totalKeysChanged} key(s) across ${totalDrafts} draft(s) ${APPLY ? "written" : "would change"}.`);
  if (!APPLY && totalKeysChanged > 0) console.log("Re-run with --apply to write.");
}

main()
  .catch((e) => {
    console.error("FAILED:", e?.message ?? e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
