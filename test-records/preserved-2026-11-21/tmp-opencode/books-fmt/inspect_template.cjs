const { execFileSync } = require("child_process");
const raw = execFileSync("psql", [
  "-h", "127.0.0.1", "-U", "postgres", "-d", "syllabus_catalog_prod_clone_20261103",
  "-tA", "-c",
  "SELECT structure::text FROM template WHERE id='cmw3bfkv70003d7seat5iemp1';",
], { env: { ...process.env, PGPASSWORD: process.env.PGPASSWORD || "<redacted>" }, maxBuffer: 50 * 1024 * 1024 }).toString().trim();
const s = JSON.parse(raw);
const vars = [...(s.variables || []), ...(s.loops || [])];
const hit = vars.find(v => v.name === "suggested_additional_references");
console.log("found:", !!hit);
if (hit) {
  console.log("name:", hit.name);
  console.log("resourceContent:", hit.resourceContent);
  console.log("binding:", hit.binding);
  console.log("semantic:", JSON.stringify(hit.semantic));
  console.log("exampleContent length:", (hit.exampleContent || "").length);
  console.log("=== exampleContent first 900 VERBATIM (JSON) ===");
  console.log(JSON.stringify((hit.exampleContent || "").slice(0, 900)));
}
