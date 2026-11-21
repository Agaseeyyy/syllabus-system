// READ-ONLY: inspect export alignment output (no PDF/DOCX generation).
const ROOT = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection";
const { buildFillArgument } = require(ROOT + "/backend/src/modules/templates/builder/docbuilder.js");

const URL = "https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=28851";
const cellPlain = "Benitez, Ian P. (unknown year). Workbook in network core competencies. " + URL + ".";
const cellHtmlLeft = '<p style="text-align: left;">Benitez, Ian P. (unknown year). Workbook in network core competencies. ' + URL + '.</p>';
const cellHtmlJustify = '<p style="text-align: justify;">Benitez, Ian P. (unknown year). Workbook in network core competencies. ' + URL + '.</p>';

const slots = { scalars: [], loops: [{ name: "learning_plan", tag: "s__loop_learning_plan", fields: [{ name: "references", binding: "references", cellIndex: 1 }] }] };
const structureLoops = [{ name: "learning_plan", fields: [{ name: "references", defaultAlignment: undefined }] }];

function probe(label, cell, configured) {
  const arg = buildFillArgument("/tmp/no-template.docx", "/tmp/out.docx", {
    slots,
    data: { learning_plan: [{ references: cell }] },
    structureLoops: [{ name: "learning_plan", fields: [{ name: "references", defaultAlignment: configured }] }],
  });
  const paras = arg.loops[0].rows[0].cells[0].paragraphs;
  console.log("\n### " + label + " (configured defaultAlignment=" + configured + ")");
  paras.forEach((p, i) => console.log("  [" + i + "] jc=" + JSON.stringify(p.jc) +
    " text=" + JSON.stringify((p.runs || []).map(r => r.text || "").join("").slice(0, 80))));
}

probe("plain text, NO configured default", cellPlain, undefined);
probe("plain text, configured 'justify'", cellPlain, "justify");
probe("plain text, configured 'left'", cellPlain, "left");
probe("HTML explicit text-align:left, NO configured default", cellHtmlLeft, undefined);
probe("HTML explicit text-align:justify, NO configured default", cellHtmlJustify, undefined);
probe("DOUBLE NEWLINE plain text, NO configured default", cellPlain + "\n\n" + cellPlain, undefined);

// scalar (non-loop) path for comparison
const scalarSlots = { scalars: [{ name: "suggested_additional_references", tag: "s__suggested_additional_references", richText: false, binding: "suggested_additional_references" }], loops: [] };
for (const [label, val] of [["scalar plain URL", cellPlain], ["scalar HTML justify URL", cellHtmlJustify]]) {
  const arg = buildFillArgument("/tmp/no-template.docx", "/tmp/out.docx", { slots: scalarSlots, data: { suggested_additional_references: val } });
  const s = arg.scalars[0];
  console.log("\n### " + label + " -> align=" + JSON.stringify(s.align) + " downgradeInheritedJustification=" + s.downgradeInheritedJustification);
}
