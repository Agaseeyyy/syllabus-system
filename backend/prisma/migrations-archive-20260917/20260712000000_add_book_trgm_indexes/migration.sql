-- Trigram-index migration for book-lookup search
-- Applied via: npx prisma db push (or) npx prisma migrate deploy
-- Requires pg_trgm extension

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Improve title-based fuzzy search
CREATE INDEX IF NOT EXISTS book_title_trgm_idx
  ON book
  USING gin (title gin_trgm_ops);

-- Improve author-name fuzzy search
CREATE INDEX IF NOT EXISTS author_name_trgm_idx
  ON author
  USING gin (name gin_trgm_ops);