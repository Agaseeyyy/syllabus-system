CREATE EXTENSION IF NOT EXISTS vector;

ALTER TABLE book  ADD COLUMN IF NOT EXISTS embedding       vector(384);
ALTER TABLE book  ADD COLUMN IF NOT EXISTS embedding_model text;
ALTER TABLE book  ADD COLUMN IF NOT EXISTS embedded_at     timestamptz;

ALTER TABLE author ADD COLUMN IF NOT EXISTS embedding       vector(384);
ALTER TABLE author ADD COLUMN IF NOT EXISTS embedding_model text;
ALTER TABLE author ADD COLUMN IF NOT EXISTS embedded_at     timestamptz;

CREATE INDEX IF NOT EXISTS book_embedding_hnsw_idx
  ON book USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

CREATE INDEX IF NOT EXISTS author_embedding_hnsw_idx
  ON author USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);
