-- ISBN identifies a publication, not a catalog record.
--
-- The conflated-row bug fused separate biblio records into one `book` row and
-- then had to pick a single isbn13, so one book's ISBN silently overwrote the
-- other's. Splitting those rows back apart necessarily produces several rows
-- sharing one ISBN (same publication, different catalog item), which the old
-- UNIQUE constraint forbade.
--
-- Catalog identity is rawData->>'biblioId'. A partial unique index on it is
-- added separately, after the existing duplicate-biblio rows are merged — it
-- cannot be created while 135 biblio ids still have two rows each.

DROP INDEX IF EXISTS "book_isbn13_key";

CREATE INDEX IF NOT EXISTS "book_isbn13_idx" ON "book" ("isbn13");
