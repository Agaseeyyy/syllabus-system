const { isTemplateControlField } = require("./field-helpers");
const { isStackedOutcomeText, startsWithOutcomeLabel, DOC_LOOP_ROWS_PREFIX } = require("../utils/parse-program-outcomes");

// PO slots are located by binding only. A missing binding needs re-analysis.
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

// Renumber only when the label number equals the row's old position (label-sync guard).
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
  // Rows past the selection: keep content-bearing ones, trim template-only ones via trimToSelection.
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

    // Text first: wizard ids and prior renumbering make the id match only a fallback.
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
        // Locked cells are template data, so their positional label moves with the row.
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

  // Loop-only templates get no fallback key — an unused scalar would pollute contents.
  const poVar = findProgramOutcomesVariable(structure?.variables);
  if (poVar && lines) next[poVar.name] = lines;

  for (const loop of structure?.loops ?? []) {
    const fields = loop.fields ?? [];
    if (!fields.length) continue;

    const existingRows = Array.isArray(next[loop.name]) ? next[loop.name] : [];
    const templateRow = Array.isArray(lockedFields?.[loop.name]) ? lockedFields[loop.name][0] : null;

    // The bound column is the anchor. The old "first locked field" guess wrote PO rows into wrong columns.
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
          `[program-outcomes] Loop "${loop.name}" has PO-labeled template rows but no field bound ` +
            "to program_outcomes. Selecting outcomes cannot fill this loop. Re-analyze the template.",
        );
      }
      continue;
    }

    // Stacked layout: every PO lives in one cell, so per-row writes would clobber the merged column.
    // || not ??: a buggy prefill can leave the bound cell empty while the template row still shows the layout.
    const protoCell = existingRows[0]?.[anchorField.name] || templateRow?.[anchorField.name];
    if (loop.outcomeLayout === "stacked_cell" || isStackedOutcomeText(protoCell)) {
      const row = {};
      for (const field of fields) if (field?.name) row[field.name] = "";
      if (templateRow && typeof templateRow === "object") {
        for (const field of fields) {
          if (field?.name && (field.locked || field.valueSource === "template")) {
            row[field.name] = templateRow[field.name] ?? "";
          }
        }
      }
      for (const field of fields) {
        // Editable cells hold instructor/AI content; an AI accept can leave one value per row, so fold them all.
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

    const isFullyLocked = fields.every(
      (field) => !field || field.locked || isTemplateControlField(field.name),
    );
    next[loop.name] = buildAnchoredRows(loop, anchorField, selectedProgramOutcomes, existingRows, {
      // Fully-locked loops hold template data only, so they trim to the selection.
      trimToSelection: isFullyLocked,
    });
  }

  // Annotation spans are read-only tagging, not authored text: a rebuilt cell
  // keeps the marks from the incoming row whenever the visible text is the same.
  // Without this, a locked program_indicator loses its highlight on every save.
  for (const loop of structure?.loops ?? []) {
    const rows = Array.isArray(next[loop.name]) ? next[loop.name] : [];
    const previous = (Array.isArray(contents?.[loop.name]) ? contents[loop.name] : [])
      .filter(row => row && typeof row === "object");
    if (!rows.length || !previous.length) continue;
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      for (const field of loop.fields ?? []) {
        if (!field?.name) continue;
        const target = row[field.name];
        if (typeof target !== "string" || !target) continue;
        const marked = previous.find(candidate =>
          /data-annotation=/.test(String(candidate[field.name] ?? "")) &&
          plainCellText(candidate[field.name]) === plainCellText(target));
        if (marked) row[field.name] = marked[field.name];
      }
    }
  }
  return next;
}

/** Visible text of a cell, with tags and annotation spans ignored. */
function plainCellText(value) {
  return String(value ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

// Matches imported PO text against the template's locked POs, then prefills the matched set renumbered.
// `docPOs` is the document's own PO loop rows (carried past sanitizeMapped). When
// present they are the only candidates, so the preselection mirrors the file and
// not the template's full seeded matrix.
function reconcileImportedProgramOutcomes({ contents, templateLockedFields, templateStructure, docPOs }) {
  const { findProgramOutcomesInLockedFields, parseProgramOutcomes } = require("../utils/parse-program-outcomes");
  const availablePOs = findProgramOutcomesInLockedFields(templateLockedFields);
  if (!availablePOs || availablePOs.length === 0) {
    return {
      resolvedPOs: [],
      contents: contents || {},
    };
  }

  const hasDocPOs = Array.isArray(docPOs) && docPOs.length > 0;

  const poVar = findProgramOutcomesVariable(templateStructure?.variables);
  const poKey = poVar?.name || "program_outcomes";
  const rawPoContent = contents?.[poKey] || contents?.program_outcomes || "";

  let importedPoCandidates;
  if (hasDocPOs) {
    importedPoCandidates = [];
    for (const row of docPOs) {
      if (!row || typeof row !== "object") continue;
      for (const val of Object.values(row)) {
        if (typeof val === "string" && /PO\s*\d+/i.test(val)) {
          importedPoCandidates.push(...parseProgramOutcomes(val));
        }
      }
    }
  } else {
    importedPoCandidates = parseProgramOutcomes(rawPoContent);
  }

  if (!hasDocPOs && templateStructure?.loops) {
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

  const normalize = (str) =>
    String(str || "")
      .toLowerCase()
      .replace(/^po\s*\d+\s*[:.)-]?/i, "")
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  const matchedPOs = [];
  const matchedSet = new Set();

  for (const templatePo of availablePOs) {
    const tNorm = normalize(templatePo.text);
    if (!tNorm) continue;
    const tTokens = new Set(tNorm.split(" ").filter((w) => w.length > 3));

    let isMatch = false;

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

    // Prefix fallback only when no sidecar drove the match: rawPoContent is the
    // seeded matrix then, and its text contains every catalog PO's prefix.
    if (!isMatch && !hasDocPOs && typeof rawPoContent === "string" && rawPoContent.length > 0) {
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

  // Document evidence present → trust the intersection, even when empty (the file
  // named no catalog POs). With no evidence, an import that names none gets the full set.
  const resolvedPOs =
    matchedPOs.length > 0 ? matchedPOs : hasDocPOs ? [] : availablePOs;

  // Prefill reads the seeded matrix as row content, and the sidecar key is not a
  // structure field — drop it here so no save path can persist it as syllabus data.
  const contentsForPrefill = { ...(contents || {}) };
  for (const key of Object.keys(contentsForPrefill)) {
    if (key.startsWith(DOC_LOOP_ROWS_PREFIX)) delete contentsForPrefill[key];
  }

  const contentsWithPo = prefillSelectedProgramOutcomesInContents(
    contentsForPrefill,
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
