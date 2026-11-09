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
// this long, then resume the next night. ~460 pages total. The library's
// server is the variable we do not control: healthy nights run 40-60 min end
// to end, while a degraded night measured ~59 items/min (13 hours for the
// whole catalog). The budget is sized so even a slow night finishes a full
// pass, and a fast one is over well before it matters. Each run is resumable
// at a page boundary, so this is a ceiling, not a work estimate.
const KOHA_SWEEP_TIME_BUDGET_MS = 5 * 60 * 60 * 1000;
// Upper bound on catalog pages (45k items / 100 per page ≈ 450).
const KOHA_CATALOG_MAX_PAGES = 500;

// Adaptive MARC-fetch concurrency: optimistic start (server handles bursts),
// halving toward the floor on failures (it drops connections ~6 concurrent
// under sustained load), +1 after this many clean successes. Raised 10 -> 16
// after the 2026-09-15 full scan held 10-wide across 40+ fetch-heavy pages
// with zero failures; AIMD self-corrects if the server disagrees.
const KOHA_CONCURRENCY_MAX = 16;
const KOHA_CONCURRENCY_MIN = 3;
const KOHA_CONCURRENCY_STEP_UP_AFTER = 25;

module.exports = {
  SOURCE_TYPES,
  OPENALEX_BASE_URL,
  MIN_REQUEST_INTERVAL_MS,
  OAPEN_BASE_URL,
  MAX_BOOK_AGE_YEARS,
  KOHA_MIN_YEAR,
  KOHA_SWEEP_TIME_BUDGET_MS,
  KOHA_CATALOG_MAX_PAGES,
  KOHA_CONCURRENCY_MAX,
  KOHA_CONCURRENCY_MIN,
  KOHA_CONCURRENCY_STEP_UP_AFTER,
  SUPPLEMENTARY_MAX_PER_COURSE,
};
