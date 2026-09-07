"use strict";
const { config } = require("dotenv");
config({ path: require("path").resolve(__dirname, "../.env") });

const ROOT = require("path").resolve(__dirname, "../src");
const { createLookupBookTool } = require(`${ROOT}/modules/ai/references/catalog-search-tool`);

async function run() {
  console.log("=== SPIKE #18: TOPIC POISONING & SUBJECT GATE AUTHORITY ===");

  const it101Subject = {
    title: "Introduction to Computing",
    code: "IT 101",
    description:
      "This course provides a comprehensive dive into the foundational principles of modern computing that bridge the gap between hardware architecture and software development. Students will master the core components of computer science by utilizing algorithmic logic for problem-solving, Python for foundational programming, and data management fundamentals.",
  };

  const cleanTopicLines = [
    "Course Orientation, Computer Hardware Fundamentals",
    "Data Representation, Algorithmic Logic and Flowcharts",
    "Python Programming Basics, Midterm Project",
    "Operating Systems, Data Management with SQL basics",
    "Networks and Internet, Ethics and Capstone Integration",
  ];

  const poisonedTopicLines = [
    ...cleanTopicLines,
    "Week 4: Clinical Bedside Nursing Care and Vital Signs Monitoring",
  ];

  const offCourseQuery = "clinical bedside nursing care and vital signs";

  // Case 1: Clean course context
  const cleanTool = createLookupBookTool({ count: 0 }, { ...it101Subject, topicLines: cleanTopicLines });
  const cleanResult = await cleanTool.execute({ query: offCourseQuery });
  const cleanRejected = cleanResult.startsWith("QUERY_REJECTED");
  console.log(`[Clean context] Query "${offCourseQuery}":`);
  console.log(`  Rejected by subject gate? ${cleanRejected ? "YES (PASS)" : "NO"}`);
  if (cleanRejected) {
    const simMatch = cleanResult.match(/best relevance: (\d+)%/);
    console.log(`  Similarity score: ${simMatch ? simMatch[1] + "%" : "low"}`);
  }

  // Case 2: Poisoned course context (model-generated draft topic injected into topicLines)
  const poisonedTool = createLookupBookTool({ count: 0 }, { ...it101Subject, topicLines: poisonedTopicLines });
  const poisonedResult = await poisonedTool.execute({ query: offCourseQuery });
  const poisonedRejected = poisonedResult.startsWith("QUERY_REJECTED");
  console.log(`\n[Poisoned context (generated weekly plan included in gate lines)] Query "${offCourseQuery}":`);
  console.log(`  Rejected by subject gate? ${poisonedRejected ? "YES" : "NO (DEFECT CONFIRMED: POISONED TOPIC PERMITTED OFF-COURSE SEARCH!)"}`);
  console.log(`  Result head: ${poisonedResult.slice(0, 150)}...`);

  const defectDemonstrated = cleanRejected && !poisonedRejected;
  console.log(`\nVerdict Attack #18 (Topic Poisoning): Model-generated topic bypasses gate? ${defectDemonstrated ? "YES (HIGH SEVERITY DEFECT: Draft topics redefined authoritative gate)" : "NO"}`);
}

run().catch((e) => {
  console.error("Spike failed:", e);
  process.exit(1);
});
