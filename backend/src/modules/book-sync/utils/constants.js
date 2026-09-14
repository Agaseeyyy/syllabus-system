const SOURCE_TYPES = {
  OPEN_ALEX: "OPEN_ALEX",
  OAPEN: "OAPEN",
  CSPC_LIBRARY: "CSPC_LIBRARY",
};

const OPENALEX_BASE_URL = "https://api.openalex.org";
const MIN_REQUEST_INTERVAL_MS = 100;

const OAPEN_BASE_URL = "https://library.oapen.org/rest";

const MAX_BOOK_AGE_YEARS = 5;

const KOHA_MIN_YEAR = 2020;
const SUPPLEMENTARY_MAX_PER_COURSE = 8;

// Nightly Koha sweep: walk the catalog from the persisted cursor for at most
// this long, then resume the next night. ~450 pages total; at a few minutes
// per page a full cycle completes in roughly a week.
const KOHA_SWEEP_TIME_BUDGET_MS = 75 * 60 * 1000;
// Upper bound on catalog pages (45k items / 100 per page ≈ 450).
const KOHA_CATALOG_MAX_PAGES = 500;

module.exports = {
  SOURCE_TYPES,
  OPENALEX_BASE_URL,
  MIN_REQUEST_INTERVAL_MS,
  OAPEN_BASE_URL,
  MAX_BOOK_AGE_YEARS,
  KOHA_MIN_YEAR,
  KOHA_SWEEP_TIME_BUDGET_MS,
  KOHA_CATALOG_MAX_PAGES,
  SUPPLEMENTARY_MAX_PER_COURSE,
};
