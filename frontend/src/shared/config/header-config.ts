export const headerConfig: Record<
  string,
  {
    title: string;
    description: string;
    searchPlaceholder?: string;
    showSystemStatus?: boolean;
  }
> = {
  // ─── Instructor routes ─────────────────────────────────────────────────────
  "/instructors/dashboard": {
    title: "Dashboard",
    description: "Overview of your syllabus activity.",
  },
  "/instructors/syllabi-list": {
    title: "Syllabi List",
    description: "View and manage all your course syllabi in one place.",
  },
  "/instructors/draft-syllabus": {
    title: "Draft Syllabus",
    description: "Continue working on your unfinished syllabi.",
  },
  "/instructors/create-syllabus": {
    title: "Create Syllabus",
    description: "Build a new syllabus from scratch or from a template.",
  },
  "/instructors/template-library": {
    title: "Template Library",
    description: "Manage and use template libraries for syllabus formatting.",
  },
  "/instructors/repository": {
    title: "Historical Syllabus Archive",
    description:
      "Browse and retrieve past syllabi records for accreditation and review.",
  },
  "/instructors/courses": {
    title: "My Handle Courses",
    description: "Manage courses you are teaching.",
  },

  // ─── Program Chair routes ──────────────────────────────────────────────────
  "/program-chair/dashboard": {
    title: "Dashboard Overview",
    description: "Here's what's happening today.",
  },
  "/program-chair/courses": {
    title: "Courses & Curricula",
    description:
      "Manage academic course records, curriculum mappings, and instructor assignments.",
  },
  "/program-chair/curricula": {
    title: "Curricula",
    description: "Manage academic programs and curriculum course mappings.",
  },
  "/program-chair/review-queue": {
    title: "Review Queue",
    description: "Syllabi awaiting your review and approval.",
  },
  "/program-chair/repository": {
    title: "Course Repository",
    description: "Master syllabi files for all courses in your program.",
  },
  "/program-chair/faculty": {
    title: "Faculty Management",
    description: "Manage faculty members, assignments, and progress.",
  },

  // ─── Dean's Staff routes ───────────────────────────────────────────────────
  "/dean-staff/dashboard": {
    title: "Dean Staff Dashboard",
    description: "Final document control and syllabus workflow management.",
    searchPlaceholder: "Search by course or faculty...",
    showSystemStatus: false,
  },
  "/dean-staff/courses": {
    title: "Courses & Curricula",
    description:
      "Manage academic course records, curriculum mappings, and instructor assignments.",
  },
  "/dean-staff/curricula": {
    title: "Curricula",
    description: "Manage academic programs and curriculum course mappings.",
  },
  "/dean-staff/finalization-queue": {
    title: "Finalization Queue",
    description:
      "Process PC-approved syllabi for final formatting and watermarking.",
    searchPlaceholder: "Search course code or faculty...",
    showSystemStatus: false,
  },
  "/dean-staff/template-library": {
    title: "Template Library",
    description: "Manage and use template libraries for syllabus formatting.",
  },
};
