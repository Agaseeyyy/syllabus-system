// Shared types and panel prop interface for the workspace review panel.

import type { CommentAnchor, PdfComment } from "@/modules/syllabus/actions/approval.action";

export type WorkspaceRole = "dean-staff" | "program-chair";

export interface WorkspaceChecklistItem {
  id: string;
  label: string;
  description: string;
  action?: string;
  badge?: string;
}

/** A revision comment staged locally, not yet submitted to the syllabus. */
export interface DraftComment {
  id: string;
  anchor: CommentAnchor;
  message: string;
}

export interface PanelContentProps {
  checkedItems: string[];
  rejectReason: string;
  onToggleItem: (id: string) => void;
  onRejectReasonChange: (value: string) => void;
  /** Syllabus id, when the workspace is bound to a specific syllabus. */
  id?: string;
  /** Syllabus review status (e.g. PENDING, DRAFT, REVISION, APPROVED). */
  status?: string;
  /** Syllabus course code, when the workspace is bound to a syllabus. */
  courseCode?: string;
  /** Syllabus course title, when the workspace is bound to a syllabus. */
  courseTitle?: string;
  /** Persisted revision comments on the syllabus. */
  comments?: PdfComment[];
  /** Comments staged locally, awaiting batch submission. */
  draftComments?: DraftComment[];
  /** Removes a staged draft comment. */
  onRemoveDraft?: (id: string) => void;
}
