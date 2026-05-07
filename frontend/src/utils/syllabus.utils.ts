import {
  TemplateLoop,
  TemplateStructure,
} from "@/app/instructors/(main)/template-library/type";
import type {
  LockedBlock,
  SidebarGroup,
} from "@/app/instructors/syllabi-list/[id]/types";
import { toSafeHeaderCase } from "@/lib/utils";

// --- Sidebar Helpers
export function transformStructureToSidebar({
  structure,
}: {
  structure: TemplateStructure;
}) {
  const sidebar: SidebarGroup[] = [
    {
      id: "locked_sections",
      label: "Locked Sections",
      locked: true,
      items: [],
    },
    {
      id: "editable_sections",
      label: "Editable Sections",
      locked: false,
      items: [],
    },
  ];

  const pushItem = (id: string, isLocked: boolean) => {
    sidebar[isLocked ? 0 : 1].items.push({
      id,
      label: toSafeHeaderCase(id),
      status: isLocked ? "done" : "empty",
    });
  };

  structure?.variables?.forEach((v) => pushItem(v.name, !!v.locked));
  structure?.loops?.forEach((l) => {
    const isLocked = !!l.fields?.length && l.fields.every((f) => f.locked);
    pushItem(l.name, isLocked);
  });

  return sidebar;
}

/** Section order follows the sidebar: groups top-to-bottom, items within each group */
export function flattenSidebarSectionIds(groups: SidebarGroup[]): string[] {
  return groups.flatMap((g) => g.items.map((item) => item.id));
}

// --- Section Locking Helpers
export function deriveSectionLocksFromStructure(
  structure: TemplateStructure,
): Record<string, boolean> {
  const locks: Record<string, boolean> = {};

  structure.variables?.forEach((variable) => {
    locks[variable.name] = !!variable.locked;
  });

  structure.loops?.forEach((loop) => {
    locks[loop.name] =
      loop.fields?.length > 0 && loop.fields.every((field) => field.locked);
  });
  return locks;
}

// --- Block Building Helpers
/** Generate a block for simple text strings (Locked Paragraph or Editable Multiline) */
function buildStringBlock(key: string, value: string, isLocked: boolean) {
  const label = toSafeHeaderCase(key);

  if (isLocked) {
    return {
      kind: "locked",
      label,
      variant: "paragraph",
      content: value,
    } as LockedBlock;
  }

  return {
    kind: "fields",
    label,
    fields: [{ key, label, type: "multiline", value }],
  };
}

/** Generate a block for arrays (Locked List/Table or Editable List/Table) */
function buildArrayBlock(
  key: string,
  value: any[],
  loopDef: TemplateLoop | undefined,
  isLocked: boolean,
) {
  const label = toSafeHeaderCase(key);

  // If array is totally empty, return a safe empty table
  if (value.length === 0) {
    return isLocked
      ? { kind: "locked", label, variant: "paragraph", content: "" }
      : { kind: "table", label, columns: ["Data"], rows: [] };
  }

  // Determine columns from the template definition OR infer from the data itself
  const columns =
    loopDef?.fields?.map((f) => f.name) || Object.keys(value[0] || {});
  const columnLocks =
    loopDef?.fields?.map((f) => !!f.locked) || columns.map(() => false);
  const hasPartialLocks = columnLocks.some(Boolean);

  // List
  if (columns.length === 1) {
    const colName = columns[0];
    const items = value.map((item) => String(item?.[colName] ?? ""));

    return isLocked
      ? {
          kind: "locked",
          label,
          variant: "list",
          content: items.filter(Boolean).join("\n"),
        }
      : { kind: "list", label, ordered: true, items };
  }

  // Table
  const headers = columns.map((col) => toSafeHeaderCase(col));
  const rows = value.map((item) =>
    columns.map((col) => String(item?.[col] ?? "")),
  );

  return isLocked
    ? { kind: "locked", label, variant: "table", columns: headers, rows }
    : {
        kind: "table",
        label,
        columns: headers,
        rows,
        ...(hasPartialLocks ? { columnLocked: columnLocks } : {}),
      };
}

// --- Main Transformer
export function transformContentsToBlocks({
  contents,
  structure,
}: {
  contents: Record<string, any>;
  structure: TemplateStructure;
}) {
  const locks = deriveSectionLocksFromStructure(structure);
  const blocks: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(contents)) {
    const isLocked = !!locks[key];

    if (typeof value === "string") {
      blocks[key] = buildStringBlock(key, value, isLocked);
    } else if (Array.isArray(value)) {
      const loopDef = structure?.loops?.find((l) => l.name === key);
      blocks[key] = buildArrayBlock(key, value, loopDef, isLocked);
    }
  }

  return blocks;
}
