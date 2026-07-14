const cheerio = require("cheerio");

const DDG_BASE = "https://html.duckduckgo.com/html/";

const USER_AGENTS = [
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0",
  "Mozilla/5.0 (X11; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0",
];

let uaIndex = 0;

function getRandomUserAgent() {
  const ua = USER_AGENTS[uaIndex];
  uaIndex = (uaIndex + 1) % USER_AGENTS.length;
  return ua;
}

function extractUrl(ddgUrl) {
  if (!ddgUrl) return null;
  const match = ddgUrl.match(/uddg=([^&]+)/);
  if (match) return decodeURIComponent(match[1]);
  if (ddgUrl.startsWith("//")) return "https:" + ddgUrl;
  return ddgUrl;
}

let lastRequestTime = 0;
const REQUEST_DELAY_MS = 2000;

async function searchDuckDuckGo(query, { limit = 5 } = {}) {
  const elapsed = Date.now() - lastRequestTime;
  if (elapsed < REQUEST_DELAY_MS) {
    await new Promise((r) => setTimeout(r, REQUEST_DELAY_MS - elapsed));
  }
  lastRequestTime = Date.now();

  const url = `${DDG_BASE}?q=${encodeURIComponent(query)}`;

  try {
    const response = await fetch(url, {
      headers: {
        "User-Agent": getRandomUserAgent(),
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9",
      },
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) return [];

    const html = await response.text();
    const $ = cheerio.load(html);
    const results = [];

    $(".result").each((_, el) => {
      if (results.length >= limit) return false;

      const $result = $(el);
      const title = $result.find(".result__title").text().trim();
      const snippet = $result.find(".result__snippet").text().trim();
      const rawUrl = $result.find(".result__a").attr("href");
      const href = extractUrl(rawUrl);

      if (title && snippet && href && !href.includes("duckduckgo.com/y.js")) {
        results.push({ title, snippet, url: href });
      }
    });

    return results;
  } catch (err) {
    console.warn(`[duckduckgo] Search failed for "${query}":`, err.message);
    return [];
  }
}

async function fetchPageContent(url, { timeout = 15000 } = {}) {
  try {
    const response = await fetch(url, {
      headers: {
        "User-Agent": getRandomUserAgent(),
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9",
      },
      signal: AbortSignal.timeout(timeout),
      redirect: "follow",
    });

    if (!response.ok) return null;

    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("text/html")) return null;

    const html = await response.text();
    const $ = cheerio.load(html);

    $("script, style, nav, footer, header, aside, iframe, noscript").remove();

    const title = $("title").text().trim();
    const body = $("body").text().trim().replace(/\s+/g, " ").substring(0, 50000);

    return { title, content: body };
  } catch (_) {
    return null;
  }
}

module.exports = { searchDuckDuckGo, fetchPageContent };
