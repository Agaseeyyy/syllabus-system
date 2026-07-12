const {
  LOOKUP_BOOK_TOOL_NAME,
  DEFAULT_MAX_RESULTS,
  MAX_MAX_RESULTS,
} = require("../utils/constants");


function toGeminiSchema(shape) {
  return JSON.parse(JSON.stringify(shape));
}

const parameters = toGeminiSchema({
  type: "OBJECT",
  properties: {
    query: {
      type: "STRING",
      description:
        "Natural-language search query, e.g. 'operating systems textbook' or 'linear algebra references'.",
    },
    maxResults: {
      type: "INTEGER",
      description: `How many books to return (1-${MAX_MAX_RESULTS}). Default ${DEFAULT_MAX_RESULTS}.`,
      minimum: 1,
      maximum: MAX_MAX_RESULTS,
    },
  },
  required: ["query"],
});


const lookupBookFunctionDeclaration = {
  name: LOOKUP_BOOK_TOOL_NAME,
  description:
    "Search the local school library catalog for textbooks or references matching the user's course topic. Use this when the syllabus needs a primary textbook, supplementary reading, or reference material. Returns a list of books with title, authors, year, publisher, and ISBN-13.",
  parameters,
};

module.exports = {
  lookupBookFunctionDeclaration,
  toGeminiSchema,
};
