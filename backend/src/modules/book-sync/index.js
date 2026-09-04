"use strict";

// Public interface of the book-sync module. Other modules and scripts must
// import through this barrel — never from book-sync.service / book.repository
// / sources/* / integrations/* directly — so book-sync internals can move
// without breaking consumers. Route mounting (book-sync.job.js cron) is
// wired by the app, not here.

const bookSyncService = require("./book-sync.service");
const { upsertBook, findExistingBook } = require("./book.repository");
const { generateKeywords } = require("./integrations/keyword-generator");
const { buildSearchQueriesFromCourses } = require("./utils/book-sync.utils");
const { SOURCE_TYPES } = require("./utils/constants");
const { getSyncConfig, updateSyncConfig } = require("./sync-config.service");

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
  SOURCE_TYPES,
};
