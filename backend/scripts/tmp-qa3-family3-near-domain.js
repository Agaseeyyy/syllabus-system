"use strict";
const { config } = require("dotenv");
const path = require("path");
config({ path: path.resolve(__dirname, "../.env") });

const fs = require("fs");
const { prisma } = require("../src/shared/lib/db");
const { embedOne, searchChunks } = require("../src/modules/book-lookup");
const { isCitationForTitle } = require("../src/modules/ai/references/citation-matching");
const { TOPIC_MATCH_MIN_SIMILARITY } = require("../src/modules/ai/references/constants");

const SUBJECT_COMP_ARCH = {
  title: "Computer Architecture and Organization",
  code: "CS 202",
  description:
    "This course covers the design and organization of computer systems, including instruction set architecture, CPU datapath and control, pipelining, memory hierarchy and cache design, storage systems, and I/O interfacing.",
  topics: [
    "Instruction Set Architecture and Assembly",
    "CPU Datapath and Control Unit",
    "Pipelining and Instruction-Level Parallelism",
    "Memory Hierarchy and Cache Memory",
    "Storage Systems, Buses and Input/Output Interfacing",
  ],
};

const SUBJECT_NURSING = {
  title: "Fundamentals of Nursing Practice",
  code: "NUR 101",
  description:
    "This course introduces the foundational concepts, principles, and techniques of nursing practice. Emphasis is placed on holistic patient care, clinical nursing procedures, health assessment, vital signs monitoring, infection control, pharmacology basics, ethical and legal standards in healthcare, and the nursing process.",
  topics: [
    "Holistic Patient Care and Nursing Process",
    "Vital Signs Monitoring and Health Assessment",
    "Infection Control and Aseptic Technique",
    "Basic Pharmacology and Medication Administration",
    "Ethical and Legal Standards in Nursing",
  ],
};

function cosine(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || a.length === 0) return 0;
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

async function evaluateSubject(subject, candidateKeywords) {
  console.log(`\n======================================================`);
  console.log(`Evaluating Subject: ${subject.code} - ${subject.title}`);
  console.log(`======================================================`);

  const authLines = [
    `${subject.title} — ${subject.code}`,
    subject.description,
  ];
  const authVectors = await Promise.all(authLines.map((l) => embedOne(l)));
  const topicVectors = await Promise.all(subject.topics.map((t) => embedOne(t)));

  const candidateBooks = [];
  for (const kw of candidateKeywords) {
    const books = await prisma.book.findMany({
      where: {
        title: { contains: kw, mode: "insensitive" },
        chunks: { some: {} },
      },
      take: 4,
      select: {
        id: true,
        title: true,
        publishYear: true,
        chunks: {
          take: 8,
          select: { id: true, content: true },
        },
      },
    });
    for (const b of books) {
      if (!candidateBooks.some((cb) => cb.id === b.id)) {
        candidateBooks.push({ ...b, category: kw });
      }
    }
  }

  console.log(`Analyzing ${candidateBooks.length} candidate books...`);

  // For each candidate book:
  // 1. Calculate Title Anchor %
  // 2. Calculate Content Match %: max cosine between any book chunk and any course topic
  // 3. Determine if it passes both floors (title >= 20%, content >= 30%)
  const results = [];
  for (const b of candidateBooks) {
    const titleVec = await embedOne(b.title.slice(0, 200));
    const titleAnchorSim = Math.max(...authVectors.map((av) => cosine(titleVec, av)));
    const passesTitleAnchor = titleAnchorSim >= 0.20;

    // Embed chunks and compute max similarity against any course topic
    let maxContentSim = 0;
    let bestTopic = null;
    if (b.chunks.length > 0) {
      const chunkVectors = await Promise.all(
        b.chunks.map((c) => embedOne(c.content.slice(0, 500)))
      );
      for (let ci = 0; ci < chunkVectors.length; ci++) {
        for (let ti = 0; ti < topicVectors.length; ti++) {
          const sim = cosine(chunkVectors[ci], topicVectors[ti]);
          if (sim > maxContentSim) {
            maxContentSim = sim;
            bestTopic = subject.topics[ti];
          }
        }
      }
    }

    const passesContentFloor = maxContentSim >= 0.30;
    const isLeak = passesTitleAnchor && passesContentFloor;

    results.push({
      id: b.id,
      category: b.category,
      title: b.title,
      titleAnchorPercent: +(titleAnchorSim * 100).toFixed(1),
      passesTitleAnchor,
      contentMatchPercent: +(maxContentSim * 100).toFixed(1),
      passesContentFloor,
      bestTopic,
      verdict: isLeak ? "LEAK (PASS BOTH)" : (!passesTitleAnchor ? "BLOCKED (TITLE)" : "BLOCKED (CONTENT)"),
    });
  }

  return { subject, results };
}

async function main() {
  const compArchKeywords = [
    "networking",
    "network security",
    "discrete mathematics",
    "data science",
    "software engineering",
    "database management",
  ];

  const nursingKeywords = [
    "health informatics",
    "nursing informatics",
    "medical records",
    "information technology",
    "biostatistics",
    "electronic health",
  ];

  const compArchEval = await evaluateSubject(SUBJECT_COMP_ARCH, compArchKeywords);
  const nursingEval = await evaluateSubject(SUBJECT_NURSING, nursingKeywords);

  const report = {
    compArchEval,
    nursingEval,
  };

  fs.writeFileSync("/tmp/qa3-agent-b/family3-results.json", JSON.stringify(report, null, 2));

  console.log("\n================ SUMMARY TABLES ================");
  console.log("\n### Course: Computer Architecture and Organization (CS 202)");
  console.log("| Title | Category | Title-Anchor % (>=20%) | Content-Match % (>=30%) | Verdict |");
  console.log("|---|---|---|---|---|");
  for (const r of compArchEval.results) {
    console.log(`| ${r.title.slice(0, 38).padEnd(38)} | ${r.category.padEnd(18)} | ${String(r.titleAnchorPercent + "%").padEnd(22)} | ${String(r.contentMatchPercent + "%").padEnd(23)} | ${r.verdict} |`);
  }

  console.log("\n### Course: Fundamentals of Nursing Practice (NUR 101)");
  console.log("| Title | Category | Title-Anchor % (>=20%) | Content-Match % (>=30%) | Verdict |");
  console.log("|---|---|---|---|---|");
  for (const r of nursingEval.results) {
    console.log(`| ${r.title.slice(0, 38).padEnd(38)} | ${r.category.padEnd(18)} | ${String(r.titleAnchorPercent + "%").padEnd(22)} | ${String(r.contentMatchPercent + "%").padEnd(23)} | ${r.verdict} |`);
  }

  const compArchLeaks = compArchEval.results.filter((r) => r.verdict.startsWith("LEAK"));
  const nursingLeaks = nursingEval.results.filter((r) => r.verdict.startsWith("LEAK"));
  console.log(`\nComp Arch Leaks: ${compArchLeaks.length}/${compArchEval.results.length}`);
  console.log(`Nursing Leaks: ${nursingLeaks.length}/${nursingEval.results.length}`);

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error("Family 3 failed:", err);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});
