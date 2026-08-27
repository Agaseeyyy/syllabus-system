import type { TemplateStructure } from "@/modules/templates/types/template-structure";

export type DiffKind = "variable" | "loop";

export type MatchedEntry = {
  kind: DiffKind;
  prevName: string;
  nextName: string;
  anchor: string;
};

export type AddedEntry = { kind: DiffKind; name: string };
export type RemovedEntry = { kind: DiffKind; name: string };

export type StructureDiff = {
  matched: MatchedEntry[];
  added: AddedEntry[];
  removed: RemovedEntry[];
};

function variableAnchor(v: TemplateStructure["variables"][number]): string | null {
  const src = v.source as { blockId?: string; rowIndex?: number; cellIndex?: number } | undefined;
  if (!src?.blockId) return null;
  return `var:${src.blockId}:${src.rowIndex ?? ""}:${src.cellIndex ?? ""}`;
}

function loopAnchor(l: TemplateStructure["loops"][number]): string | null {
  const src = l.source as { tableBlockId?: string; templateRowIndex?: number } | undefined;
  if (!src?.tableBlockId) return null;
  return `loop:${src.tableBlockId}:${src.templateRowIndex ?? ""}`;
}

/**
 * Anchored structural diff.
 * - Anchor identity: variable -> blockId:rowIndex:cellIndex, loop -> tableBlockId:templateRowIndex
 * - Fallback to exact name match when anchors missing or do not intersect.
 * No regex/section-name hardcoding.
 */
export function compareStructures(
  prev: TemplateStructure | null | undefined,
  next: TemplateStructure | null | undefined,
): StructureDiff {
  const prevVars = prev?.variables ?? [];
  const nextVars = next?.variables ?? [];
  const prevLoops = prev?.loops ?? [];
  const nextLoops = next?.loops ?? [];

  const matched: MatchedEntry[] = [];
  const matchedPrevNames = new Set<string>();
  const matchedNextNames = new Set<string>();

  // — anchor maps —
  const prevVarByAnchor = new Map<string, typeof prevVars[number]>();
  const nextVarByAnchor = new Map<string, typeof nextVars[number]>();
  for (const v of prevVars) {
    const a = variableAnchor(v);
    if (a && !prevVarByAnchor.has(a)) prevVarByAnchor.set(a, v);
  }
  for (const v of nextVars) {
    const a = variableAnchor(v);
    if (a && !nextVarByAnchor.has(a)) nextVarByAnchor.set(a, v);
  }
  for (const [anchor, prevV] of prevVarByAnchor) {
    const nextV = nextVarByAnchor.get(anchor);
    if (nextV && !matchedPrevNames.has(prevV.name) && !matchedNextNames.has(nextV.name)) {
      matched.push({ kind: "variable", prevName: prevV.name, nextName: nextV.name, anchor });
      matchedPrevNames.add(prevV.name);
      matchedNextNames.add(nextV.name);
    }
  }

  const prevLoopByAnchor = new Map<string, typeof prevLoops[number]>();
  const nextLoopByAnchor = new Map<string, typeof nextLoops[number]>();
  for (const l of prevLoops) {
    const a = loopAnchor(l);
    if (a && !prevLoopByAnchor.has(a)) prevLoopByAnchor.set(a, l);
  }
  for (const l of nextLoops) {
    const a = loopAnchor(l);
    if (a && !nextLoopByAnchor.has(a)) nextLoopByAnchor.set(a, l);
  }
  for (const [anchor, prevL] of prevLoopByAnchor) {
    const nextL = nextLoopByAnchor.get(anchor);
    if (nextL && !matchedPrevNames.has(prevL.name) && !matchedNextNames.has(nextL.name)) {
      matched.push({ kind: "loop", prevName: prevL.name, nextName: nextL.name, anchor });
      matchedPrevNames.add(prevL.name);
      matchedNextNames.add(nextL.name);
    }
  }

  // — fallback: exact name match for unmatched —
  const prevVarsByName = new Map(prevVars.map((v) => [v.name, v] as const));
  const nextVarsByName = new Map(nextVars.map((v) => [v.name, v] as const));
  for (const [name, prevV] of prevVarsByName) {
    if (matchedPrevNames.has(name)) continue;
    const nextV = nextVarsByName.get(name);
    if (nextV && !matchedNextNames.has(name)) {
      const anchor = variableAnchor(prevV) ?? `name:${name}`;
      matched.push({ kind: "variable", prevName: name, nextName: name, anchor });
      matchedPrevNames.add(name);
      matchedNextNames.add(name);
    }
  }
  const prevLoopsByName = new Map(prevLoops.map((l) => [l.name, l] as const));
  const nextLoopsByName = new Map(nextLoops.map((l) => [l.name, l] as const));
  for (const [name, prevL] of prevLoopsByName) {
    if (matchedPrevNames.has(name)) continue;
    const nextL = nextLoopsByName.get(name);
    if (nextL && !matchedNextNames.has(name)) {
      const anchor = loopAnchor(prevL) ?? `name:${name}`;
      matched.push({ kind: "loop", prevName: name, nextName: name, anchor });
      matchedPrevNames.add(name);
      matchedNextNames.add(name);
    }
  }

  const added: AddedEntry[] = [
    ...nextVars.filter((v) => !matchedNextNames.has(v.name)).map((v) => ({ kind: "variable" as const, name: v.name })),
    ...nextLoops.filter((l) => !matchedNextNames.has(l.name)).map((l) => ({ kind: "loop" as const, name: l.name })),
  ];
  const removed: RemovedEntry[] = [
    ...prevVars.filter((v) => !matchedPrevNames.has(v.name)).map((v) => ({ kind: "variable" as const, name: v.name })),
    ...prevLoops.filter((l) => !matchedPrevNames.has(l.name)).map((l) => ({ kind: "loop" as const, name: l.name })),
  ];

  return { matched, added, removed };
}
