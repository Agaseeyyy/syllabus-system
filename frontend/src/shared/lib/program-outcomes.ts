export type ProgramOutcome = {
  id: string;
  label: string;
  description: string;
};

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
    description: "Understand best practices and standards and their applications.",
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
