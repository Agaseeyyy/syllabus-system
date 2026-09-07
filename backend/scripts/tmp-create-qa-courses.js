"use strict";
const { config } = require("dotenv");
config({ path: require("path").resolve(__dirname, "../.env") });

const { prisma } = require("../src/shared/lib/db");

async function main() {
  // Find a curriculum to associate with if needed
  const defaultCurriculum = await prisma.curriculum.findFirst();
  if (!defaultCurriculum) {
    throw new Error("No curriculum found in database");
  }

  const coursesToCreate = [
    {
      courseCode: "QA-NUR-101",
      title: "Fundamentals of Nursing Practice",
      units: 3,
      description:
        "This course introduces the foundational concepts, principles, and techniques of nursing practice. Emphasis is placed on holistic patient care, clinical nursing procedures, health assessment, vital signs monitoring, infection control, pharmacology basics, ethical and legal standards in healthcare, and the nursing process.",
      semester: "1st Semester",
      yearLevel: [1],
    },
    {
      courseCode: "QA-MATH-101",
      title: "Differential and Integral Calculus",
      units: 3,
      description:
        "This course covers the fundamental concepts of single-variable calculus: limits and continuity, derivatives, differentiation rules, applications of derivatives, optimization, integrals, the Fundamental Theorem of Calculus, techniques of integration, and infinite series with engineering and scientific applications.",
      semester: "1st Semester",
      yearLevel: [1],
    },
    {
      courseCode: "QA-CS-201",
      title: "Data Structures and Algorithms",
      units: 3,
      description:
        "This course focuses on the design, analysis, and implementation of core data structures and algorithms: arrays, linked lists, stacks, queues, trees, binary search trees, heaps, graphs, sorting, searching, hash tables, and algorithm complexity analysis using Big-O notation.",
      semester: "2nd Semester",
      yearLevel: [2],
    },
  ];

  const createdCourses = [];

  for (const c of coursesToCreate) {
    let course = await prisma.courses.findFirst({
      where: { courseCode: c.courseCode },
    });
    if (!course) {
      course = await prisma.courses.create({
        data: {
          courseCode: c.courseCode,
          title: c.title,
          units: c.units,
          curriculum: {
            create: {
              curriculumId: defaultCurriculum.id,
              yearLevel: c.yearLevel,
              semester: c.semester,
              courseDescription: c.description,
            },
          },
        },
      });
      console.log(`Created course ${c.courseCode} with id ${course.id}`);
    } else {
      console.log(`Course ${c.courseCode} already exists with id ${course.id}`);
    }
    createdCourses.push({
      id: course.id,
      code: c.courseCode,
      title: c.title,
      description: c.description,
    });
  }

  console.log("ALL_CREATED_COURSES:", JSON.stringify(createdCourses, null, 2));
  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error("Error creating QA courses:", err);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});
