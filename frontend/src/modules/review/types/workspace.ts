// Shared types and panel prop interface for the workspace review panel.

export type WorkspaceRole = "dean-staff" | "program-chair";

export interface WorkspaceChecklistItem {
  id: string;
  label: string;
  description: string;
  action?: string;
  badge?: string;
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
}
