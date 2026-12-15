// Declarative DOCX filling through ONLYOFFICE Document Builder using compiled Semantic Slots.
// Node computes the fill plan as pure JSON data; the program that applies it is the
// static builder/scripts/fill-document.script.js (no generated source, no interpolation).
const fs = require("fs/promises");
const os = require("os");
const path = require("path");
const AdmZip = require("adm-zip");
const { AppError } = require("../../../shared/utils/AppError");
const { getDocxDefaultFont } = require("../../../shared/utils/docx-font");
const { normalizeDocxJustification } = require("../../../shared/utils/docx-justification");
const { runStaticBuilderScript } = require("../docx/docbuilder-runtime");
const { ANNOTATION_DIMENSIONS, annotationDimensionColor } = require("@syllabus-system/shared");
const {
  parseHtmlToRuns,
  parseHtmlToParagraphs,
  scaleIndentsForTableCells,
} = require("./html-parse");

/**
 * Manual annotation switch, in one place. Absent means "staff default" (on);
 * once a value is supplied only a real boolean true enables the layer, so
 * "false", 0, null and "true" all render clean instead of silently annotating.
 */
function annotationsEnabled(value) {
  return value === undefined ? true : value === true;
}

// The DOCX side of the annotation palette. Runs carry the dimension key only;
// this map turns it into a Word highlight value inside the fill script.
// Configured dimensions (options.annotationDimensions) replace the built-in
// defaults so a custom dimension gets its own Word highlight; a dimension
// without a palette colour falls back to grey.
function configuredAnnotationDimensions(options = {}) {
  const list = Array.isArray(options.annotationDimensions) ? options.annotationDimensions : null;
  if (!list?.length) {
    return ANNOTATION_DIMENSIONS.map((dimension) => ({
      key: dimension.key,
      label: dimension.label,
      color: dimension.color,
    }));
  }
  return list
    .filter((dimension) => dimension && typeof dimension.key === "string" && dimension.key.trim())
    .map((dimension) => ({
      key: dimension.key.trim().toLowerCase(),
      label: typeof dimension.label === "string" && dimension.label.trim() ? dimension.label.trim() : dimension.key,
      color: annotationDimensionColor(dimension),
    }));
}

function annotationHighlightsFor(dimensions) {
  return Object.fromEntries(dimensions.map((dimension) => [dimension.key, dimension.color]));
}

// One-line key for the coloured runs, derived from the same dimension map
// so the legend can never disagree with the colours actually applied.
function annotationLegendFor(dimensions) {
  return `Highlights: ${dimensions.map((dimension) => `${dimension.label} (${dimension.color})`).join(", ")}`;
}

const DEFAULT_ANNOTATION_DIMENSIONS = configuredAnnotationDimensions();

function fillPlanHasAnnotations(value, highlights = annotationHighlightsFor(DEFAULT_ANNOTATION_DIMENSIONS)) {
  if (Array.isArray(value)) return value.some((item) => fillPlanHasAnnotations(item, highlights));
  if (value && typeof value === "object") {
    if (typeof value.annotation === "string" && highlights[value.annotation]) return true;
    return Object.values(value).some((item) => fillPlanHasAnnotations(item, highlights));
  }
  return false;
}

const FILL_SCRIPT = "fill-document.script.js";

/**
 * Resolves semantic slot definitions for a template.
 * Checks structure.slots first, then customXml/syllabus-slots.json inside the DOCX.
 */
function resolveSlotsFromTemplate(templatePath, structure) {
  if (structure?.slots && (structure.slots.scalars || structure.slots.loops)) {
    return structure.slots;
  }
  try {
    const zip = new AdmZip(templatePath);
    const entry = zip.getEntry("customXml/syllabus-slots.json");
    if (entry) {
      const manifest = JSON.parse(zip.readAsText(entry));
      if (manifest?.slots) return manifest.slots;
    }
  } catch (_e) {}
  return null;
}

// Measured tag set of parseHtmlToRuns: anything else would be silently
// dropped from the filled document, so unsupported markup is an error.
const VALUE_TAG_RE = /<\s*\/?\s*([a-zA-Z0-9]+)[^>]*>/g;
const SUPPORTED_VALUE_TAGS = new Set(["b", "strong", "i", "em", "u", "s", "strike", "sup", "sub", "br", "p", "div", "span"]);
const JUSTIFIED_INLINE_BINDINGS = new Set(["course_description"]);
function assertRichTextSupported(html, slotName) {
  VALUE_TAG_RE.lastIndex = 0;
  let m;
  while ((m = VALUE_TAG_RE.exec(html))) {
    const tag = m[1].toLowerCase();
    if (!SUPPORTED_VALUE_TAGS.has(tag)) {
      throw new AppError(
        `Value for slot "${slotName}" uses unsupported markup <${tag}>. Allowed: ${[...SUPPORTED_VALUE_TAGS].join(", ")}.`,
        400,
      );
    }
  }
}

// §67: a paragraph carrying a URL must not default to "both" (justify) —
// OOXML/Word stretches an unbreakable long URL with letter spacing in PDF/DOCX.
// Generic and read-time: works for old and new plain-text cells alike, with no
// storage, hash or template-config change. An explicit authored alignment is
// still returned by parseHtmlToParagraphs as paragraph.jc and always wins.
function paragraphContainsUrl(paragraph) {
  return /https?:\/\//i.test((paragraph.runs || []).map(run => run.text || "").join(""));
}

function applyDefaultAlignment(paragraphs, alignment) {
  return paragraphs.map(paragraph => {
    if (paragraph.type === "table") return { ...paragraph,
      spans: paragraph.spans.map(row => row.map(cell => cell ? { ...cell,
        paragraphs: applyDefaultAlignment(cell.paragraphs, cell.align ?? alignment),
      } : cell)),
    };
    const isList = Boolean(paragraph.list) || paragraph.hangIndent > 0;
    // Lists and URL-bearing paragraphs default to left; everything else keeps
    // the historical "both" fallback. A configured template defaultAlignment
    // and explicit inline styles are applied after this fallback (below).
    const fallback = isList || paragraphContainsUrl(paragraph) ? "left" : "both";
    // Older editor defaults were serialized as explicit justification. Let
    // LIST defaults replace that value for lists only — narrowing this from
    // `fallback === "left"` is mandatory so a URL fallback can never silently
    // demote an explicitly authored text-align: justify. Center/right/left
    // choices and configured template alignment stay intact.
    const authoredAlignment = paragraph.jc === "both" && isList ? undefined : paragraph.jc;
    return paragraph.type ? paragraph : { ...paragraph, jc: authoredAlignment ?? alignment ?? fallback };
  });
}

/**
 * Builds the JSON fill plan for compiled templates with semantic slots:
 * every slot resolved to its tag and pre-parsed content, ready for the
 * static fill script to apply through the CLI --argument channel.
 */
function buildFillArgument(templatePath, outputPath, options = {}) {
  const {
    slots = { scalars: [], loops: [] },
    data = {},
    lockedFields = {},
    defaultFontFamily = "Arial",
    structureLoops = [],
    structureVariables = [],
    // Manual SDG/GAD/AI marks are a staff-facing reading aid; public share
    // forces this off so a shared PDF can never carry them.
    annotations,
  } = options;
  const parseOptions = { annotations: annotationsEnabled(annotations) };

  const scalars = [];
  for (const scalar of slots.scalars || []) {
    const defaultAlignment = structureVariables.find(variable => variable.name === scalar.name)?.defaultAlignment ?? scalar.defaultAlignment;
    const defaultJc = defaultAlignment === "justify" ? "both" : defaultAlignment;
    const rawVal = data[scalar.name] ?? lockedFields[scalar.name] ?? "";
    const isBlock = scalar.type === "blockText";
    const tag = scalar.tag || (isBlock ? `s__block_${scalar.name}` : `s__${scalar.name}`);

    if (isBlock) {
      scalars.push({ kind: "block", tag, drawing: scalar.drawing, paragraphs: applyDefaultAlignment(parseHtmlToParagraphs(rawVal, parseOptions), defaultJc) });
    } else {
      if (scalar.richText) assertRichTextSupported(String(rawVal ?? ""), scalar.name);
      // Same contract as the loop cells: tag-bearing values from the rich
      // editor parse into runs even when the slot is not marked rich-text.
      const rawText = String(rawVal ?? "");
      const isHtml = scalar.richText || /<[a-z][^>]*>/i.test(rawText.trim());
      const parsedRuns = isHtml ? parseHtmlToRuns(rawText, parseOptions) : [{ text: rawText }];
      // The marker pseudo-run cannot become an inline run (a break inside a
      // cell is not rendered by Word or x2t): strip it and ask the fill script
      // for a body-level page break below the element hosting this slot.
      const pageBreakAfter = parsedRuns.some((r) => r.pageBreak === true);
      const runs = pageBreakAfter ? parsedRuns.filter((r) => r.pageBreak !== true) : parsedRuns;
      // Explicit editor/template alignment wins. Only semantic prose defaults
      // to justification; line-oriented metadata keeps the source alignment.
      const alignMatch = isHtml ? rawText.match(/text-align:\s*([a-z]+)/i) : null;
      const align = alignMatch
        ? ({ justify: "both", start: "left", end: "right" }[alignMatch[1].toLowerCase()] ?? alignMatch[1].toLowerCase())
        : defaultJc ?? (JUSTIFIED_INLINE_BINDINGS.has(scalar.binding) ? "both" : undefined);
      scalars.push({
        kind: "inline",
        tag,
        runs,
        ...(align ? { align } : {}),
        ...(!align ? { downgradeInheritedJustification: true } : {}),
        ...(pageBreakAfter ? { pageBreakAfter: true } : {}),
      });
    }
  }

  const loops = [];
  for (const loop of slots.loops || []) {
    const configuredLoop = structureLoops.find(entry => entry.name === loop.name);
    const tag = loop.tag || `s__loop_${loop.name}`;
    // Exact key contract: name-aliasing (course_ prefix, case-insensitive) is
    // silent drift acceptance — validateTemplateData already 400s on missing
    // or non-array loop data, so a throw here means the two views disagree.
    const rowsData = data[loop.name];
    if (!Array.isArray(rowsData)) {
      throw new AppError(
        `Loop data for '${loop.name}' must be an array (got ${typeof rowsData})`,
        400,
      );
    }

    const formattedRows = [];
    for (let rowIndex = 0; rowIndex < rowsData.length; rowIndex += 1) {
      const rowItem = rowsData[rowIndex];
      if (!rowItem || typeof rowItem !== "object") continue;
      const cells = [];

      // Check special care week banner
      if (
        rowItem.show_care_week ||
        rowItem.row_type === "care_week" ||
        String(rowItem.course_contents).trim() === "CARE WEEK" ||
        String(rowItem.course_content).trim() === "CARE WEEK" ||
        String(rowItem.topics).trim() === "CARE WEEK"
      ) {
        cells.push({
          colIdx: 0,
          paragraphs: scaleIndentsForTableCells(
            parseHtmlToParagraphs(rowItem.duration || rowItem.week || "CARE WEEK", parseOptions)
          ),
        });
        cells.push({
          colIdx: 1,
          paragraphs: parseHtmlToParagraphs("CARE WEEK", parseOptions),
        });
      } else {
        for (const field of loop.fields || []) {
          if (!field?.name) continue;
          const defaultAlignment = configuredLoop?.fields?.find(column => column.name === field.name)?.defaultAlignment ?? field.defaultAlignment;
          // A vertical-merge continuation has no independent period cell; keep
          // its source content untouched while still writing that row's task and timeframe.
          if (field.binding === "requirement_period" && loop.requirementPeriodContinuations?.[rowIndex] === true) continue;
          // Editable columns are guaranteed present by validateTemplateData;
          // locked columns may legitimately be absent from rows and render
          // empty. Column-name aliasing (course_content↔topics, week↔duration)
          // is removed: it hid contract drift behind a lucky guess.
          const cellRaw = rowItem[field.name] ?? "";
          const colIdx = Number.isInteger(field.cellIndex) ? field.cellIndex : 0;
          // The click-to-edit rich editor stores HTML even in cells the
          // template did not mark rich-text, so tag-bearing values parse as
          // paragraphs here too — the plain branch would write "<p>…</p>"
          // verbatim into the DOCX. Plain values split on newlines into
          // separate paragraphs: as one paragraph the \n become manual line
          // breaks, and a justified cell (w:jc both, inherited from the
          // source template) then stretches every short line to full width.
          const cellText = String(cellRaw ?? "");
          const isHtmlCell = /<[a-z][^>]*>/i.test(cellText.trim());
          const paragraphs = field.richText || isHtmlCell
            ? scaleIndentsForTableCells(parseHtmlToParagraphs(cellRaw, parseOptions))
            : cellText.split("\n").map((line) => ({ runs: [{ text: line }] }));
          // Copied cell paragraphs can inherit justification and paragraph
          // gaps from table styles even when GetJc() has no direct value.
          // Set content defaults explicitly; authored HTML still takes priority.
          cells.push({ colIdx, paragraphs: applyDefaultAlignment(paragraphs, defaultAlignment === "justify" ? "both" : defaultAlignment)
            .map(paragraph => paragraph.type === "pageBreak" ? paragraph : {
            ...paragraph,
            spacing: { before: 0, after: 0, ...paragraph.spacing },
          }) });
        }
      }
      formattedRows.push({ cells });
    }
    const structLoop = (structureLoops || []).find(
      (sl) => sl?.name === loop.name,
    );
    loops.push({
      tag,
      rows: formattedRows,
      preserveRows: Boolean(loop.preserveRows),
      protectedCols: Array.isArray(structLoop?.protectedColIndices)
        ? structLoop.protectedColIndices
        : [],
    });
  }

  // The legend ships only when the layer is on AND the plan actually
  // carries a highlighted run — an unmarked document gets no key line.
  const annotationDimensions = configuredAnnotationDimensions(options);
  const annotationHighlights = annotationHighlightsFor(annotationDimensions);
  const hasAnnotations = parseOptions.annotations && fillPlanHasAnnotations({ scalars, loops }, annotationHighlights);

  return {
    templatePath,
    outputPath,
    defaultFontFamily,
    scalars,
    loops,
    // Omitted entirely when the annotation layer is off, so the payload holds
    // no colour a disabled export could apply.
    ...(parseOptions.annotations ? { annotationHighlights } : {}),
    ...(hasAnnotations ? { annotationLegend: annotationLegendFor(annotationDimensions) } : {}),
  };
}

/**
 * Builds a filled DOCX document using ONLYOFFICE DocumentBuilder.
 *
 * @param {string} templatePath - Path to the DOCX template file
 * @param {Object} data - Structured syllabus contents (variables, loops, locked fields)
 * @param {Object} structure - Template structure schema (variables, loops, lockedFields)
 * @returns {Promise<{ buffer: Buffer }>}
 */
async function buildDocumentWithDocbuilder(templatePath, arg2, arg3 = {}, options = {}) {
  if (!templatePath) {
    throw new AppError("Template path is required for document generation", 400);
  }

  let structure;
  let data;

  if (arg2 && (arg2.variables || arg2.loops || arg2.lockedFields)) {
    structure = arg2;
    data = arg3 || {};
  } else if (arg3 && (arg3.variables || arg3.loops || arg3.lockedFields)) {
    structure = arg3;
    data = arg2 || {};
  } else {
    data = arg2 || {};
    structure = arg3 || {};
  }

  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "syllabus-docbuilder-"));
  const outputPath = path.join(tempDir, "output.docx");

  try {
    const absPath = path.resolve(templatePath);
    let slots = resolveSlotsFromTemplate(absPath, structure);

    if (!slots && structure && (structure.variables || structure.loops)) {
      const { buildSlotManifest } = require("./template-compiler");
      const manifest = buildSlotManifest(structure);
      if (manifest?.slots?.scalars?.length || manifest?.slots?.loops?.length) {
        slots = manifest.slots;
      }
    }

    if (!slots) {
      throw new AppError("Template does not contain compiled semantic slots", 400);
    }

    // A failure to read styles.xml is a real defect in the compiled artifact —
    // let it surface instead of silently rendering in Arial.
    const defaultFontFamily = (await getDocxDefaultFont(absPath)) || "Arial";

    const argument = buildFillArgument(absPath, outputPath, {
      slots,
      data,
      lockedFields: structure.lockedFields || {},
      defaultFontFamily,
      structureLoops: structure.loops || [],
      structureVariables: structure.variables || [],
      annotations: annotationsEnabled(options.annotations),
      annotationDimensions: options.annotationDimensions,
    });

    if (process.env.DEBUG_SCRIPT) {
      try { require("fs").writeFileSync(process.env.DEBUG_SCRIPT, JSON.stringify(argument, null, 2)); } catch (_e) {}
    }

    const fillOutput = await runStaticBuilderScript(FILL_SCRIPT, argument, absPath);
    // The fill script can only report through its stdout channel, and this fill
    // run's stdout is otherwise discarded, so relay its ANNOTATION_HIGHLIGHT_FAILED
    // lines. The relay itself is a backend diagnostic and, like every other
    // template warning in this codebase, it goes to stderr (console.warn), never to
    // stdout: stdout is the builder scripts' data channel.
    for (const line of String(fillOutput || "").split(/\r?\n/)) {
      if (line.includes("ANNOTATION_HIGHLIGHT_FAILED:")) console.warn(`[docbuilder] fill ${path.basename(absPath)}: ${line.trim()}`);
    }

    const docxBuffer = await fs.readFile(outputPath);
    return { buffer: normalizeDocxJustification(docxBuffer) };
  } catch (err) {
    if (err instanceof AppError) throw err;
    // Document Builder prints uncaught script errors on its output stream; the
    // fill script encodes contract failures as MISSING_SLOT:/LEFTOVER_TOKENS:
    // so a stale or damaged compiled template becomes an actionable 409.
    const scriptOutput = `${err?.stdout ?? ""}${err?.stderr ?? ""}${err?.message ?? ""}`;
    const missing = scriptOutput.match(/MISSING_SLOT:([a-zA-Z0-9_]+(?:\([a-z ]*\))?)/);
    if (missing) {
      throw new AppError(
        `Compiled template is missing slot "${missing[1]}". Recompile the template.`,
        409,
      );
    }
    const leftover = scriptOutput.match(/LEFTOVER_TOKENS:([^\r\n]+)/);
    if (leftover) {
      throw new AppError(
        `Fill left unfilled token(s): ${leftover[1]}. Recompile the template.`,
        409,
      );
    }
    throw new AppError(`DocBuilder document compilation failed: ${err.message}`, 500);
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
}

module.exports = {
  buildDocumentWithDocbuilder,
  annotationsEnabled,
  buildFillArgument,
  resolveSlotsFromTemplate,
  applyDefaultAlignment,
  configuredAnnotationDimensions,
  annotationHighlightsFor,
  annotationLegendFor,
};
