const TEMPLATE_DEFAULT_MIN_ROWS = 1;
const TEMPLATE_DEFAULT_MAX_ROWS = 40;
const TEMPLATE_COMPILED_SUFFIX = ".compiled";

const TERM_WEEKS = Number(process.env.TERM_WEEKS) || 18;
const MIDTERM_WEEK = Math.floor(TERM_WEEKS / 2);

const CARE_WEEK_ROW_TYPE = "care_week";
const NORMAL_WEEK_ROW_TYPE = "normal";

const ROW_TYPE_FIELD = "row_type";

const MAX_TEXT_LENGTH = 60;

const RICH_TEXT_RUNS_CONTENT_TYPE = "richTextRuns";

const BLOCK_TAGS = new Set(["p", "ul", "ol", "h1", "h2", "h3", "h4", "blockquote", "table"]);

/**
 * Row condition rules — data-driven control field registry.
 *
 * Each rule defines a conditional row variant that easy-template-x renders
 * via {#field}...{/field} conditionals. Adding a new rule here automatically
 * enables detection, compilation, and export without code changes elsewhere.
 *
 * Fields:
 * - field:      The show_ tag name inserted into the compiled DOCX.
 * - rowType:    The row_type value this rule matches during export.
 * - pattern:    RegExp tested against cell text to detect matching rows
 *               in the source DOCX during enrichment and compilation.
 * - complement: The default field name for non-matching (normal) rows.
 */
const ROW_CONDITION_RULES = [
  {
    field: "show_care_week",
    rowType: CARE_WEEK_ROW_TYPE,
    pattern: /care\s*week/i,
    complement: "show_normal_week",
  },
];

module.exports = {
  TEMPLATE_DEFAULT_MIN_ROWS,
  TEMPLATE_DEFAULT_MAX_ROWS,
  TEMPLATE_COMPILED_SUFFIX,
  TERM_WEEKS,
  MIDTERM_WEEK,
  CARE_WEEK_ROW_TYPE,
  NORMAL_WEEK_ROW_TYPE,
  ROW_TYPE_FIELD,
  MAX_TEXT_LENGTH,
  RICH_TEXT_RUNS_CONTENT_TYPE,
  BLOCK_TAGS,
  ROW_CONDITION_RULES,
};
