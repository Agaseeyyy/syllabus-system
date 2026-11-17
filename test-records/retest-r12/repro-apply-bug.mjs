import { chromium } from "playwright";

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
const page = await context.newPage();
await page.goto("http://localhost:3000/login", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
await page.getByRole("button", { name: /Instructor/i }).first().click();
await page.waitForURL(/dashboard/, { timeout: 30000 });
await page.waitForTimeout(2000);
await page.goto("http://localhost:3000/instructors/syllabi-list/cmweqs6rl0002u9senxnps20m?mode=edit", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(4000);

// Open the review UI.
const review = page.getByRole("button", { name: /Review 1/i }).first();
if (await review.isVisible().catch(() => false)) {
  await review.click();
  await page.waitForTimeout(2500);
}
await page.screenshot({ path: "/tmp/opencode/retest-r12/bug-apply-review-open.png" });

// Find an accept/apply control.
const accept = page.getByRole("button", { name: /^(Accept|Apply)( all| suggestion| section| edit)?$/i }).first();
const acceptAll = page.getByRole("button", { name: /Accept all|Apply all/i }).first();
const target = await accept.isVisible().catch(() => false) ? accept : acceptAll;
console.log("accept visible:", await target.isVisible().catch(() => false), "label:", await target.innerText().catch(() => ""));
await target.click().catch(e => console.log("click error:", e.message));
await page.waitForTimeout(4000);

const dialog = page.getByRole("dialog").first();
const dialogText = await dialog.innerText().catch(() => "");
const bodyText = await page.locator("body").innerText();
console.log("DIALOG TEXT:", JSON.stringify(dialogText.slice(0, 800)));
const match = bodyText.match(/Citation selection is stale or incomplete[^\n]*/);
console.log("MATCHED:", JSON.stringify(match?.[0] ?? null));
await page.screenshot({ path: "/tmp/opencode/retest-r12/bug-apply-modal.png" });
await browser.close();
