"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

test("bibliography coverage searches each academic subtopic and passes missing topics to repair", async () => {
  const path = require.resolve("../src/modules/ai/references/reference-verification");
  const originalLoad = Module._load;
  const queries = [];
  Module._load = function(request, parent, ...args) {
    if (parent?.filename === path && request === "../../book-lookup") return { searchChunks: async (topic, options) => {
      queries.push(topic);
      if (topic === "Search failure") throw new Error("catalog unavailable");
      if (topic === "Partial failure") { options.onStatus({ vectorFailed: true, keywordFailed: false }); return []; }
      if (topic === "CPU architecture") return [{ bookTitle: "Computer Architecture And Organization", bookSourceUrls: ["https://library.test/?biblionumber=26334"] }];
      return topic === "Network topologies" ? [{ bookTitle: "Computer Network Foundations" }] : [{ bookTitle: "Other Book" }];
    } };
    return originalLoad.call(this, request, parent, ...args);
  };
  let verify;
  try { delete require.cache[path]; ({ verifyReferencesCoverage: verify } = require(path)); }
  finally { Module._load = originalLoad; }
  try {
    let missing;
    await verify({ keys: ["refs"] }, { refs: "Author. 2024. Computer Network Foundations. Academic Press." }, {
      seedTopics: [{ text: "<p>Networks</p><ul><li>Network topologies</li><li>TCP/IP protocols</li></ul>" }, { text: "<ul><li>TCP/IP protocols</li></ul>" }, { text: "CARE Week", rowType: "care_week" }],
      toolTexts: ["catalog output"], final: true, onUncoveredTopics: topics => { missing = topics; },
    });
    assert.deepEqual(missing, ["TCP/IP protocols"]);
    assert.deepEqual(queries, ["Network topologies", "TCP/IP protocols", "TCP/IP protocols"]);
    missing = undefined;
    const feedback = await verify({ keys: ["refs"] }, { refs: "Author. 2024. Computer Network Foundations. Academic Press." }, {
      seedTopics: ["Search failure"], toolTexts: ["catalog output"], final: true, onUncoveredTopics: topics => { missing = topics; },
    });
    assert.match(feedback, /coverage search unavailable; coverage not determined: Search failure/);
    assert.equal(missing, undefined, "a failed search is not an uncovered verdict");
    const partial = await verify({ keys: ["refs"] }, { refs: "Author. 2024. Computer Network Foundations. Academic Press." }, {
      seedTopics: ["Partial failure"], toolTexts: ["catalog output"], final: true, onUncoveredTopics: topics => { missing = topics; },
    });
    assert.match(partial, /coverage search unavailable; coverage not determined: Partial failure/);
    assert.equal(missing, undefined, "a partial search failure is not an uncovered verdict");
    await verify({ keys: ["refs"] }, { refs: "Author. 2024. Computer Architecture And Organization. https://doi.org/10.59646/cloudsecu/029" }, {
      seedTopics: ["CPU architecture"], toolTexts: ["catalog output"], final: true, onUncoveredTopics: topics => { missing = topics; },
    });
    assert.deepEqual(missing, ["CPU architecture"], "a different explicit identifier cannot match by title");
  } finally { delete require.cache[path]; }
});
