"use strict";

const { cleanupLockedText, EXAMPLE_ROWS_MAX } = require("./normalize");
const { paragraphToHtml } = require("./run-format-attach");
const { paragraphsToHtml } = require("../../docx/run-format-html");
const { isTableLikeBlockId } = require("../../docx/tabular");
const { createGradingComputationTemplate, getRequirementColumnRole } = require("@syllabus-system/shared");

// Cap on example content kept per variable. Rubric regions can span pages;
// 4000 characters carries the format without bloating prompts.
const VARIABLE_EXAMPLE_MAX_CHARS = 4000;

function serializeTableRowsAsText(table) {
  const lines = [];
  for (const row of table.fullRows ?? []) {
    const cells = row.map((cell) => String(cell ?? "").trim().replace(/\n+/g, " / ")).filter(Boolean);
    if (cells.length > 0) lines.push(cells.join(" | "));
  }
  return lines.join("\n");
}

// One variable's raw example text: region tables serialized, or the paragraph
// span text. Empty string when the source has no usable content.
function collectVariableSourceText(source, sections) {
  const sectionById = new Map(sections.map((s) => [s.blockId, s]));
  let content = "";

  const regionTables = Array.isArray(source.regionTables) ? source.regionTables : [];
  if (regionTables.length > 0) {
    const parts = [];
    for (const tableId of regionTables) {
      const table = sectionById.get(tableId);
      if (table?.type !== "table") continue;
      const heading = String(sections.find((s) => s.id === (table.fullRows?.[0]?.[0] ?? ""))?.fullText ?? "").trim();
      if (heading) parts.push(heading);
      parts.push(serializeTableRowsAsText(table));
    }
    content = parts.filter(Boolean).join("\n\n");
  } else if (source.blockId?.startsWith("p_") || Number.isInteger(source.drawingIndex)) {
    const startBlock = sectionById.get(source.blockId);
    const endBlock = source.endBlockId ? sectionById.get(source.endBlockId) : startBlock;
    if (startBlock?.type !== "paragraph") return "";
    const startIndex = sections.indexOf(startBlock) + (source.keepAnchor || Array.isArray(source.replacedParagraphs) ? 1 : 0);
    const endIndex = endBlock ? sections.indexOf(endBlock) : startIndex;
    if (startIndex === -1 || endIndex === -1 || endIndex < startIndex) return "";
    const texts = [];
    for (let i = startIndex; i <= Math.min(endIndex, startIndex + 40); i++) {
      const s = sections[i];
      if (s?.type === "paragraph" && s.fullText?.trim()) texts.push(s.fullText.trim());
      // A nested table inside the span contributes its rows too.
      if (s?.type === "table") texts.push(serializeTableRowsAsText(s));
    }
    content = texts.join("\n");
  }

  return cleanupLockedText(content);
}

// True when the value already carries tags, so it is not overwritten.
function isHtmlValue(value) {
  return typeof value === "string" && /<[a-z][^>]*>/i.test(value.trim());
}

// True when a stored value predates multi-paragraph inheritance: it holds a
// subset of the source's lines, so the DOCX copy is a strict superset. Tags
// and whitespace are ignored so only real missing text counts.
function isStaleLockedValue(current, next) {
  const norm = (s) => String(s ?? "")
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const a = norm(current);
  const b = norm(next);
  if (!b) return false;
  if (!a) return true;
  return b.length > a.length + 1 && b.startsWith(a);
}

// RICH-TEXT INHERITANCE for variables: the value carries the DOCX's own runs +
// alignment as HTML. Locked and unlocked variables both take the source's own
// text — the configure UI's Fixed toggle reads the unlocked default so the
// editor shows the rendered field with no save+reload. Editable fields never
// see this HTML: the sample builder strips the tags for them at render time,
// and the save filter drops unlocked keys from the persisted lockedFields.
// Returns null when the source has no formatting to inherit.
function variableFormatHtml(variable, sections) {
  const source = variable?.source ?? {};
  const renderParagraph = paragraph => {
    const html = paragraphToHtml(paragraph);
    return variable.binding === "grading_computation" && html && !/^<p[\s>]/i.test(html) ? `<p>${html}</p>` : html;
  };
  if (Number.isInteger(source.drawingIndex)) {
    return sections.filter((section) => section.drawingIndex === source.drawingIndex
      && section.drawingParagraphIndex >= source.drawingParagraphIndex
      && section.drawingParagraphIndex <= source.drawingEndParagraphIndex)
      .map(renderParagraph).filter(Boolean).join("") || null;
  }
  if (source.blockId?.startsWith("p_")) {
    const start = sections.findIndex((section) => section.blockId === source.blockId);
    const end = source.endBlockId
      ? sections.findIndex((section) => section.blockId === source.endBlockId)
      : start;
    if (start < 0 || end < start) return null;
    const first = start + (source.keepAnchor || Array.isArray(source.replacedParagraphs) ? 1 : 0);
    const paragraphs = sections.slice(first, end + 1)
      .filter((section) => section.type === "paragraph" && !section.inShape);
    const html = paragraphs.some(paragraph => paragraph.list)
      ? paragraphsToHtml(paragraphs) : paragraphs.map(renderParagraph).filter(Boolean).join("");
    if (html) return html;
  }
  if (isTableLikeBlockId(source.blockId) && Number.isInteger(source.rowIndex)) {
    const table = sections.find((s) => s.blockId === source.blockId);
    const row = table?.cellFormats?.[source.rowIndex];
    const cell = Array.isArray(row) ? row[source.cellIndex ?? 0] : null;
    const html = paragraphToHtml(cell);
    if (html) return html;
  }
  return null;
}

// TEMPLATE EXAMPLE CONTENT: keep a sample of each variable's original text so
// generation prompts can show the template's own format for rich sections
// (categorized reference lists, rubric regions). Paragraph variables take
// their span text; region variables take their tables serialized. Capped per
// variable to keep prompt size bounded.
// Sibling of mapLoopExampleRows' allFields: every variable's seeded default
// carries the DOCX's HTML, not only locked ones. The configure UI's Fixed
// toggle reads this default, so an unlocked field flipped to Fixed renders
// rich text with no save+reload. Locked variables also keep variable.value in
// sync. Region variables (regionTables) span several tables, so their text is
// the serialized region and no single cell owns the format.
function seedVariableLockedDefaults(result, sections) {
  const existing = Array.isArray(result.lockedFields) ? result.lockedFields : [];
  const byName = new Map(existing.map((f) => [f.name, f]));

  for (const variable of result.variables ?? []) {
    if (!variable?.name || variable.defaultOnly) continue;
    if (Array.isArray(variable.source?.regionTables) && variable.source.regionTables.length > 0) continue;

    const html = variableFormatHtml(variable, sections);
    const entry = byName.get(variable.name);
    if (html) {
      if (entry) {
        if (!isHtmlValue(entry.value)) entry.value = html;
      } else {
        byName.set(variable.name, { name: variable.name, value: html });
      }
      if (variable.locked && !isHtmlValue(variable.value)) variable.value = html;
    } else if (!entry) {
      const plain = collectVariableSourceText(variable.source ?? {}, sections);
      if (plain) byName.set(variable.name, { name: variable.name, value: plain });
    }
  }

  result.lockedFields = Array.from(byName.values());
}

function hydrateVariableExampleContent(result, semanticStructure) {
  const sections = semanticStructure?.sections ?? [];
  seedVariableLockedDefaults(result, sections);
  for (const variable of result.variables ?? []) {
    if (variable.binding === "grading_computation") {
      const content = variableFormatHtml(variable, sections) || collectVariableSourceText(variable.source ?? {}, sections);
      variable.exampleContent = content;
      variable.gradingTemplate ??= createGradingComputationTemplate(content);
    }
    if (variable?.locked) {
      // A plain value here came from a saved/LLM lockedField; the DOCX has the
      // real formatting, so upgrade it. An HTML value means a prior pass
      // already attached it, or the user edited it in the rich text editor.
      const html = variableFormatHtml(variable, sections);
      if (html && !isHtmlValue(variable.value)) {
        variable.value = html;
        // The editor reads classification.lockedFields, not variable.value, so
        // the inherited HTML has to land here too or the field renders plain.
        const existing = result.lockedFields ?? [];
        const entry = existing.find((f) => f?.name === variable.name);
        if (entry) entry.value = html;
        else existing.push({ name: variable.name, value: html });
      }
      continue;
    }
    if (variable?.defaultOnly) continue;
    if (variable.exampleContent) continue;
    const content = collectVariableSourceText(variable.source ?? {}, sections);
    if (content.length >= 40) {
      variable.exampleContent = content.length > VARIABLE_EXAMPLE_MAX_CHARS
        ? content.slice(0, VARIABLE_EXAMPLE_MAX_CHARS) + "…(truncated)"
        : content;
    }
  }
}
// Normalizes text to one key so comparisons ignore case, spacing, and punctuation.
function normalizeTextKey(text) {
  return String(text ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

// Returns the body after the number in a heading like "X. COURSE OUTLINE". Returns null otherwise.
function numberedOutlineHeadingBody(text) {
  if (!text) return null;
  const t = text.trim();
  let rest = null;

  const roman = t.match(/^((?:M{0,4}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3}))[.)\s]+)(.+)$/i);
  if (roman && /^[IVXLCDM]+[.)]/i.test(roman[1].trim())) {
    rest = roman[2];
  } else {
    const arabic = t.match(/^([0-9]+)[.)]\s+(.+)$/);
    if (arabic) rest = arabic[2];
  }

  if (rest == null || !rest.trim()) return null;
  if (rest.length > 80) return null;
  if (/[.]$/.test(rest.trim())) return null;
  return rest.trim();
}

// Document-order lookup for semantic sections; enrich phases sort extracted
// units by their position in the source document.
function buildSectionOrderIndex(semanticStructure) {
  const sections = semanticStructure?.sections ?? [];
  const orderIndex = new Map(sections.map((s, i) => [s.blockId, i]));
  const posOf = (source) => {
    const ids = [source?.blockId, source?.endBlockId, source?.tableBlockId];
    let best = Number.MAX_SAFE_INTEGER;
    for (const id of ids) {
      if (id == null) continue;
      const i = orderIndex.get(id);
      if (i != null && i < best) best = i;
    }
    return best;
  };
  return { sections, orderIndex, posOf };
}

function attachCanonicalSectionTitles(result, semanticStructure) {
  const { sections, posOf } = buildSectionOrderIndex(semanticStructure);

  const headings = [];
  for (let i = 0; i < sections.length; i += 1) {
    const s = sections[i];
    if (s?.type !== "paragraph") continue;
    // A row of a tab-built grid is content, not a title: its tab cells hold a
    // label and a value, and the auto-number marker alone would read as "A."
    if (s.tabCellCount >= 2) continue;
    const txt = String(s.fullText ?? s.text ?? "").trim();
    const body = numberedOutlineHeadingBody(txt);
    if (body != null) headings.push({ i, text: txt, fullKey: normalizeTextKey(txt), bodyKey: normalizeTextKey(body) });
  }

  const headingAt = (pos) => {
    let best = null;
    for (const h of headings) {
      if (h.i <= pos) best = h;
      else break;
    }
    return best;
  };

  // An LLM title that matches no heading is a synthetic group the model made, such as "Signatures".
  // Keep its label instead of snapping it to the previous numbered heading.
  const isHeadingVariant = (title) =>
    headings.some((h) => {
      const key = normalizeTextKey(title);
      return key !== "" && (key === h.fullKey || key === h.bodyKey);
    });

  const apply = (item) => {
    const pos = posOf(item.source);
    if (pos === Number.MAX_SAFE_INTEGER) return;
    const existing = String(item.source?.sectionTitle ?? "").trim();
    if (existing && !isHeadingVariant(existing)) return;
    const h = headingAt(pos);
    if (h) item.source = { ...(item.source ?? {}), sectionTitle: h.text };
  };

  for (const v of result.variables ?? []) apply(v);
  for (const l of result.loops ?? []) apply(l);
}

function propagateSectionTitlesWithinBlocks(result) {
  const byBlock = new Map();
  for (const v of result.variables ?? []) {
    const bid = v.source?.blockId;
    if (!bid) continue;
    if (!byBlock.has(bid)) byBlock.set(bid, []);
    byBlock.get(bid).push(v);
  }
  for (const group of byBlock.values()) {
    const titled = group.find((v) => v.source?.sectionTitle);
    if (!titled) continue;
    for (const v of group) {
      if (!v.source?.sectionTitle) v.source = { ...(v.source ?? {}), sectionTitle: titled.source.sectionTitle };
    }
  }
}

function mergeRegionVariablesByAnchor(result, semanticStructure) {
  const vars = result.variables ?? [];
  const byAnchor = new Map();
  vars.forEach((v, i) => {
    if (Array.isArray(v.source?.regionTables) && v.source.regionTables.length > 0) {
      const anchor = v.source.blockId;
      if (!byAnchor.has(anchor)) byAnchor.set(anchor, []);
      byAnchor.get(anchor).push(i);
    }
  });
  const drop = new Set();
  for (const idxs of byAnchor.values()) {
    if (idxs.length <= 1) continue;
    idxs.sort((a, b) => a - b);
    const keep = vars[idxs[0]];
    for (let k = 1; k < idxs.length; k += 1) {
      const other = vars[idxs[k]];
      keep.source.regionTables = [...new Set([...(keep.source.regionTables ?? []), ...(other.source?.regionTables ?? [])])];
      keep.source.replacedParagraphs = [...new Set([...(keep.source.replacedParagraphs ?? []), ...(other.source?.replacedParagraphs ?? [])])];
      drop.add(idxs[k]);
    }
    const heading = (semanticStructure?.sections ?? []).find((s) => s.blockId === keep.source.blockId);
    const headingText = String(heading?.fullText ?? heading?.text ?? "").trim();
    if (headingText) {
      keep.label = headingText;
      keep.source.sectionTitle = headingText;
      const slug = headingText.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
      const taken = new Set((result.variables ?? []).filter((v) => !drop.has(result.variables.indexOf(v))).map((v) => v.name));
      if (!taken.has(slug)) keep.name = slug;
    }
  }
  if (drop.size > 0) result.variables = vars.filter((_, i) => !drop.has(i));
}

// Rich-text inheritance for one cell. Only locked fields keep the DOCX's run
// formatting (a bold "PO1:" prefix) plus alignment as HTML: unlocked fields
// hold per-course content, and every consumer (compile, import, the configure
// UI) filters to locked fields anyway. Returns null when there is nothing to
// inherit, so the caller keeps the plain-text value.
function cellFormatHtml(table, rowIndex, cellIndex) {
  const rowFormats = table.cellFormats?.[rowIndex];
  const cellFmt = Array.isArray(rowFormats) ? rowFormats[cellIndex] : null;
  return paragraphToHtml(cellFmt) || null;
}

// exampleRows feeds the generation prompt, where HTML tags are noise. The
// formatted copy for the editor lives in lockedFields.
function stripHtmlRows(rows) {
  return rows.map((row) =>
    Object.fromEntries(
      Object.entries(row).map(([key, value]) => [
        key,
        typeof value === "string" ? value.replace(/<[^>]*>/g, "") : value,
      ]),
    ),
  );
}

// Materialize one loop's example rows from its template table, cells mapped
// by the loop's fields. Drops all-empty rows. When allFields is set, every
// field carries the DOCX's formatting: the configure UI seeds an unlocked
// field's default from this value, so a later Fixed toggle renders rich text
// without a save+reload round trip. Returns null when there is nothing to
// inherit, so the caller keeps the plain-text value.
function mapLoopExampleRows(table, startIndex, span, fields, { allFields = false } = {}) {
  return table.fullRows
    .slice(startIndex, startIndex + span)
    .map((row, offset) => {
      const rowIndex = startIndex + offset;
      const item = {};
      for (const field of fields ?? []) {
        if (field?.name && Number.isInteger(field.cellIndex)) {
          const plain = cleanupLockedText(row[field.cellIndex]);
          if (!plain) continue;
          const attachFormat = allFields || field.locked;
          const lockedFieldFormat =
            attachFormat && !isHtmlValue(row[field.cellIndex])
              ? cellFormatHtml(table, rowIndex, field.cellIndex)
              : null;
          item[field.name] = lockedFieldFormat ?? plain;
        }
      }
      return item;
    })
    .filter((row) => Object.keys(row).length > 0);
}

function hydrateLoopDefaults(result, semanticStructure) {
  const lockedByName = new Map(
    (result.lockedFields ?? []).map((f) => [f.name, f]),
  );

  for (const loop of result.loops ?? []) {
    const table = (semanticStructure.sections ?? []).find(
      (s) => s.blockId === loop.source?.tableBlockId,
    );
    if (!Array.isArray(table?.fullRows)) continue;

    const startIndex = Number.isInteger(loop.source.templateRowIndex)
      ? loop.source.templateRowIndex
      : 0;

    let span =
      Number.isInteger(loop.source.rowSpan) && loop.source.rowSpan > 0
        ? Math.min(loop.source.rowSpan, table.fullRows.length - startIndex)
        : table.fullRows.length - startIndex;

    if (loop.binding === "grading_system") {
      const nextLoop = (result.loops ?? []).filter(other => other !== loop && other.source?.tableBlockId === loop.source.tableBlockId && other.source.templateRowIndex > startIndex);
      const end = Math.min(table.fullRows.length, ...nextLoop.map(other => other.source.templateRowIndex));
      span = end - startIndex;
      loop.source.rowSpan = span;
    }

    const rows = mapLoopExampleRows(table, startIndex, span, loop.fields, { allFields: true });
    // Standard-field resolution needs source rows for template-owned cells even
    // when the rest of the loop is editable/program-managed.
    if (loop.binding === "grading_system" || loop.valueSource === "calendar" ||
      loop.fields?.some(field => field.valueSource === "template")) {
      // Every original row is a separate target, including blank/static rows.
      loop.templateRows = table.fullRows.slice(startIndex, startIndex + span).map((row, offset) =>
        Object.fromEntries((loop.fields ?? []).map(field => [field.name,
          cellFormatHtml(table, startIndex + offset, field.cellIndex) || String(row[field.cellIndex] ?? ""),
        ])));
      if (loop.binding === "grading_system") {
        loop.gradingRowBindings ??= loop.templateRows.map(() => null);
      } else if (loop.valueSource === "calendar") {
        const bindings = [];
        const periodField = loop.fields.find(field => getRequirementColumnRole(field) === "period");
        const periodContinuations = [];
        for (const index of loop.templateRows.keys()) {
          const continuation = table.cellTopology?.rows?.[startIndex + index]?.[periodField?.cellIndex]?.continuation;
          // Only inherit a period when the DOCX explicitly merges this cell.
          bindings.push(continuation
            ? bindings[index - 1] ?? null
            : loop.requirementRowBindings?.[index] ?? null);
          periodContinuations.push(continuation === true);
        }
        loop.requirementRowBindings = bindings;
        if (periodField) loop.requirementPeriodContinuations = periodContinuations;
      }
    }

    // TEMPLATE EXAMPLE ROWS: keep the template's own rows for every loop, not
    // only locked ones. Generation prompts render these so the model matches
    // the template's per-row format, tone, and level of detail. Locked loops
    // carry their full rows in lockedFields; unlocked loops would otherwise
    // reach the model as bare field names with no format reference.
    // exampleRows stays plain text: it is read by the generation prompt, not
    // the rich text editor. The formatted copy lives in lockedFields below.
    loop.exampleRows = stripHtmlRows(rows).slice(0, EXAMPLE_ROWS_MAX);

    if (rows.length > 0) {
      lockedByName.set(loop.name, { name: loop.name, value: rows });
    }
  }

  result.lockedFields = Array.from(lockedByName.values());
}

function deriveSectionOrderAndSections(result, semanticStructure) {
  const { posOf } = buildSectionOrderIndex(semanticStructure);
  const byPos = (a, b) => posOf(a.source) - posOf(b.source);
  result.variables = [...(result.variables ?? [])].sort(byPos);
  result.loops = [...(result.loops ?? [])].sort(byPos);

  const entries = [
    ...(result.variables ?? []).map((v) => ({ kind: "variable", name: v.name, label: v.label, pos: posOf(v.source), sectionTitle: v.source?.sectionTitle, aiConfig: v.aiConfig })),
    ...(result.loops ?? []).map((l) => ({ kind: "loop", name: l.name, label: l.label, pos: posOf(l.source), sectionTitle: l.source?.sectionTitle ?? l.label, aiConfig: l.aiConfig })),
  ].sort((a, b) => a.pos - b.pos);
  result.sectionOrder = entries.map((e) => e.name);
  result.sections = entries.map((e) => ({
    id: e.name,
    label: e.sectionTitle || e.label || e.name,
    kind: e.kind,
    aiConfig: e.aiConfig ?? { enabled: true },
  }));
}

// Sibling of mapLoopExampleRows for a stored lockedFields loop value: rebuilds
// each row's HTML for locked fields, keeping editable cells as the user typed.
// Row order matches the stored value, which the editor owns.
function upgradeLoopLockedRows(loop, rows, table) {
  if (!Array.isArray(rows) || !Array.isArray(table?.fullRows)) return rows;
  const startIndex = Number.isInteger(loop.source?.templateRowIndex)
    ? loop.source.templateRowIndex
    : 0;
  return rows.map((row, offset) => {
    if (!row || typeof row !== "object") return row;
    const rowIndex = startIndex + offset;
    const next = { ...row };
    for (const field of loop.fields ?? []) {
      if (!field?.name || !field.locked || !Number.isInteger(field.cellIndex)) continue;
      if (isHtmlValue(next[field.name])) continue;
      const html = cellFormatHtml(table, rowIndex, field.cellIndex);
      if (html) next[field.name] = html;
    }
    return next;
  });
}

// Rich-text inheritance for a saved structure. Templates configured before
// format inheritance store plain-text locked values, and the configure UI has
// no DOCX to read, so the template's own formatting never reaches the editor.
// The DOCX is still on disk, so re-attach here: locked cells get the DOCX's
// HTML, editable cells keep what the user typed. Mutates lockedFields in place.
function attachLockedFormatToStructure(structure, lockedFields, semanticStructure) {
  if (!structure || !lockedFields || typeof lockedFields !== "object") return;
  if (Array.isArray(lockedFields)) return;
  const sections = semanticStructure?.sections ?? [];
  const tableByBlockId = new Map(sections.filter((s) => s.type === "table").map((t) => [t.blockId, t]));

  // Only locked variables: this map is persisted as template.lockedFields and
  // read by generation prompts as authoritative locked content, so seeding an
  // unlocked field here would present the template's text as institutional
  // truth. The unlocked default is seeded at analyze time instead, where the
  // frontend's save filter drops it and keeps only the user's locked keys.
  for (const variable of structure.variables ?? []) {
    if (!variable?.locked) continue;
    const current = lockedFields[variable.name];
    if (typeof current !== "string") continue;
    // A value saved before multi-paragraph inheritance looks like HTML but is
    // missing the cell's later lines ("FREDDIE B. PRIANES, MIT" without
    // "Program Chair, BSIT"). Re-attach when the source carries more text.
    const html = variableFormatHtml(variable, sections);
    if (!html) continue;
    if (isHtmlValue(current) && !isStaleLockedValue(current, html)) continue;
    lockedFields[variable.name] = html;
  }

  for (const loop of structure.loops ?? []) {
    const table = tableByBlockId.get(loop.source?.tableBlockId);
    if (!table) continue;
    const rows = lockedFields[loop.name];
    const next = upgradeLoopLockedRows(loop, rows, table);
    if (next !== rows) lockedFields[loop.name] = next;
  }
}

module.exports = {
  serializeTableRowsAsText,
  numberedOutlineHeadingBody,
  VARIABLE_EXAMPLE_MAX_CHARS,
  collectVariableSourceText,
  mapLoopExampleRows,
  hydrateVariableExampleContent,
  attachLockedFormatToStructure,
  attachCanonicalSectionTitles,
  propagateSectionTitlesWithinBlocks,
  mergeRegionVariablesByAnchor,
  hydrateLoopDefaults,
  deriveSectionOrderAndSections,
};
