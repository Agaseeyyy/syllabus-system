const { getEditableContentFields } = require("./field-helpers");
const { isAnchorBasedLoop, findAnchorField, PO_ANCHOR_VALUE_PATTERN } = require("./anchor-detection");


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

function buildAnchoredRows(loop, anchorField, selectedProgramOutcomes, existingRows = []) {
  const fieldNames = (loop.fields ?? []).filter((field) => field && field.name).map((field) => field.name);
  const poCount = selectedProgramOutcomes.length;
  const hasContent = (row) =>
    row && typeof row === "object" &&
    fieldNames.some((name) => name !== anchorField.name && String(row[name] ?? "").trim() !== "");
  const existing = Array.isArray(existingRows) ? existingRows : [];
  // Keep overflow rows that carry real content (e.g. AI generated 12 indicators
  // for 7 selected POs): extra rows keep their indicator values with an EMPTY
  // anchor — never dropped (preview truncates) and never renumbered/wrapped
  // (editor shows stale POs). Purely-empty overflow is trimmed so fresh drafts
  // still get exactly one row per selected PO.
  let rowCount = poCount;
  for (let i = poCount; i < existing.length; i += 1) {
    if (hasContent(existing[i])) rowCount = i + 1;
  }
  return Array.from({ length: rowCount }, (_, index) => {
    const row = {};
    for (const name of fieldNames) row[name] = "";
    row[anchorField.name] = index < poCount ? poAnchorText(selectedProgramOutcomes[index], index) : "";

    // Preserve non-anchor field values (e.g. program_indicator) from existing row matching this position or PO
    const existingMatch = Array.isArray(existingRows)
      ? (existingRows[index] ?? (index < poCount ? existingRows.find((r) => {
          if (!r || typeof r !== "object") return false;
          const text = String(r[anchorField.name] || "");
          const po = selectedProgramOutcomes[index];
          const poText = typeof po === "string" ? po : po?.text || "";
          const poId = typeof po === "object" ? po?.id : `PO${index + 1}`;
          return (poId && text.includes(poId)) || (poText && poText.length > 5 && text.toLowerCase().includes(poText.slice(0, 20).toLowerCase()));
        }) : null))
      : null;

    if (existingMatch) {
      for (const name of fieldNames) {
        if (name !== anchorField.name && existingMatch[name] !== undefined) {
          row[name] = existingMatch[name];
        }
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

  // Resolve the target variable key dynamically from binding or name.
  // Templates that keep program outcomes only in a loop have no scalar variable.
  // Writing the fallback key adds an unused contents key.
  // QA finding: import drafts contained a stray program_outcomes key
  // alongside program_outcomes_loop.
  const poVar = (structure?.variables ?? []).find(
    (v) =>
      v &&
      (v.binding === "program_outcomes" ||
        /program_?outcomes?|intended_?pos?/i.test(v.name || "")),
  );
  if (poVar && lines) next[poVar.name] = lines;

  for (const loop of structure?.loops ?? []) {
    const fields = loop.fields ?? [];
    if (!fields.length) continue;

    // WHY: creation-aware anchoring so matrix matches selected POs — trim any anchor-based loop to selected count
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
  const poVar = (templateStructure?.variables ?? []).find(
    (v) =>
      v &&
      (v.binding === "program_outcomes" ||
        /program_?outcomes?|intended_?pos?/i.test(v.name || "")),
  );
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
