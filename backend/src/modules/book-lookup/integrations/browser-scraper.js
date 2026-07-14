const { NAV_TIMEOUT_MS } = require("../utils/constants");

let browserPromise = null;
let contextPromise = null;

async function getBrowser() {
  if (browserPromise) return browserPromise;

  const { launch } = await import("cloakbrowser");

  browserPromise = launch({
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  return browserPromise;
}

async function getContext() {
  if (contextPromise) return contextPromise;

  contextPromise = (async () => {
    const browser = await getBrowser();
    return browser.newContext({
      viewport: { width: 1280, height: 720 },
      locale: "en-US",
    });
  })();

  return contextPromise;
}

async function fetchWithBrowser(url, { timeout = NAV_TIMEOUT_MS } = {}) {
  const context = await getContext();
  const page = await context.newPage();

  try {
    await page.route("**/*", (route) => {
      const type = route.request().resourceType();
      if (["image", "font", "media", "stylesheet"].includes(type)) {
        return route.abort();
      }
      return route.continue();
    });

    await page.goto(url, {
      waitUntil: "domcontentloaded",
      timeout,
    });

    try {
      await page.waitForLoadState("networkidle", { timeout: 10000 });
    } catch (_) {}

    const title = await page.title();
    const html = await page.content();
    const finalUrl = page.url();

    return { html, title, finalUrl };
  } finally {
    await page.close();
  }
}

async function closeBrowser() {
  if (contextPromise) {
    const ctx = await contextPromise;
    await ctx.close().catch(() => {});
    contextPromise = null;
  }
  if (browserPromise) {
    const browser = await browserPromise;
    await browser.close().catch(() => {});
    browserPromise = null;
  }
}

process.on("exit", () => {
  closeBrowser();
});

module.exports = {
  fetchWithBrowser,
  closeBrowser,
};
