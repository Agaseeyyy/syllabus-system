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
    description: "Create a new syllabus from templates or from scratch.",
  },
  "/instructors/template-library": {
    title: "Template Library",
    description: "Manage and use template libraries for syllabus formatting.",
  },
  "/instructors/repository": {
    title: "Repository",
    description:
      "Browse and retrieve past syllabi records for accreditation and review.",
  },
  "/instructors/courses": {
    title: "My Courses",
    description: "Manage courses you are teaching.",
  },

  // ─── Program Chair routes ──────────────────────────────────────────────────
  "/program-chair/dashboard": {
    title: "Dashboard",
    description: "Overview of program compliance, faculty submissions, and recent syllabus revisions.",
  },
  "/program-chair/courses": {
    title: "Courses",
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
    title: "Repository",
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
  "/dean-staff/print-queue": {
    title: "Print Queue",
    description:
      "Review PC-approved syllabi for format and standards alignment, then print and mark them checked.",
    searchPlaceholder: "Search course code or faculty...",
    showSystemStatus: false,
  },
  "/dean-staff/template-library": {
    title: "Template Library",
    description: "Manage and use template libraries for syllabus formatting.",
  },
  "/program-chair/template-library": {
    title: "Template Library",
    description: "Manage and use template libraries for syllabus formatting.",
  },
  "/program-chair/syllabi-list": {
    title: "Syllabi List",
    description: "View and manage all your course syllabi in one place.",
  },
  "/program-chair/syllabi-list/create-syllabus": {
    title: "Create Syllabus",
    description: "Create a new syllabus from templates or from scratch.",
  },
  "/dean-staff/faculty": {
    title: "Faculty Management",
    description: "Manage faculty members, assignments, and progress.",
  },
  "/dean-staff/repository": {
    title: "Repository",
    description: "Browse and retrieve past syllabi records for accreditation and review.",
  },
  "/dean-staff/settings": {
    title: "Settings",
    description: "Configure system-wide academic settings.",
  },
  "/program-chair/settings": {
    title: "Settings",
    description: "Configure system-wide academic settings.",
  },

  // ─── Admin routes ──────────────────────────────────────────────────────────
  "/admin/courses": {
    title: "Courses & Curricula",
    description:
      "Manage academic course records, curriculum mappings, and instructor assignments.",
  },
  "/admin/curricula": {
    title: "Curricula",
    description: "Manage academic programs and curriculum course mappings.",
  },
  "/admin/template-library": {
    title: "Template Library",
    description: "Manage and use template libraries for syllabus formatting.",
  },
  "/admin/repository": {
    title: "Repository",
    description:
      "Browse and retrieve past syllabi records for accreditation and review.",
  },
  "/admin/dashboard": {
    title: "Admin Dashboard",
    description: "System-wide oversight of users, syllabi, book sync, and AI config.",
  },
  "/admin/audit-logs": {
    title: "Audit Logs",
    description: "System audit trail and syllabus activity history.",
  },
  "/admin/book-sync": {
    title: "Book Sync",
    description: "Monitor and manage repository book synchronization.",
  },
  "/admin/api-keys": {
    title: "AI & API Keys",
    description: "Manage the LLM provider, model, API key, and monitor credits.",
  },
  "/admin/users": {
    title: "User Management",
    description: "Manage user accounts and role assignments.",
  },
  "/admin/settings": {
    title: "Settings",
    description: "Configure system-wide academic settings.",
  },
};
