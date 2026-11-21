"use strict";
const fs = require("fs");
const raw = fs.readFileSync("/tmp/opencode/weekgap-instr/fixture-contents.json", "utf8").trim();
const contents = JSON.parse(raw);
// Clear the applied references so every instructional week is an honest gap.
for (const [key, value] of Object.entries(contents)) {
  if (Array.isArray(value)) {
    contents[key] = value.map(row => {
      if (!row || typeof row !== "object") return row;
      const copy = { ...row };
      for (const field of Object.keys(copy)) {
        if (/ref/i.test(field) || field.startsWith("_reference")) delete copy[field];
      }
      return copy;
    });
  } else if (/ref|bibliograph/i.test(key) && typeof value === "string") {
    contents[key] = "";
  }
}
const literal = JSON.stringify(contents).replace(/'/g, "''");
const sql = `INSERT INTO syllabus (id, "academicYear", semester, "yearLevel", status, archived, contents, "selectedProgramOutcomes", "templateId", "courseId", "curriculumId", "creatorId", "isPublic", "publicShareToken", "editLockUserId", "editLockUserName", "editLockExpiresAt", "createdAt", "updatedAt", "choiceSelections", "standardsSnapshot")
SELECT 'weekgap_instr_it101_20261121', '2029-2030', semester, "yearLevel", 'DRAFT', false, '${literal}'::jsonb, "selectedProgramOutcomes", "templateId", "courseId", "curriculumId", "creatorId", false, NULL, NULL, NULL, NULL, NOW(), NOW(), "choiceSelections", "standardsSnapshot"
FROM syllabus WHERE id = 'weekgap_test_it101_20261121'
ON CONFLICT (id) DO NOTHING;`;
fs.writeFileSync("/tmp/opencode/weekgap-instr/make-fixture.sql", sql);
console.log("sql bytes:", sql.length, "learning_plan refs cleared:", contents.learning_plan.every(row => !Object.keys(row).some(k => /ref/i.test(k))));
