const { prisma } = require("../src/shared/lib/db");

const ACADEMIC_YEARS = [
  "2026-2027",
  "2025-2026",
  "2024-2025",
  "2023-2024",
  "2022-2023",
];

const SEMESTERS = ["1st Semester", "2nd Semester", "Summer"];

async function main() {
  console.log("Seeding mock repository syllabi...");

  const [courses, templates, users, curricula] = await Promise.all([
    prisma.courses.findMany({ take: 30 }),
    prisma.template.findMany({ take: 5 }),
    prisma.user.findMany(),
    prisma.curriculum.findMany({ include: { program: true } }),
  ]);

  if (courses.length === 0 || templates.length === 0) {
    console.error("Missing starter courses or templates.");
    return;
  }

  const defaultTemplate = templates[0];
  const instructors = users.filter((u) => u.role === "INSTRUCTOR" || u.role === "PC" || u.role === "ADMIN");

  let createdCount = 0;

  for (let i = 0; i < courses.length; i++) {
    const course = courses[i];
    const academicYear = ACADEMIC_YEARS[i % ACADEMIC_YEARS.length];
    const semester = SEMESTERS[i % SEMESTERS.length];
    const yearLevel = (i % 4) + 1;
    const curriculum = curricula[i % curricula.length] ?? null;
    const instructor = instructors[i % instructors.length] ?? users[0];

    // Check if an archived syllabus for this course and year already exists
    const existing = await prisma.syllabus.findFirst({
      where: {
        courseId: course.id,
        academicYear,
        semester,
        archived: true,
      },
    });

    if (existing) continue;

    await prisma.syllabus.create({
      data: {
        academicYear,
        semester,
        yearLevel,
        status: "APPROVED",
        archived: true,
        checkedAt: new Date(Date.now() - i * 86400000 * 15),
        templateId: defaultTemplate.id,
        courseId: course.id,
        curriculumId: curriculum?.id ?? null,
        creatorId: instructor?.id ?? null,
        instructors: instructor ? { connect: [{ id: instructor.id }] } : undefined,
        contents: {
          courseDescription: `Comprehensive syllabus for ${course.title} (${course.courseCode}).`,
          courseObjectives: [
            "Understand fundamental concepts and applications.",
            "Demonstrate technical competency and practical problem solving.",
            "Apply outcomes-based principles in modern system design.",
          ],
        },
      },
    });

    createdCount++;
  }

  const totalArchived = await prisma.syllabus.count({ where: { archived: true } });
  console.log(`Successfully created ${createdCount} mock repository syllabi. Total archived in DB: ${totalArchived}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
