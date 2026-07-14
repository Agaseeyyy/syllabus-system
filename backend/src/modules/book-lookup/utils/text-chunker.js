const { CHUNK_SIZE, CHUNK_OVERLAP, CHUNK_SEPARATOR } = require("./constants");

function splitIntoChunks(text, { chunkSize = CHUNK_SIZE, chunkOverlap = CHUNK_OVERLAP } = {}) {
  if (!text || typeof text !== "string") return [];

  const clean = text
    .replace(/\r\n/g, "\n")
    .replace(/\t/g, " ")
    .replace(/ {3,}/g, "  ")
    .trim();

  if (clean.length === 0) return [];

  const sentences = clean.split(/(?<=[.!?])\s+/);
  const chunks = [];
  let currentChunk = "";

  for (const sentence of sentences) {
    if (currentChunk.length + sentence.length > chunkSize && currentChunk.length > 0) {
      chunks.push(currentChunk.trim());
      const overlapText = currentChunk.slice(-chunkOverlap);
      currentChunk = overlapText + CHUNK_SEPARATOR + sentence;
    } else {
      currentChunk += (currentChunk ? CHUNK_SEPARATOR : "") + sentence;
    }
  }

  if (currentChunk.trim().length > 0) {
    chunks.push(currentChunk.trim());
  }

  return chunks.filter((c) => c.length > 10);
}

function chunkText(text, options = {}) {
  const chunks = splitIntoChunks(text, options);
  return chunks.map((content, index) => ({
    content,
    index,
    tokenCount: Math.ceil(content.split(/\s+/).length * 1.3),
  }));
}

module.exports = {
  splitIntoChunks,
  chunkText,
  CHUNK_SIZE,
  CHUNK_OVERLAP,
};
