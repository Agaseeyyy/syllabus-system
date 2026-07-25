const { ClassType, SyllabusStatus } = require("../src/config/generated/prisma");
const { prisma } = require("../src/config/db");
const { initializeSyllabusContent } = require("../src/modules/templates/structure");

/** Mirrors template lockFields.program_outcomes (JSON stored on Syllabus). */
const PROGRAM_OUTCOMES = [
  { id: "PO1", text: "Apply knowledge of computing, science and mathematics appropriate to the discipline." },
  { id: "PO2", text: "Understand best practices and standards and their applications." },
  { id: "PO3", text: "Analyze complex problems, and identify and define the computing requirements appropriate to its solution." },
  { id: "PO4", text: "Identify and analyze user needs and take them into account in the selection, creation, evaluation and administration of computer-based systems." },
  { id: "PO5", text: "Integrate IT-based solutions into the user environment effectively." },
  { id: "PO6", text: "Apply knowledge through the use of current techniques, skills, tools and practices necessary for the IT solutions." },
  { id: "PO7", text: "Function effectively as a member or leader of a development team recognizing the different roles within a team to accomplish a common goal." },
  { id: "PO8", text: "Assist in the creation of an effective IT project plan." },
  { id: "PO9", text: "Analyze the local and global impact computing information technology on individuals, organizations, and society." },
  { id: "PO10", text: "Understand professions, ethical, legal, security and social issues and responsibilities in the utilization of information technology." },
];

function poByIds(...ids) {
  const set = new Set(ids);
  return PROGRAM_OUTCOMES.filter((po) => set.has(po.id));
}

const PROGRAMS = [
  { id: "BSIT", name: "Bachelor of Science in Information Technology" },
  { id: "BSCS", name: "Bachelor of Science in Computer Science" },
  { id: "BSIS", name: "Bachelor of Science in Information Systems" },
  { id: "BLIS", name: "Bachelor of Library and Information Science" },
];

const CURRICULA = [
  { key: "obe_2024", name: "Outcomes-Based Curriculum 2024", programId: "BSIT" },
  { key: "cmo_bscs", name: "CMO 25 Series 2015", programId: "BSCS" },
  { key: "cmo_blis", name: "CMO 25 Series 2015", programId: "BLIS" },
];

const INSTRUCTORS = [
  {
    id: "usr_instructor_anna_reyes",
    name: "Anna Reyes",
    email: "anna.reyes@syllabus.local",
    image: null,
  },
  {
    id: "usr_instructor_miguel_santos",
    name: "Miguel Santos",
    email: "miguel.santos@syllabus.local",
    image: null,
  },
  {
    id: "usr_instructor_lara_cruz",
    name: "Lara Cruz",
    email: "lara.cruz@syllabus.local",
    image: null,
  },
];

const TEMPLATE_SEED = [
  {
    key: "obe_v1",
    name: "Standard OBE Syllabus (2024)",
    description:
      "Default instructor-facing syllabus template with course overview, CLOs, weekly plan, assessment, and references.",
    status: "active",
    path: "/templates/standard-obe-syllabus-2024.docx",
    version: 1,
    structure: {
      variables: [
        { name: "course_title", locked: true },
        { name: "course_code", locked: true },
        { name: "units", locked: true },
        { name: "semester", locked: true },
        { name: "academic_year", locked: true },
        { name: "year_level", locked: true },
        { name: "program_name", locked: true },
        { name: "curriculum_name", locked: true },
        { name: "instructor_name", locked: true },
        { name: "institution_name", locked: true },
        { name: "department_name", locked: true },
        { name: "program_outcomes", locked: false },
        { name: "consultation_schedule", locked: false },
        { name: "consultation_room", locked: false },
        { name: "course_description", locked: false },
        { name: "course_requirements", locked: false },
        { name: "grading_policy", locked: false },
      ],
      loops: [
        {
          name: "course_learning_outcomes",
          fields: [
            { name: "code", locked: false },
            { name: "statement", locked: false },
          ],
        },
        {
          name: "weekly_plan",
          fields: [
            { name: "week", locked: false },
            { name: "topics", locked: false },
            { name: "activities", locked: false },
            { name: "assessment", locked: false },
          ],
        },
        {
          name: "references",
          fields: [{ name: "citation", locked: false }],
        },
      ],
    },
    lockedFields: {
      institution_name: "Camarines Sur Polytechnic Colleges",
      department_name: "College of Computer Studies",
      program_outcomes: [
        { id: "PO1", text: "Apply knowledge of computing, science and mathematics appropriate to the discipline." },
        { id: "PO2", text: "Understand best practices and standards and their applications." },
        { id: "PO3", text: "Analyze complex problems, and identify and define the computing requirements appropriate to its solution." },
        { id: "PO4", text: "Identify and analyze user needs and take them into account in the selection, creation, evaluation and administration of computer-based systems." },
        { id: "PO5", text: "Integrate IT-based solutions into the user environment effectively." },
        { id: "PO6", text: "Apply knowledge through the use of current techniques, skills, tools and practices necessary for the IT solutions." },
        { id: "PO7", text: "Function effectively as a member or leader of a development team recognizing the different roles within a team to accomplish a common goal." },
        { id: "PO8", text: "Assist in the creation of an effective IT project plan." },
        { id: "PO9", text: "Analyze the local and global impact computing information technology on individuals, organizations, and society." },
        { id: "PO10", text: "Understand professions, ethical, legal, security and social issues and responsibilities in the utilization of information technology." },
      ],
    },
  },
  {
    key: "lab_v1",
    name: "Laboratory-Enhanced Syllabus (2024)",
    description:
      "Template for courses with lecture and laboratory components, including equipment and safety notes.",
    status: "active",
    path: "/templates/laboratory-enhanced-syllabus-2024.docx",
    version: 1,
    structure: {
      variables: [
        { name: "course_title", locked: true },
        { name: "course_code", locked: true },
        { name: "units", locked: true },
        { name: "semester", locked: true },
        { name: "academic_year", locked: true },
        { name: "program_name", locked: true },
        { name: "instructor_name", locked: true },
        { name: "institution_name", locked: true },
        { name: "laboratory_supervisor", locked: true },
        { name: "program_outcomes", locked: false },
        { name: "laboratory_rules", locked: false },
        { name: "required_software", locked: false },
        { name: "hardware_requirements", locked: false },
      ],
      loops: [
        {
          name: "laboratory_exercises",
          fields: [
            { name: "title", locked: false },
            { name: "tool", locked: false },
            { name: "output", locked: false },
          ],
        },
        {
          name: "references",
          fields: [{ name: "citation", locked: false }],
        },
      ],
    },
    lockedFields: {
      institution_name: "Camarines Sur Polytechnic Colleges",
      laboratory_supervisor: "College Laboratory Coordinator",
      program_outcomes: [
        { id: "PO1", text: "Apply knowledge of computing, science and mathematics appropriate to the discipline." },
        { id: "PO2", text: "Understand best practices and standards and their applications." },
        { id: "PO3", text: "Analyze complex problems, and identify and define the computing requirements appropriate to its solution." },
        { id: "PO4", text: "Identify and analyze user needs and take them into account in the selection, creation, evaluation and administration of computer-based systems." },
        { id: "PO5", text: "Integrate IT-based solutions into the user environment effectively." },
        { id: "PO6", text: "Apply knowledge through the use of current techniques, skills, tools and practices necessary for the IT solutions." },
        { id: "PO7", text: "Function effectively as a member or leader of a development team recognizing the different roles within a team to accomplish a common goal." },
        { id: "PO8", text: "Assist in the creation of an effective IT project plan." },
        { id: "PO9", text: "Analyze the local and global impact computing information technology on individuals, organizations, and society." },
        { id: "PO10", text: "Understand professions, ethical, legal, security and social issues and responsibilities in the utilization of information technology." },
      ],
    },
  },
];

const COURSE_SEED = [
  {
    courseCode: "IT 101",
    title: "Introduction to Computing",
    units: 3,
    classComponents: [
      { type: ClassType.LECTURE, hours: 2 },
      { type: ClassType.LAB, hours: 3 },
    ],
    curriculumKey: "obe_2024",
    instructors: ["usr_instructor_anna_reyes"],
    syllabi: [
      {
        academicYear: "2024-2025",
        semester: "1st Semester",
        yearLevel: 1,
        status: SyllabusStatus.DRAFT,
        templateKey: "obe_v1",
        selectedProgramOutcomes: poByIds("PO1", "PO3", "PO6"),
        contentSeed: {
          consultation_schedule: "Tuesdays and Thursdays, 1:00 PM to 3:00 PM",
          consultation_room: "CCS Faculty Room 2",
          course_description:
            "Introduces core computing concepts, problem solving, digital systems, and responsible use of computing technologies.",
          course_requirements:
            "Attendance, quizzes, laboratory outputs, midterm exam, and final project.",
          grading_policy:
            "Class standing 60%, major examinations 20%, final project 20%.",
          course_learning_outcomes: [
            {
              code: "CLO1",
              statement:
                "Explain fundamental computing concepts and how computer systems process data.",
            },
            {
              code: "CLO2",
              statement:
                "Apply structured problem-solving steps to simple computing tasks.",
            },
          ],
          weekly_plan: [
            {
              week: "Week 1",
              topics: "Orientation and overview of computing disciplines",
              activities:
                "Course orientation, syllabus discussion, diagnostic activity",
              assessment: "Diagnostic quiz",
            },
            {
              week: "Week 2",
              topics: "Computer hardware, software, and data representation",
              activities: "Lecture discussion and laboratory familiarization",
              assessment: "Worksheet and lab check",
            },
          ],
          references: [
            {
              citation:
                "Brookshear, J. G. Computer Science: An Overview. Pearson.",
            },
          ],
        },
      },
      {
        academicYear: "2025-2026",
        semester: "2nd Semester",
        yearLevel: 1,
        status: SyllabusStatus.APPROVED,
        templateKey: "obe_v1",
        approvedBy: "Program Chair",
        approvedAt: new Date("2025-01-10T08:00:00.000Z"),
        selectedProgramOutcomes: poByIds("PO1", "PO6"),
        contentSeed: {
          consultation_schedule: "Wednesdays, 10:00 AM to 12:00 PM",
          consultation_room: "CCS Faculty Room 1",
          course_description:
            "Builds student readiness for computing majors through essential terminology, devices, and digital work habits.",
          course_requirements:
            "Quizzes, recitation, laboratory activities, and a practical exam.",
          grading_policy: "Lecture 40%, laboratory 40%, major exams 20%.",
          course_learning_outcomes: [
            {
              code: "CLO1",
              statement:
                "Describe the major parts of a computer system and their functions.",
            },
          ],
          weekly_plan: [
            {
              week: "Week 1",
              topics: "Computer system overview",
              activities: "Interactive lecture",
              assessment: "Reflection paper",
            },
          ],
          references: [
            {
              citation: "Evans, A. Technology in Action. Pearson.",
            },
          ],
        },
      },
    ],
  },
  {
    courseCode: "IT 112",
    title: "Computer Programming 1",
    units: 3,
    classComponents: [
      { type: ClassType.LECTURE, hours: 2 },
      { type: ClassType.LAB, hours: 3 },
    ],
    curriculumKey: "obe_2024",
    instructors: ["usr_instructor_miguel_santos"],
    syllabi: [
      {
        academicYear: "2025-2026",
        semester: "1st Semester",
        yearLevel: 1,
        status: SyllabusStatus.PENDING,
        templateKey: "lab_v1",
        selectedProgramOutcomes: poByIds("PO1", "PO3", "PO6", "PO7"),
        contentSeed: {
          laboratory_rules:
            "Observe workstation care, proper file organization, and no food or drinks inside the laboratory.",
          required_software: "VS Code, Git, Node.js LTS",
          hardware_requirements: "Desktop workstation with 8GB RAM minimum",
          laboratory_exercises: [
            {
              title: "Console Input and Output",
              tool: "Node.js",
              output: "Interactive console application",
            },
            {
              title: "Selection and Iteration Exercises",
              tool: "VS Code",
              output: "Solved programming worksheet",
            },
          ],
          references: [
            {
              citation: "Downey, A. Think Java. O’Reilly Media.",
            },
          ],
        },
      },
    ],
  },
  {
    courseCode: "CS 201",
    title: "Data Structures and Algorithms",
    units: 3,
    classComponents: [
      { type: ClassType.LECTURE, hours: 2 },
      { type: ClassType.LAB, hours: 2 },
    ],
    curriculumKey: "cmo_bscs",
    instructors: ["usr_instructor_miguel_santos", "usr_instructor_lara_cruz"],
    syllabi: [
      {
        academicYear: "2025-2026",
        semester: "2nd Semester",
        yearLevel: 2,
        status: SyllabusStatus.REVISION,
        templateKey: "obe_v1",
        rejectedBy: "Curriculum Committee",
        rejectedAt: new Date("2026-02-04T02:30:00.000Z"),
        rejectionReason:
          "Revise CLO-to-assessment alignment and add updated references.",
        selectedProgramOutcomes: poByIds("PO1", "PO2", "PO3"),
        contentSeed: {
          consultation_schedule: "Mondays, 9:00 AM to 11:00 AM",
          consultation_room: "Faculty Cubicle 4",
          course_description:
            "Covers abstract data types, analysis of algorithms, and practical implementation of fundamental data structures.",
          course_requirements:
            "Problem sets, coding drills, machine problems, and departmental exams.",
          grading_policy:
            "Coding outputs 35%, problem sets 25%, exams 25%, project 15%.",
          course_learning_outcomes: [
            {
              code: "CLO1",
              statement:
                "Select appropriate data structures for given computational problems.",
            },
            {
              code: "CLO2",
              statement:
                "Analyze the efficiency of common algorithms using asymptotic notation.",
            },
          ],
          weekly_plan: [
            {
              week: "Week 1",
              topics: "Abstract data types and complexity analysis",
              activities: "Lecture and worked examples",
              assessment: "Seatwork",
            },
            {
              week: "Week 2",
              topics: "Stacks and queues",
              activities: "Coding laboratory",
              assessment: "Machine problem 1",
            },
          ],
          references: [
            {
              citation:
                "Goodrich, M. Data Structures and Algorithms in Java. Wiley.",
            },
          ],
        },
      },
    ],
  },
  {
    courseCode: "IS 205",
    title: "Information Management",
    units: 3,
    classComponents: [
      { type: ClassType.LECTURE, hours: 2 },
      { type: ClassType.LAB, hours: 2 },
      { type: ClassType.ONLINE, hours: 1 },
    ],
    curriculumKey: "obe_2024",
    instructors: ["usr_instructor_lara_cruz"],
    syllabi: [
      {
        academicYear: "2024-2025",
        semester: "2nd Semester",
        yearLevel: 2,
        status: SyllabusStatus.APPROVED,
        templateKey: "obe_v1",
        approvedBy: "Dean",
        approvedAt: new Date("2025-03-18T09:15:00.000Z"),
        archived: true,
        selectedProgramOutcomes: poByIds("PO4", "PO5", "PO6"),
        contentSeed: {
          consultation_schedule: "Fridays, 8:00 AM to 10:00 AM",
          consultation_room: "Faculty Cubicle 2",
          course_description:
            "Introduces data modeling, relational databases, SQL, and data governance practices.",
          course_requirements:
            "Database design exercises, laboratory tasks, exams, and a mini project.",
          grading_policy:
            "Lecture 30%, laboratory 40%, exams 20%, project 10%.",
          course_learning_outcomes: [
            {
              code: "CLO1",
              statement:
                "Design normalized relational database schemas for organizational scenarios.",
            },
          ],
          weekly_plan: [
            {
              week: "Week 1",
              topics: "Data, information, and database systems",
              activities: "Lecture discussion",
              assessment: "Quiz 1",
            },
          ],
          references: [
            {
              citation:
                "Coronel, C. Database Systems: Design, Implementation, & Management. Cengage.",
            },
          ],
        },
      },
    ],
  },
  {
    courseCode: "LIS 210",
    title: "Organization of Information",
    units: 3,
    classComponents: [{ type: ClassType.LECTURE, hours: 3 }],
    curriculumKey: "cmo_blis",
    instructors: ["usr_instructor_anna_reyes"],
    syllabi: [
      {
        academicYear: "2023-2024",
        semester: "2nd Semester",
        yearLevel: 2,
        status: SyllabusStatus.APPROVED,
        templateKey: "obe_v1",
        approvedBy: "College Secretary",
        approvedAt: new Date("2024-03-12T03:00:00.000Z"),
        deprecated: true,
        selectedProgramOutcomes: poByIds("PO9", "PO10"),
        contentSeed: {
          consultation_schedule: "Mondays, 1:00 PM to 2:00 PM",
          consultation_room: "Library Sciences Office",
          course_description:
            "Examines principles of classification, cataloging, subject analysis, and access points for information resources.",
          course_requirements:
            "Cataloging exercises, classification drills, and final portfolio.",
          grading_policy: "Exercises 50%, exams 30%, portfolio 20%.",
          course_learning_outcomes: [
            {
              code: "CLO1",
              statement:
                "Apply standard organization principles to print and digital information resources.",
            },
          ],
          weekly_plan: [
            {
              week: "Week 1",
              topics: "Introduction to organization of information",
              activities: "Lecture discussion",
              assessment: "Recitation",
            },
          ],
          references: [
            {
              citation:
                "Taylor, A. G. Introduction to Cataloging and Classification. Libraries Unlimited.",
            },
          ],
        },
      },
    ],
  },
];

function buildSyllabusContents(structure, contentSeed) {
  const contents = initializeSyllabusContent(structure);

  for (const [key, value] of Object.entries(contentSeed)) {
    contents[key] = value;
  }

  return contents;
}

async function cleanDatabase() {
  await prisma.activityLogs.deleteMany();
  await prisma.syllabus.deleteMany();
  await prisma.classComponent.deleteMany();
  await prisma.courses.deleteMany();
  await prisma.curriculum.deleteMany();
  await prisma.program.deleteMany();
  await prisma.template.deleteMany();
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

async function seedInstructors() {
  const instructors = {};

  for (const instructor of INSTRUCTORS) {
    instructors[instructor.id] = await prisma.user.upsert({
      where: { id: instructor.id },
      update: {
        name: instructor.name,
        email: instructor.email,
        image: instructor.image,
        role: "INSTRUCTOR",
      },
      create: {
        ...instructor,
        role: "INSTRUCTOR",
      },
    });
  }

  return instructors;
}

async function seedTemplates() {
  const templates = {};

  for (const template of TEMPLATE_SEED) {
    const { key, ...data } = template;
    const record = await prisma.template.create({ data });
    templates[key] = record;
  }

  return templates;
}

async function seedCourses({ curricula }) {
  const courses = {};

  for (const course of COURSE_SEED) {
    const firstSyllabus = course.syllabi[0];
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
            yearLevel: [firstSyllabus.yearLevel],
            semester: firstSyllabus.semester,
            curriculum: {
              connect: { id: curricula[course.curriculumKey].id },
            },
            instructors: {
              connect: course.instructors.map((id) => ({ id })),
            },
          },
        },
      },
    });

    courses[course.courseCode] = record;
  }

  return courses;
}

async function seedSyllabi({ courses, curricula, templates }) {
  for (const course of COURSE_SEED) {
    for (const syllabus of course.syllabi) {
      const template = templates[syllabus.templateKey];
      const contents = buildSyllabusContents(
        template.structure,
        syllabus.contentSeed,
      );

      await prisma.syllabus.create({
        data: {
          academicYear: syllabus.academicYear,
          semester: syllabus.semester,
          yearLevel: syllabus.yearLevel,
          status: syllabus.status,
          archived: syllabus.archived ?? false,
          deprecated: syllabus.deprecated ?? false,
          contents,
          selectedProgramOutcomes: syllabus.selectedProgramOutcomes ?? null,
          template: {
            connect: { id: template.id },
          },
          courses: {
            connect: { id: courses[course.courseCode].id },
          },
          curriculum: {
            connect: { id: curricula[course.curriculumKey].id },
          },
        },
      });
    }
  }
}

async function main() {
  console.log("Cleaning database...");
  await cleanDatabase();

  console.log("Seeding programs...");
  const programs = await seedPrograms();

  console.log("Seeding curricula...");
  const curricula = await seedCurricula();

  console.log("Seeding instructors...");
  const instructors = await seedInstructors();

  console.log("Seeding templates...");
  const templates = await seedTemplates();

  console.log("Seeding courses...");
  const courses = await seedCourses({ curricula });

  console.log("Seeding syllabi...");
  await seedSyllabi({ courses, curricula, templates });

  console.log(
    `Seeding complete: ${Object.keys(programs).length} programs, ${
      Object.keys(curricula).length
    } curricula, ${Object.keys(instructors).length} instructors, ${
      Object.keys(templates).length
    } templates, ${Object.keys(courses).length} courses, and ${COURSE_SEED.reduce(
      (total, course) => total + course.syllabi.length,
      0,
    )} syllabi.`,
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
