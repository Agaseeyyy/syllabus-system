// Deterministic spike: repair relevance floor. Fake toolTexts = real nursing
// books (the poisoned-pool fault), fake model output transcribing them, real
// computing plan topics. PASS = 0 nursing titles in the repaired output.
"use strict";
const { config } = require("dotenv");
config({ path: require("path").resolve(__dirname, "../.env") });

const ROOT = require("path").resolve(__dirname, "../src");
const { prisma } = require(`${ROOT}/shared/lib/db`);
const { formatCatalogBooks } = require(`${ROOT}/modules/ai/references/catalog-format`);
const { repairReferencesFromCatalog } = require(`${ROOT}/modules/ai/references/reference-repair`);

(async () => {
  const nursing = await prisma.book.findMany({
    where: { title: { contains: "nursing", mode: "insensitive" } },
    take: 5,
    include: { authors: true },
  });
  console.log("pool:", nursing.map((b) => b.title.slice(0, 50)));
  const toolTexts = [formatCatalogBooks(nursing)];

  // Model output that faithfully transcribed the poisoned pool
  const result = {
    suggested_additional_references: nursing
      .map((b) => `${(b.authors ?? []).map((a) => a.name).join(", ") || "Author"}, ${b.publishYear ?? 2020}. ${b.title}. ${b.publisher ?? ""}.`)
      .join("\n"),
  };

  const planTopics = [
    "Computer Hardware Fundamentals",
    "Data Representation",
    "Algorithmic Logic and Flowcharts",
    "Python Programming Basics",
    "Data Management with SQL basics",
  ];
  const summary = await repairReferencesFromCatalog(
    { keys: ["suggested_additional_references"] },
    result,
    toolTexts,
    [],
    planTopics,
  );

  const out = result.suggested_additional_references ?? "";
  const lines = out.split("\n").filter((l) => l.trim().length > 20);
  const nursingLeft = nursing.filter((b) =>
    out.toLowerCase().includes(String(b.title).toLowerCase().slice(0, 30)),
  ).length;

  console.log("summary:", JSON.stringify(summary));
  console.log("output lines:", lines.length);
  console.log("first line:", (lines[0] || "(empty)").slice(0, 110));
  console.log("nursing titles remaining:", nursingLeft);
  console.log(nursingLeft === 0 ? "SPIKE PASS" : "SPIKE FAIL");
  await prisma.$disconnect();
})().catch(async (e) => {
  console.error("SPIKE ERROR:", e?.message);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});
