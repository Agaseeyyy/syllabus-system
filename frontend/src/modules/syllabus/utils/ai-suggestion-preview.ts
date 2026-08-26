import { toSafeHeaderCase } from "@/shared/utils/utils";
import type { SyllabusLoopRow } from "@/modules/syllabus/types/syllabus";

export type LoopPreviewColumn = { name: string; label: string };

export function nonEmptyValues(row: SyllabusLoopRow) {
  return Object.values(row).filter((v) => typeof v === "string" && v.trim().length > 0);
}

export function primaryLoopCellText(
  row: SyllabusLoopRow,
  columns?: LoopPreviewColumn[],
) {
  if (columns?.length === 1) {
    const direct = row[columns[0].name];
    if (typeof direct === "string" && direct.trim()) return direct;
    // When columns are explicitly scoped (e.g. only unlocked fields), do
    // not leak locked anchor values — an empty editable cell stays empty.
    if (columns.length === 1 && direct !== undefined) return "";
  }
  if (columns?.length) {
    const colValues = columns
      .map((c) => row[c.name])
      .filter((v): v is string => typeof v === "string" && v.trim().length > 0);
    if (colValues.length === 1) return colValues[0];
    if (colValues.length > 1) {
      return columns
        .filter((c) => typeof row[c.name] === "string" && String(row[c.name]).trim())
        .map((c) => `${toSafeHeaderCase(c.name)}: ${row[c.name]}`)
        .join("\n");
    }
    // No editable content for the scoped columns — don't fall back to locked fields
    return "";
  }
  const values = nonEmptyValues(row);
  if (values.length === 1 && typeof values[0] === "string") return values[0];
  const joined = Object.entries(row)
    .filter(([, v]) => typeof v === "string" && String(v).trim())
    .map(([k, v]) => `${toSafeHeaderCase(k)}: ${v}`)
    .join("\n");
  return joined.trim() || "(empty)";
}

export function fieldsForPreviewRow(
  row: SyllabusLoopRow,
  columns?: LoopPreviewColumn[],
) {
  const out: { key: string; label: string }[] = [];
  if (columns?.length) {
    for (const c of columns) out.push({ key: c.name, label: c.label });
  }
  const known = new Set(out.map((x) => x.key));
  for (const key of Object.keys(row).sort()) {
    if (!known.has(key)) out.push({ key, label: toSafeHeaderCase(key) });
  }
  return out;
}
