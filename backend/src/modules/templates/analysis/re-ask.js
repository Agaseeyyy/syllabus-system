"use strict";

// The re-ask round: one batched follow-up question that hands the model its
// own validation issues plus the document map, and merges its corrections
// back into the raw classification. Merging is a pure data patch — this
// module never invents values, it only applies what the model answers.

const { compactForMacroPrompt, SYSTEM_PROMPT } = require("./prompt");
const { normalizeName } = require("./derive/normalize");

const REASK_SYSTEM_PROMPT = `${SYSTEM_PROMPT}

RE-ASK MODE: A previous classification failed validation. You will receive the
document map and a list of issues, each naming a slot like "variable:name",
"loop:name", "field:loop.field" or "region:name". Answer with JSON only:
{"fixes": [{"slot": "<exact slot string>", ...corrected fields}]}
- For a variable fix any of: name, label, binding, locked, semanticRole, resourceContent, referencePurpose, source.
- For a loop fix any of: name, label, binding, semanticRole, source, protectedColIndices, fields.
- For a loop field fix any of: name, label, cellIndex, binding, semanticRole, valueSource, locked, source.
- For a region fix any of: variableName, anchorBlockId, tableBlockIds, paragraphBlockIds.
- Set "drop": true instead of fields when the slot should not exist at all
  (e.g. it duplicates another slot or points at nothing).
- Every slot listed in the issues must receive exactly one fix.
- When fixing a field source, include its exact existing locator keys from the document map and change only the needed source metadata (for example, signatoryRole).
- Binding values must be keys from SEMANTIC BINDINGS above (or "user_input"
  for a non-locked variable). A binding the model is unsure of must be empty
  for loops and loop fields — an invented key fails validation.
- Slots whose name is "?" refer to the malformed entry itself; give it a real
  snake_case name derived from the block text.`;

function buildReAskPrompt(issues, semanticStructure) {
  return `Re-validate this classification. Fix every issue listed below.

ISSUES:
${JSON.stringify(
    issues.map(({ slot, kind, detail }) => ({ slot, kind, detail })),
    null,
    2,
  )}

DOCUMENT MAP:
${JSON.stringify(compactForMacroPrompt(semanticStructure), null, 2)}

Return JSON only: {"fixes": [...]}.`;
}

function splitSlot(slot) {
  const [kind, rest] = String(slot ?? "").split(":");
  return { kind, rest: rest ?? "" };
}

function findEntry(list, targetName) {
  if (targetName === "?") {
    return list.find((e) => !normalizeName(e?.name));
  }
  return list.find((e) => normalizeName(e?.name) === targetName);
}

function applyFixToEntry(entry, fix) {
  for (const field of ["name", "label", "binding", "locked", "cellIndex", "semanticRole", "valueSource", "resourceContent", "referencePurpose"]) {
    if (fix[field] !== undefined) entry[field] = fix[field];
  }
  if (fix.source !== undefined) entry.source = fix.source;
  if (fix.protectedColIndices !== undefined) entry.protectedColIndices = fix.protectedColIndices;
  if (Array.isArray(fix.fields)) entry.fields = fix.fields;
}

// Returns a patched deep copy; fixes that name an unknown slot are ignored
// (the follow-up validation re-flags the original issue, which then rejects).
function applyReAskFixes(classification, fixes) {
  const next = structuredClone(classification);
  if (!Array.isArray(fixes)) return next;

  const drop = (list, entry) => {
    const idx = list.indexOf(entry);
    if (idx !== -1) list.splice(idx, 1);
  };

  for (const fix of fixes) {
    const { kind, rest } = splitSlot(fix?.slot);
    if (!kind || !rest) continue;

    if (kind === "variable") {
      const entry = findEntry(next.variables ?? [], rest);
      if (!entry) continue;
      if (fix.drop === true) drop(next.variables, entry);
      else applyFixToEntry(entry, fix);
    } else if (kind === "loop") {
      const entry = findEntry(next.loops ?? [], rest);
      if (!entry) continue;
      if (fix.drop === true) drop(next.loops, entry);
      else applyFixToEntry(entry, fix);
    } else if (kind === "field") {
      const [loopName, fieldName] = rest.split(".");
      const loop = findEntry(next.loops ?? [], loopName);
      const entry = loop ? findEntry(loop.fields ?? [], fieldName) : null;
      if (!entry) continue;
      if (fix.drop === true) drop(loop.fields, entry);
      else applyFixToEntry(entry, fix);
    } else if (kind === "region") {
      const entry = findEntry(next.replaceableRegions ?? [], rest);
      if (!entry) continue;
      if (fix.drop === true) {
        drop(next.replaceableRegions, entry);
      } else {
        for (const field of ["variableName", "variableLabel", "anchorBlockId", "tableBlockIds", "paragraphBlockIds"]) {
          if (fix[field] !== undefined) entry[field] = fix[field];
        }
      }
    }
  }
  return next;
}

module.exports = {
  REASK_SYSTEM_PROMPT,
  buildReAskPrompt,
  applyReAskFixes,
};
