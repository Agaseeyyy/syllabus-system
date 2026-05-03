/** Read-only syllabus section; mirrors editable shapes where useful (e.g. table). */
export type LockedBlock =
  | {
      kind: "locked";
      label: string;
      variant: "paragraph";
      content: string;
    }
  | {
      kind: "locked";
      label: string;
      variant: "list";
      content: string;
    }
  | {
      kind: "locked";
      label: string;
      variant: "table";
      columns: string[];
      rows: string[][];
    };

export type FieldBlock = {
  kind: "fields";
  label: string;
  fields: {
    key: string;
    label: string;
    type: "text" | "number" | "multiline";
    value: string;
  }[];
};

export type ListBlock = {
  kind: "list";
  label: string;
  ordered: boolean;
  items: string[];
};

export type TableBlock = {
  kind: "table";
  label: string;
  columns: string[];
  rows: string[][];
  /** Same length as `columns`; `true` = read-only (from template `fields[].locked`) */
  columnLocked?: boolean[];
};

export type ApprovalBlock = {
  kind: "approval";
  label: string;
  fields: { role: string; name: string; designation: string }[];
};

export type SyllabusBlock =
  | LockedBlock
  | FieldBlock
  | ListBlock
  | TableBlock
  | ApprovalBlock;

// ─── Sidebar ──────────────────────────────────────────────────────────────────

export type SectionStatus = "done" | "active" | "empty";

export type SidebarItem = {
  id: string;
  label: string;
  status: SectionStatus;
};

export type SidebarGroup = {
  id: string;
  label: string;
  locked?: boolean;
  items: SidebarItem[];
};

// ─── AI ───────────────────────────────────────────────────────────────────────

export type AISuggestion = {
  id: number;
  relevance: string | null;
  text: string;
};
