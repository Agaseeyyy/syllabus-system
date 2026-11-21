// Reusable QA login / cookie-jar refresher (scrubbed, 2026-11-21).
// Original: /tmp/opencode/<test-dir>/refresh-login.mjs (same script copied into every test dir).
//
// Required env (all optional with local defaults):
//   QA_BASE_URL   - app origin (default http://localhost:3000)
//   API_BASE_URL  - API origin  (default http://localhost:5000)
//   COOKIE_JAR    - output path for the cookie jar (default /tmp/opencode/cookies.txt)
//   QA_EMAIL      - instructor QA email (default local dev account)
//   QA_PASSWORD   - instructor QA password (NO default; set it in your shell)
//
// Usage: QA_PASSWORD=... COOKIE_JAR=/tmp/opencode/cookies.txt node refresh-login.mjs
// NOTE: cookie jars are deliberately NOT committed. Regenerate after every login/session reset.

import { chromium } from "playwright";
import fs from "node:fs";

const APP = process.env.QA_BASE_URL || "http://localhost:3000";
const API = process.env.API_BASE_URL || "http://localhost:5000";
const JAR = process.env.COOKIE_JAR || "/tmp/opencode/cookies.txt";

if (!process.env.QA_PASSWORD) {
  console.warn("QA_PASSWORD is not set; falling back to the UI role-button login flow.");
}

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
const page = await context.newPage();

await page.goto(APP + "/login", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);

if (process.env.QA_PASSWORD) {
  // Preferred: explicit credentials via env, no secrets on disk.
  await page.getByPlaceholder(/email/i).first().fill(process.env.QA_EMAIL || "qa-instructor@cspc.edu.ph");
  await page.getByPlaceholder(/password/i).first().fill(process.env.QA_PASSWORD);
  await page.getByRole("button", { name: /sign in|log in/i }).first().click();
} else {
  // Legacy local-dev flow: click the Instructor role button.
  await page.getByRole("button", { name: /Instructor/i }).first().click();
}
await page.waitForURL(/dashboard/, { timeout: 30000 });

const cookies = await context.cookies([APP, API]);
const jar = cookies.map((c) => `${c.name}=${c.value}`).join("; ");
fs.mkdirSync(JAR.replace(/\/[^/]+$/, ""), { recursive: true });
fs.writeFileSync(JAR, jar, { mode: 0o600 });
console.log(`cookies refreshed -> ${JAR} (names: ${cookies.map((c) => c.name).join(", ")})`);
await browser.close();
