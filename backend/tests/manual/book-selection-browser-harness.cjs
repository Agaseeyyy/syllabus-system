"use strict";

// Serialized browser harness for the book-selection test matrix.
//
// Lessons from the first attempt, baked in:
//  1. ONE case at a time. Parallel generations starve each other and lose the poll.
//  2. Poll to a terminal state inside this process, detached from any agent session.
//  3. Record DB truth (proposal rows, draft contents), not the ephemeral job object.
//  4. Every run writes its record incrementally, so a crash still leaves evidence.

const { chromium } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/node_modules/playwright");
const { prisma } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/src/shared/lib/db");
const fs = require("fs");
const path = require("path");

const OUT = "/tmp/opencode/booksel2";
fs.mkdirSync(OUT, { recursive: true });

const BASE = "http://localhost:3000";
const DRAFTS = {
  IT101: "cmweqphg30001u9seyysrzc3i",
  IT1211: "cmweqs6rl0002u9senxnps20m",
};

// Verified in BOOK-SELECTION-TEST-PLAN.md
const BOOKS = {
  spreadsheets: { title: "Spreadsheets for Librarians", id: "cmvyg8d4303v4hk8kx2ealzti" },
  wordproc: { title: "Basics of word processing for thesis writing", id: "cmuvx1htr016hpy8k0thsb55i" },
  museums: { title: "Museums of Computing", id: "cmvehvg8r047yst8k28mmz2c6" },
  packetTracer: { title: "Cisco Packet Tracer Implementation", id: "cmua6pvec021hfu8kj5qnmfaw" },
  routingSwitching: { title: "Routing & Switching", id: "cmu7buefd025n7q8k2gc8hutj" },
  ciscoDc: { title: "Cisco data center fundamentals", id: "cmu1j0cma018b9g8k0cl0vf4b" },
};

const CASES = {
  A2: { draft: "IT1211", books: ["packetTracer","routingSwitching","ciscoDc"], exclusive: false, scope: [], prompt: "", selectOnly: true },
  D1: { draft: "IT1211", books: ["packetTracer", "routingSwitching", "ciscoDc"], exclusive: true, scope: [], prompt: "" },
  D2: { draft: "IT1211", books: ["packetTracer", "routingSwitching", "ciscoDc"], exclusive: false, scope: [], prompt: "" },
  D3: { draft: "IT1211", books: ["spreadsheets"], exclusive: true, scope: [], prompt: "" },
  B1: { draft: "IT101", books: ["spreadsheets"], exclusive: false, scope: [], prompt: "" },
  B2: { draft: "IT101", books: ["spreadsheets", "wordproc"], exclusive: false, scope: [], prompt: "" },
};

const now = () => new Date().toISOString();
const log = (id, msg) => console.log(`[${now().slice(11, 19)}] [${id}] ${msg}`);

async function dbState(draftId) {
  const [db] = await prisma.$queryRawUnsafe("SELECT current_database()");
  if (db.current_database !== "syllabus_catalog_prod_clone_20261103") {
    throw new Error(`WRONG DB: ${db.current_database}`);
  }
  const [s] = await prisma.$queryRawUnsafe(`SELECT * FROM syllabus WHERE id=$1`, draftId);
  const c = s?.contents || {};
  const lp = Array.isArray(c.learning_plan) ? c.learning_plan : [];
  const refs = Array.isArray(c.suggested_additional_references) ? c.suggested_additional_references : [];
  const props = await prisma.$queryRawUnsafe(
    `SELECT id,status,"createdAt" FROM proposal WHERE "syllabusId"=$1 ORDER BY "createdAt" DESC LIMIT 3`, draftId
  ).catch(() => []);
  return {
    db: db.current_database,
    draftUpdatedAt: s ? new Date(s.updatedAt).toISOString() : null,
    planRows: lp.length,
    planReferences: lp.map((r) => ({
      week: r.time_frame ?? null,
      refs: r.references ?? null,
    })).filter((r) => r.refs && String(r.refs).trim()),
    sectionVI: refs.map((r) => (typeof r === "string" ? r : JSON.stringify(r))).slice(0, 40),
    sectionVICount: refs.length,
    proposals: props.map((p) => ({ id: p.id, status: p.status, at: new Date(p.createdAt).toISOString() })),
  };
}

async function runCase(caseId) {
  const spec = CASES[caseId];
  if (!spec) throw new Error(`unknown case ${caseId}`);
  const draftId = DRAFTS[spec.draft];
  const rec = {
    caseId, draftId, course: spec.draft, scope: spec.scope.length ? spec.scope : "Auto",
    prompt: spec.prompt, exclusive: spec.exclusive,
    books: spec.books.map((k) => BOOKS[k]), start: now(), events: [], errors: [],
  };
  const save = () => fs.writeFileSync(path.join(OUT, `${caseId}.json`), JSON.stringify(rec, null, 2));

  rec.before = await dbState(draftId);
  save();

  let browser;
  try {
    browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox"] });
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();

    // --- login
    log(caseId, "logging in");
    await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
    await page.locator('button:has-text("Instructor")').first().click();
    await page.waitForTimeout(1500);

    // --- open draft
    log(caseId, `opening ${draftId}`);
    await page.goto(`${BASE}/instructors/syllabi-list/${draftId}?mode=edit`, { waitUntil: "networkidle" });
    await page.waitForTimeout(2500);

    // --- open SAM drawer
    await page.locator('button[aria-label="Open SAM"]').first().click({ timeout: 15000 })
      .catch(() => page.locator('button:has-text("SAM")').first().click({ timeout: 10000 }));
    await page.waitForTimeout(1200);

    // --- Books tab
    await page.locator('button[role="tab"]:has-text("Books")').first().click();
    await page.waitForTimeout(1000);

    // clear any pre-existing sources
    for (let i = 0; i < 12; i++) {
      const rm = page.locator('[role="tabpanel"][data-state="active"] button[aria-label^="Remove "]').first();
      if (!(await rm.count())) break;
      await rm.click({ timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(300);
    }

    // --- add each book
    for (const b of rec.books) {
      log(caseId, `adding "${b.title}"`);
      const input = page.locator('input[placeholder*="Search by title"]').first();
      await input.fill("");
      await input.fill(b.title);
      await page.keyboard.press("Enter");
      await page.waitForTimeout(4500);

      const panel = page.locator('[role="tabpanel"][data-state="active"]').first();
      // Each result card renders a Checkbox with aria-label `Select <title>`.
      const row = panel.locator(`button[role="checkbox"][aria-label="Select ${b.title}"]`).first();
      if (await row.count()) {
        await row.click({ timeout: 8000 });
      } else {
        // Fallback: any checkbox in the panel whose label starts with "Select".
        await panel.locator('button[role="checkbox"][aria-label^="Select "]').first().click({ timeout: 8000 });
      }
      await page.waitForTimeout(600);

      // Add source (in the list header / sticky bar)
      const addBtn = panel.locator('button:has-text("Add source")').first();
      await addBtn.click({ timeout: 10000 });
      await page.waitForTimeout(1200);
    }

    rec.booksPanelText = await page.locator('[role="tabpanel"][data-state="active"]').first().innerText().catch(() => null);
    const countShown = /Sources for this draft \((\d+)\)/.exec(rec.booksPanelText || "");
    rec.sourcesCountShown = countShown ? Number(countShown[1]) : null;

    // --- exclusive toggle
    const excl = page.getByRole("checkbox", { name: /Cite only my selected sources/i }).first();
    if (await excl.count()) {
      const isChecked = await excl.isChecked().catch(() => false);
      if (spec.exclusive !== isChecked) await excl.click();
      rec.exclusiveActuallySet = await excl.isChecked().catch(() => null);
    } else {
      rec.exclusiveActuallySet = null;
    }
    await page.screenshot({ path: path.join(OUT, `${caseId}-books.png`) });

    if (spec.selectOnly) {
      // Selection-mechanics case: verify "Add source" wrote nothing to the draft.
      rec.after = await dbState(draftId);
      rec.verdict = rec.sourcesCountShown === rec.books.length &&
        rec.after.planRows === rec.before.planRows &&
        rec.after.sectionVICount === rec.before.sectionVICount
        ? "PASS: sources added, draft untouched"
        : "FAIL: see counts";
      log(caseId, rec.verdict);
      return rec;
    }

    // --- Assist tab: scope + prompt
    await page.locator('button[role="tab"]:has-text("Assist")').first().click();
    await page.waitForTimeout(800);

    const scopeTrigger = page.locator('[data-slot="multi-select-trigger"]').first();
    const badges = scopeTrigger.locator('[data-slot="badge"]');
    const n = await badges.count();
    if (n > 0 && spec.scope.length === 0) {
      for (let i = n - 1; i >= 0; i--) {
        const btn = badges.nth(i).locator('[role="button"]').first();
        if (await btn.isVisible().catch(() => false)) { await btn.click(); await page.waitForTimeout(250); }
      }
    }
    if (spec.scope.length) {
      await scopeTrigger.click();
      for (const key of spec.scope) {
        await page.locator('[data-slot="command-item"]').filter({ hasText: key }).first().click();
      }
      await page.keyboard.press("Escape");
    }
    rec.scopeShown = (await scopeTrigger.textContent().catch(() => ""))?.trim();

    const promptBox = page.locator("textarea#sam-instruction").first();
    await promptBox.fill(spec.prompt || "");
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT, `${caseId}-setup.png`) });

    // --- submit
    const submit = page.locator('button[aria-label="Generate syllabus update"], button[aria-label="Generate selected sections"]').first();
    rec.submitLabel = await submit.getAttribute("aria-label").catch(() => null);
    log(caseId, `submitting via "${rec.submitLabel}"`);
    const t0 = Date.now();
    await submit.click();

    // --- capture job id
    let jobId = null;
    for (let i = 0; i < 40 && !jobId; i++) {
      await page.waitForTimeout(1000);
      jobId = await page.evaluate((d) => {
        try {
          const raw = sessionStorage.getItem(`sam-generation:${d}`);
          return raw ? JSON.parse(raw).jobId ?? null : null;
        } catch { return null; }
      }, draftId);
    }
    if (!jobId) throw new Error("job id never appeared in sessionStorage");
    rec.jobId = jobId;
    log(caseId, `job ${jobId}`);
    save();

    // --- poll to terminal, from this process
    const cookies = async () => (await ctx.cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
    let status = "unknown";
    for (let i = 0; i < 300; i++) {
      await page.waitForTimeout(2000);
      let j;
      try {
        const r = await fetch(`http://127.0.0.1:5000/api/v1/ai/generate-syllabus/${jobId}`, {
          headers: { Cookie: await cookies() },
        });
        if (!r.ok) continue;
        j = await r.json();
      } catch { continue; }
      rec.job = { status: j.status, error: j.error ?? null, progress: j.progress ?? null };
      rec.events = (j.events || []).map((e) => ({ at: e.at, type: e.type, message: e.message }));
      rec.elapsedSec = (Date.now() - t0) / 1000;
      status = j.status;
      if (i % 10 === 0) log(caseId, `${status} ${Math.round(rec.elapsedSec)}s`);
      save();
      if (status === "done" || status === "failed") break;
    }
    rec.terminalStatus = status;

    await page.waitForTimeout(3000);
    await page.screenshot({ path: path.join(OUT, `${caseId}-result.png`) });
    rec.uiText = (await page.locator("body").innerText().catch(() => "")).slice(0, 4000);
  } catch (e) {
    rec.errors.push(String(e?.message || e));
    log(caseId, `ERROR ${e?.message || e}`);
    try { await page?.screenshot({ path: path.join(OUT, `${caseId}-error.png`) }); } catch {}
  } finally {
    rec.end = now();
    rec.after = await dbState(draftId).catch(() => null);
    save();
    if (browser) await browser.close().catch(() => {});
  }
  return rec;
}

(async () => {
  const ids = process.argv.slice(2);
  if (!ids.length) { console.error("usage: node harness.cjs D1 D2 ..."); process.exit(1); }
  const summary = [];
  for (const id of ids) {
    log("main", `=== START ${id} ===`);
    const rec = await runCase(id);
    summary.push({
      case: id,
      status: rec.terminalStatus ?? "ERROR",
      errors: rec.errors,
      secVI: rec.after?.sectionVICount ?? null,
      planWeeks: rec.after?.planReferences?.length ?? null,
      elapsed: rec.elapsedSec ? Math.round(rec.elapsedSec) : null,
    });
    fs.writeFileSync(path.join(OUT, "summary.json"), JSON.stringify(summary, null, 2));
    log("main", `=== DONE ${id}: ${rec.terminalStatus ?? "ERROR"} ===`);
  }
  await prisma.$disconnect();
  console.log("\nFINAL SUMMARY\n" + JSON.stringify(summary, null, 2));
})();
