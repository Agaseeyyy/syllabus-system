const { prisma } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/src/shared/lib/db");
const { parseHtmlToParagraphs } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/src/modules/templates/builder/html-parse");

(async () => {
  for (const id of ["cmweqphg30001u9seyysrzc3i", "cmwh9364l0000emsevbuas6vs"]) {
    const d = await prisma.syllabus.findUnique({ where: { id }, select: { contents: true } });
    const html = d.contents.course_assessment_measures;
    const blocks = parseHtmlToParagraphs(html);
    const tables = blocks.filter(b => b.type === "table");
    const paragraphs = blocks.filter(b => b.type !== "table");
    const textOf = (b) => (b.runs || []).map(r => r.text || "").join("");
    console.log("\n=== EXPORT-PARSE", id, "===");
    console.log("INPUT  <table>:", (html.match(/<table\b/gi) || []).length, "<thead>:", (html.match(/<thead\b/gi) || []).length,
      "<tbody>:", (html.match(/<tbody\b/gi) || []).length, "<th>:", (html.match(/<th\b/gi) || []).length, "<td>:", (html.match(/<td\b/gi) || []).length,
      "center:", (html.match(/text-align:\s*center/gi) || []).length);
    console.log("OUTPUT total blocks:", blocks.length, "| table blocks:", tables.length, "| paragraph blocks:", paragraphs.length);
    console.log("table block rows/cells:", tables.map(t => `${(t.rows||[]).length}r/${(t.rows||[]).reduce((n,r)=>n+(r.cells||[]).length,0)}c`).join(" "));
    console.log("paragraph[1] text:", JSON.stringify(textOf(paragraphs[1]).slice(0, 360)));
  }
  await prisma.$disconnect();
})().catch(e => { console.error("ERR", e.message); process.exit(1); });
