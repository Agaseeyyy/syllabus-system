-- Hybrid chunk retrieval: keyword path alongside the existing vector path.
-- BM25 over chunk text catches exact-term queries ("cwnd", "OSI model",
-- course codes) that 384-dim MiniLM embeddings blur; the app fuses both
-- rankings with RRF (see searchChunks). Generated column keeps the tsvector
-- in sync with content automatically — no application-side reindexing.
ALTER TABLE "book_chunk"
  ADD COLUMN "searchVector" tsvector GENERATED ALWAYS AS (
    to_tsvector('english', "content")
  ) STORED;

CREATE INDEX "book_chunk_searchVector_idx" ON "book_chunk" USING GIN ("searchVector");
