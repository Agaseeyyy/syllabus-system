"use strict";

/**
 * Book-lookup tool declaration for @google/genai function calling.
 *
 * The `lookup_book` tool lets the model search the local school library
 * catalog (the `Book` / `Author` tables) when generating a syllabus.
 *
 * The `parameters` field is a JSON Schema (OpenAPI 3.0) object. The
 * `@google/genai` SDK expects uppercase type discriminators:
 *   `OBJECT`, `STRING`, `INTEGER`, `NUMBER`, `BOOLEAN`, `ARRAY`.
 */

const {
  LOOKUP_BOOK_TOOL_NAME,
  DEFAULT_MAX_RESULTS,
  MAX_MAX_RESULTS,
} = require("./bookLookup.constants");

/**
 * Build a JSON Schema object suitable for `@google/genai` `Schema` /
 * `FunctionDeclaration.parameters`. Accepts a plain object describing
 * the schema (uppercase Gemini types).
 *
 * Kept intentionally tiny — the schemas we need are small and static.
 * If more dynamic Zod-to-schema mapping is required later, extend this
 * helper rather than duplicating shape literals.
 *
 * @param {Record<string, any>} shape
 * @returns {Record<string, any>}
 */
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

/**
 * The function declaration passed to the model in the first turn.
 * Matches the `@google/genai` `FunctionDeclaration` interface.
 *
 * @type {import("@google/genai").FunctionDeclaration}
 */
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
