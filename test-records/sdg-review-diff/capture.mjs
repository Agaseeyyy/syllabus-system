import { chromium } from "playwright";

const label = process.argv[2] ?? "capture";
const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const URL = `${BASE}/instructors/syllabi-list/cmwryejfv000190sew6arcwh3?mode=edit&section=sec-loop-v-learning-plan`;
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
const page = await context.newPage();

await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
await page.getByRole("button", { name: /Instructor/i }).first().click();
await page.waitForTimeout(4500);
if (!page.url().includes("dashboard")) { await page.getByRole("button", { name: /Instructor/i }).first().click(); await page.waitForTimeout(4500); }
let hydrated = false;
for (let attempt = 0; attempt < 6 && !hydrated; attempt++) {
  await page.goto(URL, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(5000);
  hydrated = await page.getByText(/section suggestion ready/i).count() > 0;
  if (!hydrated) await page.reload({ waitUntil: "domcontentloaded" });
}
console.log(label, "hydrated:", hydrated);
await page.getByRole("button", { name: "Open SAM" }).click();
await page.waitForTimeout(3000);
const review = page.getByRole("button", { name: /Review sections/i }).first();
if (await review.count()) { await review.click(); await page.waitForTimeout(4000); }

const counts = {};
for (const text of ["Current", "Suggested", "Topic text unchanged", "SDG focus added", "SDG focus updated", "Accept field", "Reject field", "Accept edit", "Reject edit", "Accept section", "Reject section"]) {
  counts[text] = await page.getByText(text, { exact: true }).count();
}
counts.lineThrough = await page.locator(".line-through").count();
counts.sdgFooter = await page.locator("[data-sdg-focus]").count();
console.log(label, "counts:", JSON.stringify(counts));

await page.screenshot({ path: `test-records/sdg-review-diff/${label}.png`, fullPage: true });
// Also capture a viewport shot centred on the first review block, when present.
const anchor = page.getByText("Topic text unchanged", { exact: true }).first();
const target = (await anchor.count()) ? anchor : page.getByText("Current", { exact: true }).first();
if (await target.count()) {
  await target.scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  await page.screenshot({ path: `test-records/sdg-review-diff/${label}-focus.png` });
}
console.log(label, "screenshots saved");
await browser.close();
