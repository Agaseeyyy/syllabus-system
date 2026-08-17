export type CommentAnchor = {
  pageNumber: number;
  selectedText: string;
  sectionPath?: string;
  boundingRect?: { top: number; left: number; width: number; height: number; pageNumber: number };
  rects?: Array<{ top: number; left: number; width: number; height: number; pageNumber: number }>;
};

export type RevisionNote = {
  sectionPath: string;
  message: string;
  anchorJson?: CommentAnchor;
};

export type ActivityLog = {
  id: string;
  action: string;
  note: string | null;
  sectionPath: string | null;
  anchorJson?: CommentAnchor | null;
  changes: unknown;
  resolvedById: string | null;
  createdAt: string;
  actor?: { name?: string | null; image?: string | null } | null;
};

/** Minimal shape needed to render a comment highlight in the PDF viewer. */
export type PdfComment = {
  id: string;
  note?: string | null;
  anchorJson?: CommentAnchor | null;
};
