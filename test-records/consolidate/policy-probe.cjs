"use strict";
// Offline reproduction of the EXACT V1 apply-time 409 scenario.
require("dotenv/config");
const fs = require("fs");
const R = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection";
const B = `${R}/backend`;
const { prisma } = require(`${B}/src/shared/lib/db`);
const { normalizeOperationGroupsFormatting } = require(`${B}/src/modules/ai/generation/reference-postprocess`);
const { applyOperationGroup } = require(`${B}/src/modules/ai/generation/operation-executor`);
const { validateBibliographyPolicy } = require(`${B}/src/modules/ai/references/citation-policy`);
const { citationLinesFromReferenceText } = require(`${B}/src/modules/ai/references/citation-matching`);

(async () => {
  const prop = JSON.parse(fs.readFileSync(`${R}/test-records/sweep-fix/V1-pending.json`, "utf8")).proposals[0];
  const draft = JSON.parse(fs.readFileSync(`${R}/test-records/sweep-fix/draft-api.json`, "utf8"));
  const baseline = draft.contents;
  const key = prop.groups[0].targetSection;
  const structure = { variables: [prop.groups[0].authorization.definition], loops: [] };

  // SCENARIO A: legacy plain proposal value (original R6b plain text) — must PASS.
  const legacyGroup = structuredClone(prop.groups[0]);
  legacyGroup.changes.values[0].value = "Sharma, Sanjay. 2020. A text book of computer networks. S.K. Kataria & Sons. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=11275.\n\nRangisetti, Anil Kumar. 2023. Advanced network simulations simplified. Packt Publishing. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=30246.\n\nShin, Bongsik. 2022. A practical introduction to enterprise network and security management. CRC Press. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=28535.";
  const legacyCell = applyOperationGroup(baseline[key], legacyGroup.authorization, legacyGroup.changes, structure);
  const legacyContents = { ...baseline, [key]: legacyCell };
  const legacyAdds = citationLinesFromReferenceText(legacyCell).filter(l => !new Set(citationLinesFromReferenceText(baseline[key])).has(l));
  console.log("LEGACY plain: cell len", legacyCell.length, "additions", legacyAdds.length);
  await validateBibliographyPolicy(legacyContents, [legacyGroup], structure, baseline, prisma);
  console.log("LEGACY plain policy: PASS");

  // SCENARIO B: V1 canonical whole-cell proposal (after §60 adapter) — must PASS.
  const newGroup = structuredClone(prop.groups[0]);
  normalizeOperationGroupsFormatting([newGroup], baseline, structure);
  const newCell = applyOperationGroup(baseline[key], newGroup.authorization, newGroup.changes, structure);
  const newContents = { ...baseline, [key]: newCell };
  const newAdds = citationLinesFromReferenceText(newCell).filter(l => !new Set(citationLinesFromReferenceText(baseline[key])).has(l));
  console.log("V1 canonical: cell len", newCell.length, "li", (newCell.match(/<li>/g) || []).length, "additions", newAdds.length);
  newAdds.forEach((line, i) => console.log("  addition", i, JSON.stringify(line.slice(0, 100))));
  await validateBibliographyPolicy(newContents, [newGroup], structure, baseline, prisma);
  console.log("V1 canonical policy: PASS");

  // SCENARIO C: R1 control — canonical cell replacing an EMPTY baseline — must PASS.
  const emptyBaseline = { ...baseline, [key]: "" };
  const r1Group = structuredClone(prop.groups[0]);
  normalizeOperationGroupsFormatting([r1Group], emptyBaseline, structure);
  const r1Cell = applyOperationGroup("", r1Group.authorization, r1Group.changes, structure);
  await validateBibliographyPolicy({ ...emptyBaseline, [key]: r1Cell }, [r1Group], structure, emptyBaseline, prisma);
  console.log("R1 control canonical policy: PASS");

  await prisma.$disconnect();
})().catch(e => { console.error("FAIL:", e.message); process.exit(1); });
