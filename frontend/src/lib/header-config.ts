export const headerConfig: Record<
  string,
  { title: string; description: string }
> = {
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
    description: "Browse and use pre-built syllabus templates.",
  },
  "/instructors/repository": {
    title: "Historical Syllabus Archive",
    description:
      "Browse and retrieve past syllabi records for accreditation and review.",
  },
};
