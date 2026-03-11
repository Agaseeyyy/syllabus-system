import type {
  SyllabusBlock,
  FieldBlock,
  SidebarGroup,
  AISuggestion,
} from "./types";

export const INITIAL_BLOCKS: Record<string, SyllabusBlock> = {
  // ── Locked Institutional
  vision: {
    kind: "locked",
    label: "Vision",
    variant: "paragraph",
    content:
      "The College of Computer Studies envisions itself as a center of excellence in computing education, research, and extension, producing globally competitive, morally upright, and socially responsible IT professionals.",
  },
  mission: {
    kind: "locked",
    label: "Mission",
    variant: "paragraph",
    content:
      "The College of Computer Studies is committed to providing quality computing education through innovative teaching, relevant research, and community engagement, developing competent and ethical computing professionals who contribute to national and global development.",
  },
  quality_policy: {
    kind: "locked",
    label: "Quality and Environmental Policy",
    variant: "paragraph",
    content:
      "Camarines Sur Polytechnic Colleges is committed to provide quality and relevant education and training, research, and extension services responsive to the needs of industry and community within the context of sustainable development.",
  },
  goals_objectives: {
    kind: "locked",
    label: "Goals and Objectives",
    variant: "list",
    content: [
      "Provide quality computing education aligned with industry standards.",
      "Foster a culture of research, innovation, and lifelong learning.",
      "Develop graduates with strong technical, ethical, and professional competencies.",
      "Engage in community service and extension activities.",
    ].join("\n"),
  },
  core_values: {
    kind: "locked",
    label: "Core Values",
    variant: "list",
    content: ["Integrity", "Excellence", "Service", "Innovation", "Teamwork"].join("\n"),
  },
  ccs_general: {
    kind: "locked",
    label: "CCS General Objectives",
    variant: "paragraph",
    content:
      "The CCS aims to produce graduates who are equipped with the knowledge, skills, and values necessary to succeed in the computing industry and contribute meaningfully to society.",
  },
  ccs_specific: {
    kind: "locked",
    label: "CCS Specific Objectives",
    variant: "list",
    content: [
      "Equip students with foundational and advanced computing knowledge.",
      "Develop problem-solving and analytical thinking skills.",
      "Instill professional ethics and social responsibility.",
      "Prepare students for industry certifications and higher education.",
    ].join("\n"),
  },

  // ── Section I: Course Information
  course_info: {
    kind: "fields",
    label: "Course Information",
    fields: [
      {
        key: "degree_program",
        label: "Degree Program",
        type: "text",
        value: "Bachelor of Science in Information Technology",
      },
      { key: "course_code", label: "Course Code", type: "text", value: "ITEC 321" },
      {
        key: "course_name",
        label: "Course Name",
        type: "text",
        value: "Web Systems and Technologies",
      },
      { key: "credit_units", label: "Credit Units", type: "number", value: "3" },
      { key: "lecture_hours", label: "Lecture Hours", type: "number", value: "2" },
      { key: "lab_hours", label: "Laboratory Hours", type: "number", value: "3" },
      {
        key: "prerequisite",
        label: "Pre/Co-Requisite",
        type: "text",
        value: "ITEC 211",
      },
      {
        key: "consultation_hours",
        label: "Consultation Hours",
        type: "multiline",
        value: "Monday & Wednesday, 1:00 PM – 3:00 PM",
      },
      {
        key: "instructor_email",
        label: "Instructor Email",
        type: "text",
        value: "instructor@cspc.edu.ph",
      },
    ],
  } satisfies FieldBlock,

  // ── Section II: Course Description
  course_desc: {
    kind: "fields",
    label: "Course Description",
    fields: [
      {
        key: "description",
        label: "Course Description",
        type: "multiline",
        value:
          "This course provides a comprehensive study of web systems and technologies, covering the fundamentals of client-side and server-side development. Topics include HTML, CSS, JavaScript, and modern frameworks used in building responsive and dynamic web applications.",
      },
    ],
  } satisfies FieldBlock,

  // ── Section III: Outcome-Based Curriculum Framework
  outcome_framework: {
    kind: "table",
    label: "Outcome-Based Curriculum Framework",
    columns: [
      "Core Values",
      "Institutional Learning Outcomes (ILO)",
      "Program Educational Objectives (PEO)",
      "Program Outcomes (PO)",
      "Course Outcomes (CO)",
    ],
    rows: [
      [
        "Excellence",
        "ILO1: Critical thinking and problem solving",
        "PEO1: Apply technical knowledge to real-world problems",
        "PO1: Apply knowledge of computing fundamentals",
        "CO1: Build functional web applications using modern tools",
      ],
      [
        "Integrity",
        "ILO2: Ethical and professional practice",
        "PEO2: Demonstrate professional and ethical responsibility",
        "PO2: Understand professional, ethical, legal issues",
        "CO2: Apply web security best practices",
      ],
      [
        "Service",
        "ILO3: Community and social responsibility",
        "PEO3: Engage in community-oriented projects",
        "PO3: Assess the impact of computing on society",
        "CO3: Develop accessible and inclusive web solutions",
      ],
    ],
  },

  // ── Section IV: Teaching–Learning Matrix
  teaching_matrix: {
    kind: "table",
    label: "Teaching–Learning Matrix",
    columns: [
      "Duration",
      "Course Outcomes",
      "Learning Objectives",
      "Course Contents",
      "Teaching & Learning Activities (Onsite)",
      "Teaching & Learning Activities (Offsite)",
      "Assessment Tasks",
    ],
    rows: [
      [
        "Week 1",
        "CO1",
        "Understand the structure of the web",
        "Introduction to Web Technologies; HTTP, DNS, Browsers",
        "Lecture, Discussion",
        "Self-paced reading via LMS",
        "Quiz, Participation",
      ],
      [
        "Week 2–3",
        "CO1 CO2",
        "Apply HTML and CSS fundamentals",
        "HTML5 Structure; CSS3 Styling; Responsive Design",
        "Live coding, Lab activity",
        "Video lectures, LMS exercises",
        "Lab output, Quiz",
      ],
      [
        "Week 4–5",
        "CO1 CO2",
        "Implement JavaScript in web pages",
        "JavaScript Basics; DOM Manipulation; Events",
        "Pair programming, Demonstration",
        "Module-based learning",
        "Lab output, Quiz",
      ],
      [
        "Week 6–7",
        "CO2 CO3",
        "Use a front-end framework",
        "Introduction to React; Components; Props and State",
        "Project-based learning",
        "Video lectures, research",
        "Mini project",
      ],
      [
        "Week 8",
        "CO1 CO2 CO3",
        "Midterm examination",
        "Midterm Coverage",
        "Written and practical exam",
        "Review via LMS",
        "Midterm Exam",
      ],
    ],
  },

  // ── Section V: Course Requirements
  course_requirements: {
    kind: "table",
    label: "Course Requirements",
    columns: ["Grading Period", "Project / Product / Performance", "Time Frame"],
    rows: [
      ["Midterm", "Web Front-End Development Project", "January – March 2026"],
      ["Finals", "Full-Stack Web Application", "March – May 2026"],
    ],
  },

  // ── Section VI: Grading System
  grading_criteria: {
    kind: "table",
    label: "Grading Criteria",
    columns: ["Criteria", "Weight"],
    rows: [
      ["Class Standing (Quizzes, Activities, Attendance)", "40%"],
      ["Examination (Midterm / Final)", "30%"],
      ["Project / Output", "30%"],
    ],
  },
  grading_formula: {
    kind: "fields",
    label: "Grading Formula",
    fields: [
      {
        key: "midterm_formula",
        label: "Midterm Grade Formula",
        type: "multiline",
        value: "Midterm Grade = Class Standing (0.40) + Midterm Exam (0.30) + Midterm Project (0.30)",
      },
      {
        key: "final_formula",
        label: "Final Grade Formula",
        type: "multiline",
        value: "Final Grade = Class Standing (0.40) + Final Exam (0.30) + Final Project (0.30)",
      },
      {
        key: "semestral_formula",
        label: "Semestral Grade Formula",
        type: "text",
        value: "Semestral Grade = Midterm Grade (0.40) + Final Grade (0.60)",
      },
    ],
  } satisfies FieldBlock,

  // ── Section VII: Course Resources
  instructional_tools: {
    kind: "list",
    label: "Instructional Tools",
    ordered: false,
    items: [
      "CSPC LeOns LMS",
      "Google Meet / Zoom",
      "Visual Studio Code",
      "PowerPoint Presentations",
      "Video Lectures",
      "GitHub",
    ],
  },
  references: {
    kind: "list",
    label: "References",
    ordered: true,
    items: [
      "Duckett, J. (2014). HTML & CSS: Design and Build Websites. Wiley.",
      "Duckett, J. (2014). JavaScript & JQuery: Interactive Front-End Web Development. Wiley.",
      "Flanagan, D. (2020). JavaScript: The Definitive Guide (7th ed.). O'Reilly Media.",
    ],
  },

  // ── Section VIII: Classroom Policies
  classroom_policies: {
    kind: "list",
    label: "Classroom Policies",
    ordered: true,
    items: [
      "Students must attend at least 80% of all scheduled classes to be eligible for final examination.",
      "All requirements must be submitted on or before the deadline. Late submissions will incur corresponding deductions.",
      "Academic dishonesty, including plagiarism and cheating, will result in automatic failure of the requirement.",
      "Students must wear their school uniform and ID during face-to-face classes.",
      "Mobile phones must be kept on silent mode and used only for academic purposes during class hours.",
      "Students are expected to observe courtesy and respect toward the instructor and fellow students at all times.",
    ],
  },

  // ── Section IX: Approval
  approval: {
    kind: "approval",
    label: "Approval",
    fields: [
      { role: "Prepared by", name: "", designation: "Instructor" },
      { role: "Reviewed by", name: "", designation: "Program Chair" },
      { role: "Approved by", name: "", designation: "Dean, CCS" },
    ],
  },
};

export const INITIAL_SIDEBAR: SidebarGroup[] = [
  {
    id: "institutional",
    label: "Institutional Sections",
    locked: true,
    items: [
      { id: "vision", label: "Vision", status: "done" },
      { id: "mission", label: "Mission", status: "done" },
      { id: "quality_policy", label: "Quality & Environmental Policy", status: "done" },
      { id: "goals_objectives", label: "Goals and Objectives", status: "done" },
      { id: "core_values", label: "Core Values", status: "done" },
      { id: "ccs_general", label: "CCS General Objectives", status: "done" },
      { id: "ccs_specific", label: "CCS Specific Objectives", status: "done" },
    ],
  },
  {
    id: "course_content",
    label: "Course Content",
    items: [
      { id: "course_info", label: "I. Course Information", status: "done" },
      { id: "course_desc", label: "II. Course Description", status: "done" },
      { id: "outcome_framework", label: "III. Outcome-Based Framework", status: "active" },
      { id: "teaching_matrix", label: "IV. Teaching–Learning Matrix", status: "empty" },
      { id: "course_requirements", label: "V. Course Requirements", status: "empty" },
    ],
  },
  {
    id: "grading_resources",
    label: "Grading & Resources",
    items: [
      { id: "grading_criteria", label: "VI-A. Grading Criteria", status: "empty" },
      { id: "grading_formula", label: "VI-B. Grading Formula", status: "empty" },
      { id: "instructional_tools", label: "VII-A. Instructional Tools", status: "empty" },
      { id: "references", label: "VII-B. References", status: "empty" },
      { id: "classroom_policies", label: "VIII. Classroom Policies", status: "empty" },
      { id: "approval", label: "IX. Approval Section", status: "empty" },
    ],
  },
];

export const INITIAL_AI_SUGGESTIONS: AISuggestion[] = [
  {
    id: 1,
    relevance: "High Relevance",
    text: "Analyze ethical issues related to computing technology and its impact on society.",
  },
  {
    id: 2,
    relevance: null,
    text: "Identify common computer hardware components and explain their functions within a system.",
  },
];
