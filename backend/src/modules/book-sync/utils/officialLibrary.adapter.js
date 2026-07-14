const { createKohaSource } = require("./koha.client");

function resolveOfficialLibrarySource() {
  const url = process.env.OFFICIAL_LIBRARY_URL;

  if (!url || url.trim() === "") {
    console.warn(
      "[book-sync] OFFICIAL_LIBRARY_URL is not set — skipping official library source",
    );
    return null;
  }

  return createKohaSource({
    baseUrl: url,
    userAgent: process.env.OPEN_LIBRARY_USER_AGENT || undefined,
  });
}

module.exports = { resolveOfficialLibrarySource };
