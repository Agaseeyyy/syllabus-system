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

  function overlapOf(text) {
    // Word-boundary overlap: never cut mid-word when possible.
    const raw = text.slice(-chunkOverlap);
    const cut = raw.indexOf(" ");
    return cut > 0 ? raw.slice(cut + 1) : raw;
  }

  function pushWithHardSplit(text) {
    // Sentences longer than chunkSize (e.g. no punctuation) are split on
    // word boundaries so no emitted chunk exceeds chunkSize.
    const words = text.split(/\s+/).filter(Boolean);
    let piece = "";
    for (const word of words) {
      const next = piece ? `${piece} ${word}` : word;
      if (next.length > chunkSize && piece) {
        chunks.push(piece);
        const overlap = overlapOf(piece);
        piece = overlap ? `${overlap} ${word}` : word;
        while (piece.length > chunkSize) {
          // Single pathological token: hard cut with overlap.
          chunks.push(piece.slice(0, chunkSize));
          piece = piece.slice(chunkSize - Math.min(chunkOverlap, chunkSize - 1));
        }
      } else {
        piece = next;
      }
    }
    return piece;
  }

  function flushOversized() {
    if (currentChunk.length > chunkSize * 2) {
      currentChunk = pushWithHardSplit(currentChunk);
    }
  }

  for (const sentence of sentences) {
    if (currentChunk.length + sentence.length > chunkSize && currentChunk.length > 0) {
      chunks.push(currentChunk.trim());
      const overlapText = overlapOf(currentChunk);
      currentChunk = overlapText + CHUNK_SEPARATOR + sentence;
    } else {
      currentChunk += (currentChunk ? CHUNK_SEPARATOR : "") + sentence;
    }
    flushOversized();
  }

  if (currentChunk.trim().length > 0) {
    currentChunk = pushWithHardSplit(currentChunk.trim());
    if (currentChunk.length > 0) chunks.push(currentChunk.trim());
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
