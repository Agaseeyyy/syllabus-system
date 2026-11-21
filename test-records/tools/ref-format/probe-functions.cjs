// READ-ONLY offline probes against the repo's real parser functions.
const ROOT = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection";
const { citationLinesFromReferenceText } = require(ROOT + "/backend/src/modules/ai/references/citation-matching.js");
const { parseHtmlToParagraphs } = require(ROOT + "/backend/src/modules/templates/builder/html-parse.js");

const LONG_A = "Benitez, Ian P. (unknown year). Workbook in network core competencies for computer system servicing. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=28851.";
const LONG_B = "Noor Suhana Sulaiman et al. 2024. FUNDAMENTAL OF NETWORKING. http://dx.doi.org/10.58915/bk2023.018.";

const cases = [
  ["literal A.\\nB.", "A.\nB."],
  ["literal A.\\n\\nB.", "A.\n\nB."],
  ["literal <p>A</p><p>B</p>", "<p>A</p><p>B</p>"],
  ["realistic A\\nB", LONG_A + "\n" + LONG_B],
  ["realistic A\\n\\nB", LONG_A + "\n\n" + LONG_B],
  ["realistic <p>A</p><p>B</p>", "<p>" + LONG_A + "</p><p>" + LONG_B + "</p>"],
  ["realistic <p>A</p><p></p><p>B</p>", "<p>" + LONG_A + "</p><p></p><p>" + LONG_B + "</p>"],
  ["realistic A<br><br>B", LONG_A + "<br><br>" + LONG_B],
];

console.log("===== citationLinesFromReferenceText =====\n");
for (const [label, input] of cases) {
  const lines = citationLinesFromReferenceText(input);
  console.log(label, "-> count:", lines.length);
  lines.forEach((l, i) => console.log("   [" + i + "]", JSON.stringify(l.slice(0, 90) + (l.length > 90 ? "..." : ""))));
}

console.log("\n===== parseHtmlToParagraphs =====\n");
for (const [label, input] of cases) {
  let blocks;
  try { blocks = parseHtmlToParagraphs(input); } catch (e) { console.log(label, "-> THREW", e.message); continue; }
  console.log(label, "-> paragraph count:", blocks.length);
  blocks.forEach((b, i) => {
    const text = (b.runs || []).map(r => r.text || "").join("");
    console.log("   [" + i + "]", "jc=" + JSON.stringify(b.jc), "indentLeft=" + b.indentLeft, "text=" + JSON.stringify(text.slice(0, 110) + (text.length > 110 ? "..." : "")));
  });
}
