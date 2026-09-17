const { ClassType } = require("../src/shared/lib/db/generated/prisma");
const { prisma } = require("../src/shared/lib/db");
const { hashPassword } = require("better-auth/crypto");

const PROGRAMS = [
  { id: "BSIT", name: "Bachelor of Science in Information Technology" },
  { id: "BSCS", name: "Bachelor of Science in Computer Science" },
  { id: "BSIS", name: "Bachelor of Science in Information Systems" },
  { id: "BLIS", name: "Bachelor of Library and Information Science" },
];

const CURRICULA = [
  { key: "obe_2024", name: "Outcomes-Based Curriculum 2024", programId: "BSIT" },
  { key: "cmo_bscs", name: "CMO 25 Series 2015", programId: "BSCS" },
  { key: "cmo_bsis", name: "CMO 25 Series 2015", programId: "BSIS" },
  { key: "cmo_blis", name: "CMO 25 Series 2015", programId: "BLIS" },
];

const DEV_TEST_ACCOUNTS = [
  {
    id: "usr_qa_instructor",
    name: "QA Instructor",
    email: "qa-instructor@cspc.edu.ph",
    role: "INSTRUCTOR",
  },
  {
    id: "usr_qa_pc",
    name: "QA Program Chair",
    email: "qa-pc@cspc.edu.ph",
    role: "PC",
    programId: "BSIT",
  },
  {
    id: "usr_qa_staff",
    name: "QA Dean Staff",
    email: "qa-staff@cspc.edu.ph",
    role: "STAFF",
    programId: "BSIT",
  },
  {
    id: "usr_qa_admin",
    name: "QA Admin",
    email: "qa-admin@cspc.edu.ph",
    role: "ADMIN",
  },
];

const STARTER_COURSES = [
  {
    courseCode: "IT 101",
    title: "Introduction to Computing",
    units: 3,
    classComponents: [
      { type: ClassType.LECTURE, hours: 2 },
      { type: ClassType.LAB, hours: 3 },
    ],
    curriculumKey: "obe_2024",
    instructors: ["usr_qa_instructor"],
    yearLevel: 1,
    semester: "1st Semester",
  },
  {
    courseCode: "CS 101",
    title: "Discrete Mathematics",
    units: 3,
    classComponents: [{ type: ClassType.LECTURE, hours: 3 }],
    curriculumKey: "cmo_bscs",
    instructors: ["usr_qa_instructor"],
    yearLevel: 1,
    semester: "1st Semester",
  },
];

async function cleanDatabase() {
  await prisma.auditLog.deleteMany();
  await prisma.activityLogs.deleteMany();
  await prisma.syllabus.deleteMany();
  await prisma.curriculumCourse.deleteMany();
  await prisma.classComponent.deleteMany();
  await prisma.courses.deleteMany();
  await prisma.curriculum.deleteMany();
  await prisma.program.deleteMany();
  await prisma.session.deleteMany();
  await prisma.account.deleteMany();
  await prisma.user.deleteMany();
}

async function seedPrograms() {
  const programs = {};
  for (const program of PROGRAMS) {
    programs[program.id] = await prisma.program.upsert({
      where: { id: program.id },
      update: { name: program.name },
      create: program,
    });
  }

  // Reviewers are scoped through User.programId; a program can hold several
  // reviewers, and both BSIT reviewers are seeded to cover that case.
  return programs;
}

async function seedCurricula() {
  const curricula = {};
  for (const curriculum of CURRICULA) {
    const { key, ...data } = curriculum;
    const record = await prisma.curriculum.create({
      data,
    });
    curricula[key] = record;
  }
  return curricula;
}

async function seedDevAccounts() {
  const hashedPassword = await hashPassword("QAPassword123!");
  const users = {};

  for (const acct of DEV_TEST_ACCOUNTS) {
    const user = await prisma.user.upsert({
      where: { email: acct.email },
      update: {
        name: acct.name,
        role: acct.role,
        emailVerified: true,
      },
      create: {
        id: acct.id,
        name: acct.name,
        email: acct.email,
        role: acct.role,
        emailVerified: true,
      },
    });

    await prisma.account.upsert({
      where: { id: `acc_${acct.id}` },
      update: {
        password: hashedPassword,
      },
      create: {
        id: `acc_${acct.id}`,
        userId: user.id,
        accountId: user.id,
        providerId: "credential",
        password: hashedPassword,
      },
    });

    users[acct.id] = user;
  }

  return users;
}

async function seedStarterCourses({ curricula, users }) {
  const courses = {};
  for (const course of STARTER_COURSES) {
    const record = await prisma.courses.create({
      data: {
        courseCode: course.courseCode,
        title: course.title,
        units: course.units,
        classes: {
          create: course.classComponents,
        },
        curriculum: {
          create: {
            yearLevel: [course.yearLevel],
            semester: course.semester,
            curriculum: {
              connect: { id: curricula[course.curriculumKey].id },
            },
            instructors: {
              connect: course.instructors.map((id) => ({ id: users[id].id })),
            },
          },
        },
      },
    });
    courses[course.courseCode] = record;
  }
  return courses;
}

async function main() {
  // cleanDatabase() deletes 11 tables outright. It must never run against a
  // database that holds real data. Require an explicit, unguessable opt-in so
  // a stray `prisma db seed` (which the seed config enables) cannot wipe a
  // working database the way it wiped this one.
  if (process.env.ALLOW_DATABASE_WIPE !== "yes-i-am-sure") {
    console.error(
      "Refusing to seed: cleanDatabase() would delete real data.\n" +
        "Set ALLOW_DATABASE_WIPE=yes-i-am-sure to allow it, on a database\n" +
        "you have just backed up and genuinely intend to reset.",
    );
    process.exit(1);
  }

  console.log("Cleaning database...");
  await cleanDatabase();

  console.log("Seeding programs...");
  const programs = await seedPrograms();

  console.log("Seeding curricula...");
  const curricula = await seedCurricula();

  console.log("Seeding dev test accounts...");
  const users = await seedDevAccounts();

  console.log("Seeding starter courses...");
  const courses = await seedStarterCourses({ curricula, users });

  console.log(
    `✓ Seeding complete: ${Object.keys(programs).length} programs, ${
      Object.keys(curricula).length
    } curricula, ${Object.keys(users).length} dev accounts, and ${
      Object.keys(courses).length
    } starter courses.`,
  );
}

main()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
