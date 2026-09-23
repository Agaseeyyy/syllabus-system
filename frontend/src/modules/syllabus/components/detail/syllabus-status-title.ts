const STATUS_TITLES: Record<string, string> = {
  DRAFT: "Draft Syllabus",
  PENDING: "Syllabus Under Review",
  REVISION: "Syllabus Under Revision",
  APPROVED: "Approved Syllabus",
};

export function syllabusStatusTitle(status: string | undefined): string {
  return STATUS_TITLES[status ?? ""] ?? "Syllabus";
}
