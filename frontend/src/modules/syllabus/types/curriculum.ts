/**
 * Minimal curriculum shape the import-syllabus flow needs to render its
 * curriculum picker. Structurally satisfied by the courses module's
 * `CurriculumOption`; declared locally so syllabus stays within its module
 * boundary.
 */
export type CurriculumOption = {
  id: string;
  name: string;
  program?: { id: string; name: string };
};
