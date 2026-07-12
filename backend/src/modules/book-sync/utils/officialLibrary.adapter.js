const { createOfficialLibrarySource } = require("./officialLibrary.client");

function resolveOfficialLibrarySource() {
  const url = process.env.OFFICIAL_LIBRARY_URL;

  if (!url || url.trim() === "") {
    console.warn(
      "[book-sync] OFFICIAL_LIBRARY_URL is not set — skipping official library source",
    );
    return null;
  }

  let selectors = {};
  const selectorsJson = process.env.OFFICIAL_LIBRARY_SELECTORS_JSON;

  if (selectorsJson) {
    try {
      selectors = JSON.parse(selectorsJson);
    } catch (err) {
      console.warn(
        "[book-sync] OFFICIAL_LIBRARY_SELECTORS_JSON is not valid JSON — falling back to empty selectors",
        err.message,
      );
    }
  }

  return createOfficialLibrarySource({
    baseUrl: url,
    userAgent: process.env.OPEN_LIBRARY_USER_AGENT || undefined,
    selectors,
  });
}

module.exports = { resolveOfficialLibrarySource };
