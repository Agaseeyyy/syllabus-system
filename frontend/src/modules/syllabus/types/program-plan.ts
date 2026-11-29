/**
 * Minimal program shape the import-syllabus flow needs to render its
 * program picker. Structurally satisfied by the courses module's
 * `ProgramPlanOption`; declared locally so syllabus stays within its module
 * boundary.
 */
export type ProgramPlanOption = {
  id: string;
  name: string;
  program?: { id: string; name: string };
};
