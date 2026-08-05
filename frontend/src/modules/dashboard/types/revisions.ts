// Types for the Program Chair dashboard's recent revisions table.

export type RevisionStatus = "Pending Review" | "Revision Req." | "Approved";

export interface SyllabusRevision {
  id: string;
  course: string;
  faculty: string;
  lastModified: string;
  status: RevisionStatus;
  actionLabel: string;
  actionHref: string;
}
