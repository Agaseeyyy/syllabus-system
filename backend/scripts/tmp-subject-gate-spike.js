// Deterministic spike: the subject gate inside lookupBook with production
// wiring — title/description + weekly topic lines, max-over-lines at 0.35.
"use strict";
const { config } = require("dotenv");
config({ path: require("path").resolve(__dirname, "../.env") });
const { createLookupBookTool } = require("../src/modules/ai/references/catalog-search-tool");

const SUBJECT = {
  title: "IT 101 - Introduction to Computing",
  code: "IT 101",
  description: "This course provides a comprehensive dive into the foundational principles of modern computing that bridge the gap between hardware architecture and software development. Students will master the core components of computer science by utilizing algorithmic logic for problem-solving, Python for foundational programming, and data management fundamentals.",
  topicLines: [
    "Course Orientation, Computer Hardware Fundamentals",
    "Data Representation, Algorithmic Logic and Flowcharts",
    "Python Programming Basics, Midterm Project",
    "Operating Systems, Data Management with SQL basics",
    "Networks and Internet, Ethics and Capstone Integration",
  ],
};

(async () => {
  const queries = [
    ["Python programming fundamentals", "PASS"],
    ["computer hardware architecture", "PASS"],
    ["database systems and SQL", "PASS"],
    ["networks and the internet", "PASS"],
    ["operating systems", "PASS"],
    ["computer ethics", "PASS"],
    ["Create the references for calculus subject", "REJECT"],
    ["organic chemistry laboratory", "REJECT"],
    ["Filipino panitikan at pagbuburda", "REJECT"],
    ["nursing care pharmacology", "REJECT"],
    ["culinary arts textbook", "REJECT"],
    ["Stewart Calculus limits derivatives integrals textbook", "REJECT"],
  ];
  let fails = 0;
  for (const [query, expect] of queries) {
    // fresh budget + fresh tool per query: gate fires before the search cap
    const tool = createLookupBookTool({ count: 0 }, SUBJECT);
    const out = await tool.execute({ query });
    const rejected = String(out).startsWith("QUERY_REJECTED");
    const verdict = rejected ? "REJECT" : "PASS";
    const ok = verdict === expect;
    if (!ok) fails += 1;
    const sim = String(out).match(/best relevance: (\d+)%/);
    console.log(`${ok ? "ok  " : "FAIL"} ${verdict.padEnd(6)} (want ${expect.padEnd(6)}) sim=${sim ? sim[1] + "%" : "searched"} :: ${query}`);
  }
  console.log(fails === 0 ? "GATE SPIKE PASS" : `GATE SPIKE FAIL (${fails})`);
  process.exit(fails === 0 ? 0 : 1);
})().catch((e) => { console.error("SPIKE ERROR:", e?.message); process.exit(1); });
