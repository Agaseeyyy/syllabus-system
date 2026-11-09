const {
  deduplicateBooks,
  mergeAuthors,
  mergeRawData,
  cleanTitlePart,
  isBlankText,
  normalizeDescription,
} = require("./book-sync.utils");

// A batch/mapper description at or below this length is treated as a stub: a
// real MARC summary replaces it, but a longer stored description is kept.
const STUB_DESCRIPTION_MAX_CHARS = 50;

// Prefer MARC publication/copyright dates over the item-callnumber year fallback.
function mergeMarcDetail(raw, detail) {
  if (!detail) return;

  const currentDescription = normalizeDescription(raw.description);
  const detailDescription = normalizeDescription(detail.description);
  if (
    detailDescription &&
    (!currentDescription ||
      (currentDescription.length <= STUB_DESCRIPTION_MAX_CHARS &&
        detailDescription.length > currentDescription.length))
  ) {
    raw.description = detailDescription;
  }

  // Only repair titles that are blank or still carry raw ISBD punctuation;
  // a curated title is never overwritten by the catalog copy.
  if (detail.title && (isBlankText(raw.title) || cleanTitlePart(raw.title) !== raw.title.trim())) {
    raw.title = detail.title;
  }
  if (detail.subtitle) {
    if (isBlankText(raw.subtitle) || cleanTitlePart(raw.subtitle) !== raw.subtitle.trim()) {
      raw.subtitle = detail.subtitle;
    }
  } else if (isBlankText(raw.subtitle)) {
    raw.subtitle = null;
  }

  if (detail.isbn13 && !raw.isbn13) raw.isbn13 = detail.isbn13;
  if (detail.isbn10 && !raw.isbn10) raw.isbn10 = detail.isbn10;
  const currentYearPriority = raw.publishYearSource === "publication" ? 2 : raw.publishYearSource === "copyright" ? 1 : 0;
  const detailYearPriority = detail.publishYearSource === "publication" ? 2 : detail.publishYearSource === "copyright" ? 1 : 0;
  if (detail.publishYear && detailYearPriority >= currentYearPriority) {
    raw.publishYear = detail.publishYear;
    raw.publishYearSource = detail.publishYearSource;
  }
  if (detail.publisher && !raw.publisher) raw.publisher = detail.publisher;
  raw.authors = mergeAuthors(raw.authors, detail.authors);
  if (detail.rawData) raw.rawData = mergeRawData(raw.rawData, detail.rawData);
  if (raw.publishYearSource && raw.rawData) {
    raw.rawData.kohaPublishYearSource = raw.publishYearSource;
  }
}

// A stored row is "thin" when its description never got past stub scale, never
// produced chunks, or carries no TOC key at all. An empty TOC array is not
// thin: mergeMarcDetail always writes the field, so [] means the MARC 505 was
// read and is empty. Only an absent key means no MARC read has landed yet.
function needsMarcReenrichment(book) {
  const description = normalizeDescription(book.description);
  if (!description || description.length <= STUB_DESCRIPTION_MAX_CHARS) return true;
  const raw = book.rawData && typeof book.rawData === "object" ? book.rawData : {};
  // The TOC key being absent means no MARC read ever stored one for this row,
  // so it is worth a fresh MARC read whatever the description length. An
  // empty array is different: mergeMarcDetail always writes the field, so []
  // records that the MARC 505 was read and is empty. Re-fetching those would
  // cost a request per row per sweep and never change anything.
  if (!Object.hasOwn(raw, "tableOfContents")) return true;
  return (book._count?.chunks ?? 0) === 0;
}

module.exports = {
  deduplicateBooks,
  mergeMarcDetail,
  needsMarcReenrichment,
  STUB_DESCRIPTION_MAX_CHARS,
};
