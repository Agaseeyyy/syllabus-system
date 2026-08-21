const TEMPLATE_DEFAULT_MIN_ROWS = 1;
const TEMPLATE_DEFAULT_MAX_ROWS = 40;

const TERM_WEEKS = Number(process.env.TERM_WEEKS) || 18;
const MIDTERM_WEEK = Math.floor(TERM_WEEKS / 2);

const CARE_WEEK_ROW_TYPE = "care_week";
const NORMAL_WEEK_ROW_TYPE = "normal";
const ROW_TYPE_FIELD = "row_type";
const MAX_TEXT_LENGTH = 60;

const BLOCK_TAGS = new Set(["p", "ul", "ol", "h1", "h2", "h3", "h4", "blockquote", "table"]);

module.exports = {
  TEMPLATE_DEFAULT_MIN_ROWS,
  TEMPLATE_DEFAULT_MAX_ROWS,
  TERM_WEEKS,
  MIDTERM_WEEK,
  CARE_WEEK_ROW_TYPE,
  NORMAL_WEEK_ROW_TYPE,
  ROW_TYPE_FIELD,
  MAX_TEXT_LENGTH,
  BLOCK_TAGS,
};
