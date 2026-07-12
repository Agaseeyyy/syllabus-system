const NAV_TIMEOUT_MS = 25000;
const MIN_DELAY_MS = 500;
const MAX_DELAY_MS = 1500;

let browserPromise = null;

async function getBrowser() {
  if (browserPromise) return browserPromise;

  const { launch } = await import("cloakbrowser");

  browserPromise = launch({
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  return browserPromise;
}

function randomDelay() {
  return MIN_DELAY_MS + Math.random() * (MAX_DELAY_MS - MIN_DELAY_MS);
}

async function fetchWithBrowser(url, { timeout = NAV_TIMEOUT_MS } = {}) {
  const browser = await getBrowser();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    locale: "en-US",
  });

  const page = await context.newPage();

  try {
    await page.route("**/*", (route) => {
      const type = route.request().resourceType();
      if (["image", "font", "media"].includes(type)) {
        return route.abort();
      }
      return route.continue();
    });

    await page.goto(url, {
      waitUntil: "domcontentloaded",
      timeout,
    });

    await page.waitForTimeout(randomDelay());

    const title = await page.title();
    const html = await page.content();
    const finalUrl = page.url();

    return { html, title, finalUrl };
  } finally {
    await context.close();
  }
}

async function closeBrowser() {
  if (browserPromise) {
    const browser = await browserPromise;
    await browser.close();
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
