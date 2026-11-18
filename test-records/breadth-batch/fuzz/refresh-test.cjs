const fs = require("fs");
const PW = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/node_modules/playwright";
(async () => {
  const pw = require(PW);
  const browser = await pw.chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
    const page = await context.newPage();
    await page.goto("http://localhost:3000/login", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1500);
    await page.getByRole("button", { name: /Instructor/i }).first().click();
    await page.waitForURL(/dashboard/, { timeout: 30000 });
    const cs = await context.cookies(["http://localhost:3000", "http://localhost:5000"]);
    fs.writeFileSync("/tmp/opencode/breadth/cookies.txt", cs.map(c => `${c.name}=${c.value}`).join("; "));
    console.log("refreshed:", cs.map(c=>c.name).join(","));
  } finally { await browser.close(); }
})().catch(e => { console.error("ERR", e.stack); process.exit(1); });
