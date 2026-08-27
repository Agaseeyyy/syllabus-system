/**
 * Structure diff by anchor identity + name fallback.
 * No regex on section names — purely structural anchors.
 */

function variableAnchor(variable) {
  const s = variable?.source ?? {};
  if (!s.blockId) return null;
  return `${s.blockId}:${s.rowIndex ?? ""}:${s.cellIndex ?? ""}`;
}

function loopAnchor(loop) {
  const s = loop?.source ?? {};
  if (!s.tableBlockId) return null;
  return `${s.tableBlockId}:${s.templateRowIndex ?? ""}`;
}

function compareStructures(prevStructure, nextStructure) {
  const prevVars = (prevStructure?.variables ?? []).filter(Boolean);
  const nextVars = (nextStructure?.variables ?? []).filter(Boolean);
  const prevLoops = (prevStructure?.loops ?? []).filter(Boolean);
  const nextLoops = (nextStructure?.loops ?? []).filter(Boolean);

  const matched = [];
  const added = [];
  const removed = [];

  const prevVarByAnchor = new Map();
  for (const v of prevVars) {
    const a = variableAnchor(v);
    if (a) prevVarByAnchor.set(a, v);
  }
  const prevVarByName = new Map(prevVars.map((v) => [v.name, v]));

  const prevLoopByAnchor = new Map();
  for (const l of prevLoops) {
    const a = loopAnchor(l);
    if (a) prevLoopByAnchor.set(a, l);
  }
  const prevLoopByName = new Map(prevLoops.map((l) => [l.name, l]));

  const usedPrevVarNames = new Set();
  const usedPrevLoopNames = new Set();

  for (const next of nextVars) {
    const anchor = variableAnchor(next);
    let prev = null;
    let usedAnchor = null;
    if (anchor && prevVarByAnchor.has(anchor)) {
      prev = prevVarByAnchor.get(anchor);
      usedAnchor = anchor;
    }
    if (!prev || usedPrevVarNames.has(prev.name)) {
      const byName = prevVarByName.get(next.name);
      if (byName && !usedPrevVarNames.has(byName.name)) {
        if (!prev || prev.name !== byName.name) {
          prev = byName;
          usedAnchor = variableAnchor(byName);
        }
      } else if (prev && usedPrevVarNames.has(prev.name)) {
        prev = null;
        usedAnchor = null;
      }
    }

    if (prev && !usedPrevVarNames.has(prev.name)) {
      usedPrevVarNames.add(prev.name);
      matched.push({
        kind: "variable",
        prevName: prev.name,
        nextName: next.name,
        anchor: usedAnchor ?? anchor,
        prevLocked: Boolean(prev.locked),
        nextLocked: Boolean(next.locked),
      });
    } else {
      added.push({ kind: "variable", name: next.name });
    }
  }

  for (const prev of prevVars) {
    if (!usedPrevVarNames.has(prev.name)) {
      removed.push({ kind: "variable", name: prev.name });
    }
  }

  for (const next of nextLoops) {
    const anchor = loopAnchor(next);
    let prev = null;
    let usedAnchor = null;
    if (anchor && prevLoopByAnchor.has(anchor)) {
      prev = prevLoopByAnchor.get(anchor);
      usedAnchor = anchor;
    }
    if (!prev || usedPrevLoopNames.has(prev.name)) {
      const byName = prevLoopByName.get(next.name);
      if (byName && !usedPrevLoopNames.has(byName.name)) {
        if (!prev || prev.name !== byName.name) {
          prev = byName;
          usedAnchor = loopAnchor(byName);
        }
      } else if (prev && usedPrevLoopNames.has(prev.name)) {
        prev = null;
        usedAnchor = null;
      }
    }

    if (prev && !usedPrevLoopNames.has(prev.name)) {
      usedPrevLoopNames.add(prev.name);
      matched.push({
        kind: "loop",
        prevName: prev.name,
        nextName: next.name,
        anchor: usedAnchor ?? anchor,
        prevLocked: Boolean((prev.fields ?? []).some((f) => f.locked)),
        nextLocked: Boolean((next.fields ?? []).some((f) => f.locked)),
      });
    } else {
      added.push({ kind: "loop", name: next.name });
    }
  }

  for (const prev of prevLoops) {
    if (!usedPrevLoopNames.has(prev.name)) {
      removed.push({ kind: "loop", name: prev.name });
    }
  }

  return { matched, added, removed };
}

module.exports = { compareStructures, variableAnchor, loopAnchor };
