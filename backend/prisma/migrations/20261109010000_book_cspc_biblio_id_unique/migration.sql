-- Catalog identity for CSPC library rows is the Koha biblio id, not the ISBN.
--
-- Every bug fixed in this round traces back to the same root: nothing in the
-- schema stopped two rows from claiming the same biblio. Ingestion then merged
-- the second book's title/authors/description into the first row's, and once
-- merged the damage was invisible — the row still looked like a single record.
--
-- This index makes the invariant explicit, so a future ingestion run fails
-- loudly instead of silently fusing two holdings.
--
-- Partial, for two reasons:
--   * only CSPC rows hold a biblioId; OpenAlex/OpenLibrary rows have rawData of
--     their own shape and must not be constrained by it
--   * biblioId is a JSON field, so the expression index cannot be UNIQUE over
--     rows where the key is absent — NULLs are excluded explicitly
--
-- Preconditions verified on the clone before writing this file:
--   duplicate biblio groups ........ 0   (135 collapsed, then 296 rows split)
--   CSPC rows with biblioId IS NULL . 0   (8 OpenAlex fusions split out)
--   CSPC rows total ................. 7,245, all with a biblioId

CREATE UNIQUE INDEX IF NOT EXISTS "book_cspc_biblio_id_key"
  ON "book" (("rawData"->>'biblioId'))
  WHERE "sourceTags" @> '["CSPC_LIBRARY"]'::jsonb
    AND ("rawData"->>'biblioId') IS NOT NULL;
