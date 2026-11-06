-- Concurrent GIN index for the discovery description path.
-- Matches the application expression in
-- backend/src/modules/book-lookup/lib/catalog-evidence.js (runMetadata "description"):
--   WHERE b.description IS NOT NULL AND to_tsvector('english', b.description) @@ query
-- NULL rows are excluded by the app filter; GIN does not index NULL keys.
-- Two-arg to_tsvector(regconfig, text) is IMMUTABLE, so it may be an expression index.
CREATE INDEX CONCURRENTLY IF NOT EXISTS "book_description_english_tsvector_idx"
ON "book" USING gin (to_tsvector('english', description));
