const { prisma } = require("../src/config/db");

async function main() {
  // Find or create the legacy curriculum bucket for syllabi without one.
  let legacyCurriculum = await prisma.curriculum.findFirst({
    where: { name: "Legacy Curriculum" },
  });

  if (!legacyCurriculum) {
    legacyCurriculum = await prisma.curriculum.create({
      data: { name: "Legacy Curriculum" },
    });
    console.log(`Created legacy curriculum: ${legacyCurriculum.id}`);
  } else {
    console.log(`Using existing legacy curriculum: ${legacyCurriculum.id}`);
  }

  // Step 1: Assign every syllabus without a curriculum to the legacy curriculum.
  const curriculumUpdate = await prisma.syllabus.updateMany({
    where: { curriculumId: null },
    data: { curriculumId: legacyCurriculum.id },
  });

  // Step 2: Resolve creators for syllabi without one.
  const adminFallback = await prisma.user.findFirst({
    where: { role: "ADMIN" },
  });

  if (!adminFallback) {
    console.warn("No ADMIN user found; syllabi without course instructors will keep null creatorId");
  }

  const syllabiNeedingCreator = await prisma.syllabus.findMany({
    where: { creatorId: null },
    include: {
      courses: {
        include: { instructors: true },
      },
    },
  });

  let creatorsFromCourseInstructors = 0;
  let creatorsFromAdminFallback = 0;
  let creatorsLeftNull = 0;

  for (const syllabus of syllabiNeedingCreator) {
    let creatorId = null;

    const courseInstructors = syllabus.courses?.instructors ?? [];
    if (courseInstructors.length > 0) {
      creatorId = courseInstructors[0].id;
      creatorsFromCourseInstructors++;
    } else if (adminFallback) {
      creatorId = adminFallback.id;
      creatorsFromAdminFallback++;
    } else {
      creatorsLeftNull++;
      console.warn(
        `Syllabus ${syllabus.id} has no course instructors and no admin fallback; leaving creatorId null`
      );
      continue;
    }

    await prisma.syllabus.update({
      where: { id: syllabus.id },
      data: { creatorId },
    });
  }

  // Step 3: Ensure every syllabus creator is also in the instructors relation.
  const syllabiWithCreator = await prisma.syllabus.findMany({
    where: { creatorId: { not: null } },
    include: { instructors: true },
  });

  let creatorsConnectedToInstructors = 0;

  for (const syllabus of syllabiWithCreator) {
    const alreadyInstructor = syllabus.instructors.some(
      (instructor) => instructor.id === syllabus.creatorId
    );

    if (alreadyInstructor) {
      continue;
    }

    await prisma.syllabus.update({
      where: { id: syllabus.id },
      data: {
        instructors: {
          connect: { id: syllabus.creatorId },
        },
      },
    });
    creatorsConnectedToInstructors++;
  }

  console.log("\nMigration summary:");
  console.log(`- Syllabi linked to legacy curriculum: ${curriculumUpdate.count}`);
  console.log(`- Creators set from course instructors: ${creatorsFromCourseInstructors}`);
  console.log(`- Creators set from admin fallback: ${creatorsFromAdminFallback}`);
  console.log(`- Creators left null: ${creatorsLeftNull}`);
  console.log(`- Creators connected to instructors relation: ${creatorsConnectedToInstructors}`);
}

main()
  .then(async () => {
    console.log("Migration complete");
    await prisma.$disconnect();
  })
  .catch(async (err) => {
    console.error(err);
    await prisma.$disconnect();
    process.exit(1);
  });
