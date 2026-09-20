const { getEditableContentFields, isTemplateControlField } = require("./field-helpers");
const { isAnchorBasedLoop, findAnchorField, PO_ANCHOR_VALUE_PATTERN } = require("./anchor-detection");
const { logBindingFallback } = require("../analysis/bindings");

// Program-outcome slots are located by their classification binding first. The
// name regex only serves structures analyzed without bindings and logs each
// hit so the gap lands in the prompt-improvement backlog.
function isProgramOutcomesSlot(entry, slotLabel) {
  if (!entry) return false;
  if (entry.binding === "program_outcomes") return true;
  if (/program_?outcomes?|intended_?pos?/i.test(String(entry.name ?? ""))) {
    logBindingFallback({ slot: slotLabel, fallbackUsed: "program_outcomes_name_pattern" });
    return true;
  }
  return false;
}

function findProgramOutcomesVariable(variables) {
  return (
    (variables ?? []).find((v) => v?.binding === "program_outcomes") ??
    (variables ?? []).find((v) => isProgramOutcomesSlot(v, v?.name)) ??
    null
  );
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

function buildAnchoredRows(loop, anchorField, selectedProgramOutcomes, existingRows = [], opts = {}) {
  const { trimToSelection = false, preferTextMatch = false } = opts;
  const fieldNames = (loop.fields ?? []).filter((field) => field && field.name).map((field) => field.name);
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

    // Copy the aligned values from the matched row. preferTextMatch aligns by PO text, then id.
    // The anchor stays sequential. preferTextMatch also renumbers the paired indicator label.
    const findByText = () => {
      if (!Array.isArray(existingRows) || index >= poCount) return null;
      const po = selectedProgramOutcomes[index];
      const poText = typeof po === "string" ? po : po?.text || "";
      const poId = typeof po === "object" ? po?.id : `PO${index + 1}`;
      const anchorOf = (r) => String(r?.[anchorField.name] || "");
      // The wizard may number POs differently from the template rows. Text identifies the row.
      // The id match is only the fallback.
      if (poText && poText.length > 5) {
        const needle = poText.slice(0, 20).toLowerCase();
        const byText = existingRows.find((r) => anchorOf(r).toLowerCase().includes(needle));
        if (byText) return byText;
      }
      return (poId ? existingRows.find((r) => anchorOf(r).includes(poId)) : null) ?? null;
    };
    const existingMatch = Array.isArray(existingRows)
      ? (preferTextMatch ? (findByText() ?? existingRows[index] ?? null) : (existingRows[index] ?? (index < poCount ? findByText() : null)))
      : null;

    if (existingMatch) {
      for (const name of fieldNames) {
        if (name === anchorField.name || existingMatch[name] === undefined) continue;
        let value = existingMatch[name];
        if (preferTextMatch && typeof value === "string") {
          // The row keeps its alignment but moves up in the sequence. Renumber
          // the indicator label to the new row number and keep the description.
          value = value.replace(/^PI\s*\d+\s*:\s*/i, `PI ${index + 1}: `);
        }
        row[name] = value;
      }
    }

    return row;
  });
}

function prefillSelectedProgramOutcomesInContents(contents, structure, selectedProgramOutcomes) {
  if (!Array.isArray(selectedProgramOutcomes) || selectedProgramOutcomes.length === 0) {
    return contents;
  }
  const lines = formatProgramOutcomesMultiline(selectedProgramOutcomes);
  const html = formatProgramOutcomesHtml(selectedProgramOutcomes);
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

    // WHY: creation-aware anchoring so matrix matches selected POs — trim any anchor-based loop to selected count
    const isFullyLocked = fields.every(
      (field) => !field || field.locked || isTemplateControlField(field.name),
    );
    const poAnchorField =
      !isAnchorBasedLoop(loop) &&
      isFullyLocked &&
      loop.rendering?.rowMode !== "single"
        ? fields.find(
            (field) => field && field.locked && field.binding === "program_outcomes",
          ) ??
          fields.find(
            (field) =>
              field &&
              field.locked &&
              isProgramOutcomesSlot(field, `${loop.name}.${field.name}`),
          )
        : null;
    if (poAnchorField) {
      // The template locks both fields. Use the locked PO field as the anchor so each row gets one selected PO.
      // The generic branch below would repeat the full PO list in every row.
      const existingRows = Array.isArray(next[loop.name]) ? next[loop.name] : [];
      next[loop.name] = buildAnchoredRows(loop, poAnchorField, selectedProgramOutcomes, existingRows, {
        // One row per selected PO, with its aligned PI. The builder drops rows for unselected POs.
        trimToSelection: true,
        preferTextMatch: true,
      });
      continue;
    }

    if (isAnchorBasedLoop(loop)) {
      const anchorField = findAnchorField(loop) || fields.find((field) => field && field.name);
      if (anchorField) {
        const existingRows = Array.isArray(next[loop.name]) ? next[loop.name] : [];
        next[loop.name] = buildAnchoredRows(loop, anchorField, selectedProgramOutcomes, existingRows);
        continue;
      }
    }

    if (!Array.isArray(next[loop.name])) continue;
    next[loop.name] = next[loop.name].map((row) => {
      if (!row || typeof row !== "object") return row;
      const updated = { ...row };
      for (const field of fields) {
        const val = updated[field.name];
        if (typeof val === "string" && PO_ANCHOR_VALUE_PATTERN.test(val) && html) updated[field.name] = html;
      }
      return updated;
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
    resolvedPOs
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
