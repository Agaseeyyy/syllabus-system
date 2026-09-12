"use strict";

// Public interface of the book-sync module. Other modules and scripts must
// import through this barrel — never from book-sync.service / book.repository
// / sources/* / integrations/* directly — so book-sync internals can move
// without breaking consumers. App wiring uses startBookSyncJob from here.

const bookSyncService = require("./book-sync.service");
const { upsertBook, findExistingBook } = require("./book.repository");
const { generateKeywords } = require("./integrations/keyword-generator");
const { buildSearchQueriesFromCourses } = require("./utils/book-sync.utils");
const { SOURCE_TYPES } = require("./utils/constants");
const { getSyncConfig, updateSyncConfig } = require("./sync-config.service");
const { startBookSyncJob } = require("./book-sync.job");

module.exports = {
  runBookSync: bookSyncService.runBookSync,
  runBackfillPhases: bookSyncService.runBackfillPhases,
  BACKFILL_PHASES: bookSyncService.BACKFILL_PHASES,
  backfillEmbeddings: bookSyncService.backfillEmbeddings,
  backfillDescriptions: bookSyncService.backfillDescriptions,
  ingestContentForBooks: bookSyncService.ingestContentForBooks,
  rechunkBooksWithShortContent: bookSyncService.rechunkBooksWithShortContent,
  upgradeThinBooks: bookSyncService.upgradeThinBooks,
  upsertBook,
  findExistingBook,
  generateKeywords,
  buildSearchQueriesFromCourses,
  getSyncConfig,
  updateSyncConfig,
  startBookSyncJob,
  SOURCE_TYPES,
};
