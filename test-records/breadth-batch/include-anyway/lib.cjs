const fs = require("node:fs");
const path = require("node:path");
const BASE = "http://localhost:5000/api/v1";
const DIR = "/tmp/opencode/breadth/include-anyway";
const COOKIE_FILE = path.join(DIR, "cookies.txt");
const PW = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/node_modules/playwright";
function cookies() { return fs.readFileSync(COOKIE_FILE, "utf8").trim(); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function api(method, p, body, cookieOverride) {
  const res = await fetch(`${BASE}${p}`, { method,
    headers: { cookie: cookieOverride ?? cookies(), ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, text, json };
}
async function refreshCookies() {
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
    fs.writeFileSync(COOKIE_FILE, cs.map(c => `${c.name}=${c.value}`).join("; "));
    return "refreshed:" + cs.map(c => c.name).join(",");
  } finally { await browser.close(); }
}
function pickContextSections(contents, includeKeys) {
  return Object.fromEntries(Object.entries(contents || {}).filter(([k]) => !includeKeys.includes(k)));
}
module.exports = { BASE, DIR, COOKIE_FILE, cookies, sleep, api, refreshCookies, pickContextSections, fs, path };
