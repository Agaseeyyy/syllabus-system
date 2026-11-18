// Consolidate canonical matrix + retries + §51 formatting + coherence excerpts.
import fs from "node:fs";
import path from "node:path";

const DIR = "/tmp/opencode/seqbuild";
const SECTIONS = ["learning_plan", "course_outcomes", "course_assessment_measures", "suggested_additional_references", "course_outline"];
const TRACKS = ["A", "B", "C", "D"];
const LABEL = {
  A: "IT101 near-empty - Learning Plan first",
  B: "BSCS - Course Outcomes first",
  C: "BLIS - references first (reverse)",
  D: "ITA315 - regenerate-back (LP -> CO -> LP)",
};
const DRAFT = {
  A: "cmweqphg30001u9seyysrzc3i",
  B: "cmwkp160n0008qwse55hqkmna",
  C: "cmwkp1n7r000aqwsex95gwfzr",
  D: "cmwh9364l0000emsevbuas6vs",
};
const FINAL_DRAFT_FILE = {
  A: "track-A/step4-suggested_additional_references-post-apply-draft.json",
  B: "retries/retry-B-step4-course_assessment_measures-post-draft.json",
  C: "retries/retry-C-step2-learning_plan-post-draft.json",
  D: "retries/retry-D-step3-learning_plan-post-draft.json",
};

const read = (p) => JSON.parse(fs.readFileSync(path.join(DIR, p)));
const strip = (s) => String(s ?? "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

const canon = {};
for (const t of TRACKS) canon[t] = read(`track-${t}/track-report.json`);

const retries = [];
for (const f of fs.readdirSync(path.join(DIR, "retries")).filter((x) => x.endsWith("-row.json"))) {
  retries.push(read("retries/" + f));
}
// preserve attempt1 (failed) C2 artifact separately
const c2attempt1 = (() => { try { return read("retries/attempt1/retry-C-step2-learning_plan-row.json"); } catch { return null; } })();
const c2attempt2 = (() => { try { return read("retries/attempt2/retry-C-step2-learning_plan-row.json"); } catch { return null; } })();

// --- §51 formatting checks on the actual applied drafts ---
function fmt(contents) {
  const refs = String(contents?.suggested_additional_references ?? "");
  const rub = String(contents?.course_assessment_measures ?? "");
  const strongBooks = (refs.match(/<strong>Books<\/strong>/g) || []).length;
  const ulCount = (refs.match(/<ul\b/g) || []).length;
  const liCount = (refs.match(/<li\b/g) || []).length;
  const canonicalList = /<ul[^>]*data-list-style="disc"[^>]*>/.test(refs);
  const naCells = (refs.match(/>N\/A</g) || []).length;
  const tables = (rub.match(/<table\b/g) || []).length;
  const centers = (rub.match(/text-align:center/g) || []).length;
  const orphanThead = /<thead\b/.test(rub) && tables === 0;
  // Cell-level centering: count complete <th>/<td>...</th> cells; centered if
  // text-align:center appears anywhere in the cell (tag attr OR inner <p>).
  const cells = rub.match(/<(?:th|td)\b[^>]*>[\s\S]*?<\/(?:th|td)>/g) || [];
  let headerCells = 0, headerCentered = 0, numericCells = 0, numericCentered = 0;
  for (const cell of cells) {
    const isTh = /^<th\b/.test(cell);
    const isHeader = isTh || /<strong>/.test(cell) && /(CRITERIA|RATING|Criteria|Rating)/.test(cell);
    if (isHeader) { headerCells++; if (/text-align:center/.test(cell)) headerCentered++; }
    const txt = strip(cell);
    if (/^\d+(?:\.\d+)?%?$/.test(txt)) { numericCells++; if (/text-align:center/.test(cell)) numericCentered++; }
  }
  return {
    refs: { strongBooks, ulCount, liCount, canonicalList, naCells, stripExcerpt: strip(refs).slice(0, 180) },
    rubric: { tables, centers, orphanThead, headerCells, headerCentered, numericCells, numericCentered, stripExcerpt: strip(rub).slice(0, 180) },
  };
}
const formatting = {};
for (const t of TRACKS) {
  const d = read(FINAL_DRAFT_FILE[t]);
  formatting[t] = fmt(d.contents);
}

// --- coherence excerpts (soft J5) ---
const coherence = {};
for (const t of TRACKS) {
  const c = read(FINAL_DRAFT_FILE[t]).contents;
  coherence[t] = Object.fromEntries(["learning_plan", "course_outcomes", "course_assessment_measures", "suggested_additional_references"].map((k) => [k, strip(JSON.stringify(c[k])).slice(0, 260)]));
}

const out = { generatedAt: new Date().toISOString(), db: "syllabus_catalog_prod_clone_20261103", head: "c648338174ec1082ae3fc6dbf0da4d582c693265 (worktree; main=0a11be42)", labels: LABEL, drafts: DRAFT, canon, retries, c2attempt1, c2attempt2, formatting, coherence, finalDraftFiles: FINAL_DRAFT_FILE };
fs.writeFileSync(path.join(DIR, "consolidated.json"), JSON.stringify(out, null, 2));

// markdown
let md = `# §53 — Sequential paisa-isa build: multiple orderings, applied between steps\n\n`;
md += `Run ${out.generatedAt} · DB \`syllabus_catalog_prod_clone_20261103\` (verified) · worktree HEAD \`c6483381\` (main \`0a11be42\`) · backend :5000 / frontend :3000.\n\n`;
md += `Four test drafts only. Applies authorized at the listed steps. Canonical matrix below; labeled rephrased retries are supplementary (separate section).\n\n`;
md += `## Canonical matrix (steps × sections)\n\n`;
md += `Legend: **CHG** = section hash changed on that step (only its own step may change); \`·\` = unchanged. column = section hash after step's apply.\n\n`;
for (const t of TRACKS) {
  const rows = canon[t].rows;
  md += `### Track ${t} — ${LABEL[t]} (\`${DRAFT[t]}\`) — ${canon[t].verdict}\n\n`;
  md += `| Step | Target / instruction | LP | CO | CAM | SAR | Outline | Terminal | Apply | UpdatedAt bump |\n`;
  md += `|---|---|---|---|---|---|---|---|---|---|\n`;
  for (const r of rows) {
    const cell = (k) => r.changes?.includes(k) ? "**CHG**" : "·";
    md += `| ${r.step} | \`${r.key}\` — ${r.instruction.replace(/\|/g, "\\|")} | ${cell("learning_plan")} | ${cell("course_outcomes")} | ${cell("course_assessment_measures")} | ${cell("suggested_additional_references")} | ${cell("course_outline")} | ${r.terminal} | ${r.apply?.httpStatus ?? "-"} | ${r.updatedAtBumped ? "yes" : (r.terminal === "proposal" ? "NO" : "-")} |\n`;
  }
  md += `\nFinal changed vs baseline: ${canon[t].finalChangedSections.join(", ") || "none"} · M2 event: ${rows.filter((r) => r.m2Event).length}/${rows.length} · pending after generate: ${rows.map((r) => r.pendingCountAfterGenerate ?? "-").join("/")} · final pending: ${canon[t].finalPending?.map((p) => p.proposalId).join(", ") || "none"}\n\n`;
  for (const d of canon[t].defects) md += `- DEFECT: ${d}\n`;
  if (canon[t].defects.length) md += `\n`;
}
md += `## Canonical verdicts\n\n`;
md += `| Track | Ordering | Steps applied | Verdict | Defects |\n|---|---|---|---|---|\n`;
for (const t of TRACKS) {
  const applied = canon[t].rows.filter((r) => r.apply?.ok).length;
  md += `| ${t} | ${LABEL[t]} | ${applied}/${canon[t].rows.length} | ${canon[t].verdict} | ${canon[t].defects.length} |\n`;
}
md += `\n## Labeled rephrased retries (supplementary, NOT in canonical matrix)\n\n`;
md += `| Retry | Instruction (verbatim) | Terminal | Apply | Changed sections | Verdict |\n|---|---|---|---|---|---|\n`;
for (const r of retries) {
  md += `| ${r.track} step ${r.step} [\`${r.key}\`] | ${r.retryInstruction.replace(/\|/g, "\\|")} | ${r.terminal} | ${r.apply?.httpStatus ?? "-"} | ${(r.changes || []).join(", ") || "-"} | ${r.crossContamination?.length ? "CROSS-CONTAMINATION" : (r.apply?.ok ? "PASS" : "NOT CLEAN")} |\n`;
}
if (c2attempt1) md += `\n- C2 attempt 1 (catalogue-search phrasing) failed: \`${c2attempt1.error}\` — events: \`${(c2attempt1.events || []).filter((e) => ["grounding_gap", "citation_reuse", "failed"].includes(e.type)).map((e) => e.message).join(" | ").slice(0, 600)}\`\n`;
if (c2attempt2) md += `- C2 attempt 2 (named the other section) failed: \`${c2attempt2.error}\`\n`;
md += `\n## J4 §51 formatting on applied drafts\n\n`;
md += `| Track | Books heading (expect 1) | Books <ul>/<li> | canonical disc list | N/A cells | Rubric tables | text-align:center | header cells centered | numeric cells centered | note |\n|---|---|---|---|---|---|---|---|---|---|\n`;
for (const t of TRACKS) {
  const f = formatting[t];
  const note = f.rubric.orphanThead ? "generated rubric has <thead>/<tbody> but NO <table> wrapper" : (f.rubric.tables ? "table-shaped rubric (baseline)" : "list-shaped rubric (no table guarantee applies)");
  md += `| ${t} | ${f.refs.strongBooks} | ${f.refs.ulCount}/${f.refs.liCount} | ${f.refs.canonicalList} | ${f.refs.naCells} | ${f.rubric.tables} | ${f.rubric.centers} | ${f.rubric.headerCentered}/${f.rubric.headerCells} | ${f.rubric.numericCentered}/${f.rubric.numericCells} | ${note} |\n`;
}
md += `\n## J5 coherence excerpts (soft, describe don't score)\n\n`;
for (const t of TRACKS) {
  md += `### Track ${t}\n`;
  for (const [k, v] of Object.entries(coherence[t])) md += `- \`${k}\`: ${v || "(empty)"}\n`;
  md += `\n`;
}
fs.writeFileSync(path.join(DIR, "SEQBUILD-RESULTS.md"), md);
console.log("wrote consolidated.json + SEQBUILD-RESULTS.md");
console.log("formatting summary:");
for (const t of TRACKS) console.log(" ", t, JSON.stringify(formatting[t].refs), JSON.stringify(formatting[t].rubric));
