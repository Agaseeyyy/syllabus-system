const { isTemplateControlField } = require("./field-helpers");
const { isStackedOutcomeText, startsWithOutcomeLabel } = require("../utils/parse-program-outcomes");

// Program-outcome slots are located strictly by their classification binding —
// the name-pattern guess was deleted in Phase 5. A structure without the
// binding is a re-analysis problem, not something consumers may guess around.
function findProgramOutcomesVariable(variables) {
  return (variables ?? []).find((v) => v?.binding === "program_outcomes") ?? null;
}


function cleanPoText(po) {
  const rawText =
    typeof po === "string"
      ? po.trim()
      : String(po?.text ?? po?.description ?? po?.label ?? "").trim();
  return rawText.replace(/^PO\s*\d+\s*:\s*/i, "").trim();
}

function formatProgramOutcomesMultiline(selectedProgramOutcomes) {
  if (!Array.isArray(selectedProgramOutcomes) || selectedProgramOutcomes.length === 0) {
    return "";
  }
  return selectedProgramOutcomes
    .map((po, index) => {
      const text = cleanPoText(po);
      if (!text) return "";
      return `PO${index + 1}: ${text}`;
    })
    .filter(Boolean)
    .join("\n");
}

function formatProgramOutcomesHtml(selectedProgramOutcomes) {
  if (!Array.isArray(selectedProgramOutcomes) || selectedProgramOutcomes.length === 0) {
    return "";
  }
  return selectedProgramOutcomes
    .map((po, index) => {
      const text = cleanPoText(po);
      if (!text) return "";
      return `<p><strong>PO${index + 1}:</strong> ${text}</p>`;
    })
    .filter(Boolean)
    .join("");
}

function poAnchorText(po, index) {
  const text = cleanPoText(po);
  const code = `PO${index + 1}`;
  return text ? `${code}: ${text}` : code;
}

// Rewrites a leading "PI 3:" / "(PO 4)-" style label of a locked cell to
// newNumber, tolerating HTML prefixes (<p style=..><strong>PI 3: …). The
// label-sync guard — only rewriting when the captured number equals the row's
// old 1-based position — proves the label tracks row order, so descriptions
// referencing a fixed external id ("PEO 7: …" from row 2) are left alone.
function renumberLeadingLabel(value, newNumber, oldOrdinal) {
  if (typeof value !== "string" || !value.trim()) return value;
  const match = value.match(/^((?:\s|<[^>]+>)*\(?\s*[A-Za-z]{2,4}\s*)(\d+)(\s*\)?\s*[:.)-])/);
  if (!match || Number(match[2]) !== oldOrdinal) return value;
  return `${match[1]}${newNumber}${match[3]}${value.slice(match[0].length)}`;
}

function buildAnchoredRows(loop, anchorField, selectedProgramOutcomes, existingRows = [], opts = {}) {
  const { trimToSelection = false } = opts;
  const fields = (loop.fields ?? []).filter((field) => field && field.name);
  const fieldNames = fields.map((field) => field.name);
  const poCount = selectedProgramOutcomes.length;
  const hasContent = (row) =>
    row && typeof row === "object" &&
    fieldNames.some((name) => name !== anchorField.name && String(row[name] ?? "").trim() !== "");
  const existing = Array.isArray(existingRows) ? existingRows : [];
  // Keep overflow rows that hold real content, such as AI indicators beyond the selected POs.
  // trimToSelection drops rows past the selection in fully-locked loops. Those rows hold template data only.
  let rowCount = poCount;
  if (!trimToSelection) {
    for (let i = poCount; i < existing.length; i += 1) {
      if (hasContent(existing[i])) rowCount = i + 1;
    }
  }
  return Array.from({ length: rowCount }, (_, index) => {
    const row = {};
    for (const name of fieldNames) row[name] = "";
    row[anchorField.name] = index < poCount ? poAnchorText(selectedProgramOutcomes[index], index) : "";

    // The wizard may number POs differently from the template rows, and a
    // previous prefill renumbered the anchors, so text identifies the row;
    // the id match is only the fallback.
    const findMatchedIndex = () => {
      if (!Array.isArray(existingRows) || index >= poCount) return -1;
      const po = selectedProgramOutcomes[index];
      const poText = typeof po === "string" ? po : po?.text || "";
      const poId = typeof po === "object" ? po?.id : `PO${index + 1}`;
      const anchorOf = (r) => String(r?.[anchorField.name] || "");
      if (poText && poText.length > 5) {
        const needle = poText.slice(0, 20).toLowerCase();
        const byText = existingRows.findIndex((r) => anchorOf(r).toLowerCase().includes(needle));
        if (byText >= 0) return byText;
      }
      if (poId) {
        const idPattern = new RegExp(`\\b${poId}\\b`, "i");
        const byId = existingRows.findIndex((r) => idPattern.test(anchorOf(r)));
        if (byId >= 0) return byId;
      }
      return -1;
    };
    const matchedIndex = findMatchedIndex();
    const existingMatch =
      matchedIndex >= 0 ? existingRows[matchedIndex] : (existingRows[index] ?? null);

    if (existingMatch) {
      const oldOrdinal = (matchedIndex >= 0 ? matchedIndex : index) + 1;
      for (const field of fields) {
        const name = field.name;
        if (name === anchorField.name || existingMatch[name] === undefined) continue;
        let value = existingMatch[name];
        // Locked cells are template data: a positional label ("PI 3:") must
        // follow the row to its new position. Unlocked cells hold user/AI
        // content and are copied untouched.
        if (typeof value === "string" && field.locked && !isTemplateControlField(name)) {
          value = renumberLeadingLabel(value, index + 1, oldOrdinal);
        }
        row[name] = value;
      }
    }

    return row;
  });
}

function prefillSelectedProgramOutcomesInContents(
  contents,
  structure,
  selectedProgramOutcomes,
  lockedFields = {},
) {
  if (!Array.isArray(selectedProgramOutcomes) || selectedProgramOutcomes.length === 0) {
    return contents;
  }
  const lines = formatProgramOutcomesMultiline(selectedProgramOutcomes);
  const next = { ...contents };

  // Templates that keep program outcomes only in a loop have no scalar
  // variable; writing a fallback key would add an unused contents entry
  // (QA finding: import drafts contained a stray program_outcomes key
  // alongside program_outcomes_loop).
  const poVar = findProgramOutcomesVariable(structure?.variables);
  if (poVar && lines) next[poVar.name] = lines;

  for (const loop of structure?.loops ?? []) {
    const fields = loop.fields ?? [];
    if (!fields.length) continue;

    const existingRows = Array.isArray(next[loop.name]) ? next[loop.name] : [];
    const templateRow = Array.isArray(lockedFields?.[loop.name]) ? lockedFields[loop.name][0] : null;

    // The outcome column is the one bound to program_outcomes. The old
    // "first locked field" guess wrote PO rows into unrelated locked
    // columns (e.g. Core Values). No binding means a re-analysis problem:
    // skip loudly instead of guessing.
    const anchorField = fields.find((field) => field?.binding === "program_outcomes");
    if (!anchorField) {
      const holdsOutcomeText =
        (templateRow && typeof templateRow === "object"
          && Object.values(templateRow).some((cell) => startsWithOutcomeLabel(cell))) ||
        existingRows.some(
          (row) => row && typeof row === "object" && Object.values(row).some((cell) => startsWithOutcomeLabel(cell)),
        );
      if (holdsOutcomeText) {
        console.warn(
          `[program-outcomes] loop "${loop.name}" holds PO-labeled template rows but no field ` +
            "is bound to program_outcomes; selecting outcomes will not populate it (re-analyze the template).",
        );
      }
      continue;
    }

    // Some templates stack every PO into one cell of a single vMerge'd row
    // instead of one row per PO. Writing one row per selection would have
    // each row clobber the merged column at fill time — keep one row with
    // the full renumbered list, and re-stamp the other locked cells from the
    // template defaults (self-heals columns a previous buggy prefill
    // overwrote, since locked cells are template data by contract).
    // || not ??: a previous buggy prefill left the bound cell empty while
    // clobbering another column, and the template row must still reveal the
    // stacked layout.
    const protoCell = existingRows[0]?.[anchorField.name] || templateRow?.[anchorField.name];
    if (loop.outcomeLayout === "stacked_cell" || isStackedOutcomeText(protoCell)) {
      const row = {};
      for (const field of fields) if (field?.name) row[field.name] = "";
      if (templateRow && typeof templateRow === "object") Object.assign(row, templateRow);
      for (const field of fields) {
        // Unlocked cells hold instructor/AI content (e.g. course outcomes) —
        // keep what is there instead of erasing it with the template default.
        // An AI accept can leave one CO per row, so fold every row's value
        // into the collapsed row rather than keeping only the first.
        if (!field?.name || field.locked) continue;
        const parts = [
          ...new Set(
            existingRows
              .map((existing) => String(existing?.[field.name] ?? "").trim())
              .filter(Boolean),
          ),
        ];
        if (parts.length > 0) row[field.name] = parts.join("\n\n");
      }
      row[anchorField.name] = formatProgramOutcomesHtml(selectedProgramOutcomes);
      next[loop.name] = [row];
      continue;
    }

    // WHY: creation-aware anchoring so the matrix matches selected POs.
    const isFullyLocked = fields.every(
      (field) => !field || field.locked || isTemplateControlField(field.name),
    );
    next[loop.name] = buildAnchoredRows(loop, anchorField, selectedProgramOutcomes, existingRows, {
      // Fully-locked loops hold template data only: drop rows past the
      // selection. Loops with unlocked columns keep overflow rows carrying
      // user/AI content.
      trimToSelection: isFullyLocked,
    });
  }
  return next;
}

/**
 * Reconciles POs from imported syllabus contents against template lockedFields:
 * 1. Finds authoritative POs defined in the template's lockedFields.
 * 2. Extracts any candidate PO strings / matrix rows from imported contents.
 * 3. Matches candidate POs to template POs by text similarity / normalized tokens / exact identifiers.
 * 4. Strips out non-matching POs.
 * 5. Re-numbers matched POs sequentially (PO1, PO2...) matching wizard behavior.
 * 6. Returns { resolvedPOs, contents } with updated program_outcomes and anchored matrix rows.
 */
function reconcileImportedProgramOutcomes({ contents, templateLockedFields, templateStructure }) {
  const { findProgramOutcomesInLockedFields, parseProgramOutcomes } = require("../utils/parse-program-outcomes");
  const availablePOs = findProgramOutcomesInLockedFields(templateLockedFields);
  if (!availablePOs || availablePOs.length === 0) {
    return {
      resolvedPOs: [],
      contents: contents || {},
    };
  }

  // Extract raw PO texts from imported contents (dynamic key)
  const poVar = findProgramOutcomesVariable(templateStructure?.variables);
  const poKey = poVar?.name || "program_outcomes";
  const rawPoContent = contents?.[poKey] || contents?.program_outcomes || "";
  const importedPoCandidates = parseProgramOutcomes(rawPoContent);

  // Also extract text from any outcome/matrix loop rows if program_outcomes was empty or sparse
  if (templateStructure?.loops) {
    for (const loop of templateStructure.loops) {
      const rows = contents?.[loop.name];
      if (!Array.isArray(rows)) continue;
      for (const row of rows) {
        if (!row || typeof row !== "object") continue;
        for (const val of Object.values(row)) {
          if (typeof val === "string" && /PO\s*\d+/i.test(val)) {
            const parsed = parseProgramOutcomes(val);
            importedPoCandidates.push(...parsed);
          }
        }
      }
    }
  }

  // Normalize helper for fuzzy/token comparison
  const normalize = (str) =>
    String(str || "")
      .toLowerCase()
      .replace(/^po\s*\d+\s*[:.)-]?/i, "")
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  // Match imported candidates against template availablePOs
  const matchedPOs = [];
  const matchedSet = new Set();

  for (const templatePo of availablePOs) {
    const tNorm = normalize(templatePo.text);
    if (!tNorm) continue;
    const tTokens = new Set(tNorm.split(" ").filter((w) => w.length > 3));

    let isMatch = false;

    // Check if any imported PO candidate matches this template PO
    for (const cand of importedPoCandidates) {
      const cNorm = normalize(cand.text);
      if (!cNorm) continue;

      // 1. Direct substring match
      if (tNorm.includes(cNorm) || cNorm.includes(tNorm)) {
        isMatch = true;
        break;
      }

      // 2. Token overlap similarity
      const cTokens = cNorm.split(" ").filter((w) => w.length > 3);
      if (cTokens.length > 0 && tTokens.size > 0) {
        let overlap = 0;
        for (const ct of cTokens) {
          if (tTokens.has(ct)) overlap++;
        }
        const score = overlap / Math.min(cTokens.length, tTokens.size);
        if (score >= 0.45) {
          isMatch = true;
          break;
        }
      }

      // 3. Same PO id and meaningful word overlap
      if (cand.id && templatePo.id && cand.id.toUpperCase() === templatePo.id.toUpperCase()) {
        const cTokensShort = cNorm.split(" ").filter((w) => w.length > 2);
        let overlapShort = 0;
        for (const ct of cTokensShort) {
          if (tTokens.has(ct)) overlapShort++;
        }
        if (overlapShort >= 2 || (cTokensShort.length > 0 && overlapShort === cTokensShort.length)) {
          isMatch = true;
          break;
        }
      }
    }

    // Also check raw string contents if candidate list was empty or partial
    if (!isMatch && typeof rawPoContent === "string" && rawPoContent.length > 0) {
      const rawNorm = normalize(rawPoContent);
      if (tNorm.length > 10 && rawNorm.includes(tNorm.slice(0, Math.min(tNorm.length, 30)))) {
        isMatch = true;
      }
    }

    if (isMatch && !matchedSet.has(templatePo.id)) {
      matchedPOs.push(templatePo);
      matchedSet.add(templatePo.id);
    }
  }

  // If no specific POs matched, default to all available POs in the template
  const resolvedPOs = matchedPOs.length > 0 ? matchedPOs : availablePOs;

  // Re-number and prefill into contents, stripping unmatched rows from matrices
  const contentsWithPo = prefillSelectedProgramOutcomesInContents(
    contents || {},
    templateStructure,
    resolvedPOs,
    templateLockedFields
  );

  return {
    resolvedPOs,
    contents: contentsWithPo,
  };
}

module.exports = {
  prefillSelectedProgramOutcomesInContents,
  reconcileImportedProgramOutcomes,
  poAnchorText,
};
