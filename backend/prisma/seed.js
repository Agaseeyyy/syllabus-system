const { ClassType, SyllabusStatus } = require("@/config/generated/prisma");
const { prisma } = require("@/config/db");

const PROGRAMS = ["BSIT", "BSCS", "BLIS", "BSIS"];

const TEMPLATE_SEED = [
  {
    name: "Syllabus Template v1",
    description: "Default syllabus template for all undergraduate programs",
    status: "active",
    path: "/templates/syllabus-template-v1.docx",
  },
  {
    name: "Course Outline Template",
    description: "Template for course outline and weekly topics",
    status: "active",
    path: "/templates/course-outline-template.docx",
  },
  {
    name: "Assessment Plan Template",
    description: "Template for assessment and grading breakdown",
    status: "active",
    path: "/templates/assessment-plan-template.docx",
  },
];

const SUBJECTS = [
  "Computer Programming",
  "Data Structures and Algorithms",
  "Discrete Mathematics", // Fixed typo: Descrete -> Discrete
  "Intro to Computing",
  "Application Development and Emerging Technologies",
  "Internet of Things",
  "Object-Oriented Programming",
  "Networks and Communication Technologies",
  "Web Systems and Technologies",
  "Mobile Technologies",
  "Cybersecurity",
  "Platform Security",
  "English Proficiency",
  "Quantitative Methods",
  "Methods of Research in Computing",
  "Advance Database Systems",
  "Information Management",
  "Artificial Intelligence",
  "Integrative Programming",
  "IT Project Management",
];

const ACADEMIC_YEARS = ["2024-2025", "2025-2026", "2026-2027"];
const SEMESTERS = ["1st Semester", "2nd Semester"];
const SYLLABUS_STATUSES = [
  SyllabusStatus.PENDING,
  SyllabusStatus.DRAFT,
  SyllabusStatus.REVISION,
  SyllabusStatus.APPROVED,
];

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function buildCourseCode(subject, i) {
  // Safety check: ensure subject exists
  if (!subject) return `UNKWN${100 + i}`;

  const number = 100 + Math.floor(i / SUBJECTS.length) * 100 + (i % 100);
  const prefix = subject
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 4)
    .toUpperCase();

  return `${prefix}${number}-${i}`;
}

function buildClassComponents() {
  return [
    { type: ClassType.LECTURE, hours: randomInt(2, 4) },
    ...(Math.random() > 0.5
      ? [{ type: ClassType.LAB, hours: randomInt(2, 3) }]
      : []),
    ...(Math.random() > 0.7
      ? [{ type: ClassType.ONLINE, hours: randomInt(1, 2) }]
      : []),
  ];
}

async function cleanDatabase() {
  // Order matters due to relations
  await prisma.syllabus.deleteMany();
  await prisma.classComponent.deleteMany();
  await prisma.courses.deleteMany();
  await prisma.program.deleteMany();
  await prisma.template.deleteMany();
}

async function seedPrograms() {
  const programRecords = [];

  for (const name of PROGRAMS) {
    const program = await prisma.program.create({
      data: { name },
    });
    programRecords.push(program);
  }

  return programRecords;
}

async function seedTemplates() {
  await prisma.template.createMany({
    data: TEMPLATE_SEED,
  });
}

async function seedCourses(total = 40) {
  const createdCourses = [];

  // Fixed Loop: Iterate based on the actual subjects available or cycle them
  for (let i = 0; i < total; i++) {
    // Use modulo % to cycle through subjects if total > SUBJECTS.length
    const subject = SUBJECTS[i % SUBJECTS.length];

    const course = await prisma.courses.create({
      data: {
        // Pass i + 1 to keep your 1-based indexing logic for numbers
        code: buildCourseCode(subject, i + 1),
        title: subject,
        units: randomInt(2, 3),
        classes: {
          create: buildClassComponents(),
        },
      },
    });

    createdCourses.push(course);
  }

  return createdCourses;
}

async function seedSyllabi(courses, programs) {
  for (const course of courses) {
    const linkedPrograms = programs
      .sort(() => 0.5 - Math.random())
      .slice(0, randomInt(1, Math.min(3, programs.length)));

    await prisma.syllabus.create({
      data: {
        academicYear: pickRandom(ACADEMIC_YEARS),
        semester: pickRandom(SEMESTERS),
        status: pickRandom(SYLLABUS_STATUSES),
        courseCode: course.code,
        programs: {
          connect: linkedPrograms.map((p) => ({ id: p.id })),
        },
      },
    });
  }
}

async function main() {
  console.log("Cleaning database...");
  await cleanDatabase();

  console.log("Seeding programs...");
  const programs = await seedPrograms();

  console.log("Seeding templates...");
  await seedTemplates();

  console.log("Seeding courses...");
  // This will now create 40 courses, reusing subjects if necessary
  const courses = await seedCourses(40);

  console.log("Seeding syllabi...");
  await seedSyllabi(courses, programs);

  console.log(
    "Seeding complete: programs, templates, courses, class components, and syllabi.",
  );
}

main()
  .catch((e) => {
    console.error("Seed failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
