import type { CopilotContext, ProgramOutcome, Suggestion } from "./types";

export const PROGRAM_OUTCOMES: ProgramOutcome[] = [
  {
    id: "PO1",
    label: "Computing, science, and mathematics",
    description:
      "Apply knowledge of computing, science and mathematics appropriate to the discipline.",
  },
  {
    id: "PO2",
    label: "Best practices and standards",
    description:
      "Understand best practices and standards and their applications.",
  },
  {
    id: "PO3",
    label: "Complex problem analysis",
    description:
      "Analyze complex problems, and identify and define the computing requirements appropriate to its solution.",
  },
  {
    id: "PO4",
    label: "User needs and systems",
    description:
      "Identify and analyze user needs and take them into account in the selection, creation, evaluation and administration of computer-based systems.",
  },
  {
    id: "PO5",
    label: "IT solution integration",
    description:
      "Integrate IT-based solutions into the user environment effectively.",
  },
  {
    id: "PO6",
    label: "Current IT tools and practices",
    description:
      "Apply knowledge through the use of current techniques, skills, tools and practices necessary for the IT solutions.",
  },
  {
    id: "PO7",
    label: "Team roles and leadership",
    description:
      "Function effectively as a member or leader of a development team recognizing the different roles within a team to accomplish a common goal.",
  },
  {
    id: "PO8",
    label: "IT project planning",
    description: "Assist in the creation of an effective IT project plan.",
  },
  {
    id: "PO9",
    label: "Computing impact",
    description:
      "Analyze the local and global impact computing information technology on individuals, organizations, and society.",
  },
  {
    id: "PO10",
    label: "Professional responsibilities",
    description:
      "Understand professions, ethical, legal, security and social issues and responsibilities in the utilization of information technology.",
  },
];

export const MOCK_SUGGESTIONS: Record<CopilotContext, Suggestion[]> = {
  framework: [
    {
      id: "framework-1",
      title: "CO1: Analyze computing requirements",
      body:
        "Analyze user needs and computing constraints to define accurate software requirements for a given problem.",
      target: "framework",
      tags: ["PO3", "PO4"],
    },
    {
      id: "framework-2",
      title: "CO2: Design a secure solution",
      body:
        "Design a computing solution that applies appropriate data structures, security practices, and usability considerations.",
      target: "framework",
      tags: ["PO2", "PO5", "PO10"],
    },
    {
      id: "framework-3",
      title: "CO3: Apply current IT practices",
      body:
        "Apply current development tools, techniques, and standards to implement an IT-based solution.",
      target: "framework",
      tags: ["PO1", "PO6"],
    },
    {
      id: "framework-4",
      title: "CO4: Plan and collaborate on project work",
      body:
        "Prepare project tasks, team roles, and implementation milestones that support delivery of an effective IT solution.",
      target: "framework",
      tags: ["PO7", "PO8"],
    },
    {
      id: "framework-5",
      title: "CO5: Evaluate technology impact",
      body:
        "Evaluate the ethical, social, legal, security, local, and global impact of an IT solution.",
      target: "framework",
      tags: ["PO9", "PO10"],
    },
  ],
  tlm: [
    {
      id: "tlm-1",
      title: "Early concept-to-practice sequence",
      body:
        "Start with concept review, then move into guided analysis, short laboratory practice, and a formative checkpoint before the major task.",
      target: "tlm",
      tags: ["Weeks 2-4", "CO1"],
    },
    {
      id: "tlm-2",
      title: "Project milestone alignment",
      body:
        "Add a design critique and prototype review before final implementation so assessment evidence is visible before submission.",
      target: "tlm",
      tags: ["CO2", "Assessment"],
    },
  ],
  requirements: [
    {
      id: "requirements-1",
      title: "Balanced course requirements",
      body:
        "Require quizzes, laboratory outputs, a documented course project, peer review participation, and a final practical examination.",
      target: "requirements",
      tags: ["Assessment", "Evidence"],
    },
    {
      id: "requirements-2",
      title: "Project documentation requirement",
      body:
        "Include a concise technical report with problem statement, design decisions, testing evidence, and ethical considerations.",
      target: "requirements",
      tags: ["PO4", "PO5"],
    },
  ],
  unsupported: [],
};

export const CONTEXT_COPY: Record<
  CopilotContext,
  { title: string; description: string }
> = {
  framework: {
    title: "Course outcome suggestions",
    description:
      "Mock CO suggestions based on the selected program outcomes for this curriculum framework.",
  },
  tlm: {
    title: "TLM alignment ideas",
    description:
      "Mock teaching-learning matrix ideas based on the active course outcomes and assessment flow.",
  },
  requirements: {
    title: "Course requirement ideas",
    description:
      "Mock requirement suggestions that keep assessment evidence aligned with outcomes.",
  },
  unsupported: {
    title: "AI suggestions",
    description:
      "Open Curriculum Framework, TLM, or Course Requirements to see context-aware suggestions.",
  },
};
