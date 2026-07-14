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

function getNextUserAgent() {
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
        "User-Agent": getNextUserAgent(),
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
        "User-Agent": getNextUserAgent(),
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

    const noiseSelectors = [
      "script", "style", "nav", "footer", "header", "aside", "iframe", "noscript",
      "#nav", "#nav-subnav", "#nav-main", "#navFooter", "#HLCXComparisonWidget",
      "#add-to-cart-button", "#buybox", "#desktop_buybox", "#availability",
      "#productAlert_feature_div", "#olp-upd-new-freeshipping", "#aod-ingress",
      "#buyBoxAccordion", "#applicablePromotionLister_feature_div",
      ".a-color-price", ".a-color-secondary", ".a-color-base",
      "#price", "#priceblock_ourprice", "#priceblock_dealprice",
      ".offer-price", "#listPrice", "#priceInsideBuyBox",
      "#twister", "#variation_color_name", "#variation_size_name",
      "#customersAlsoBought_feature_div", "#sims-fbt", "#similarities_feature_div",
      "#adNpt", "#ad", "#navbar", "#search", "#cart",
    ];

    $(noiseSelectors.join(", ")).remove();

    const title = $("title").text().trim();
    
    let content = "";
    
    const descSelectors = [
      "#productDescription", "#bookDescription_feature_div",
      "#editorialReviews_feature_div", ".a-expander-content",
      "#aplus", "#detailBullets_feature_div",
      "[data-feature-name='bookDescription']",
      "[data-feature-name='editorialReviews']",
    ];
    
    for (const sel of descSelectors) {
      $(sel).each((_, el) => {
        const text = $(el).text().trim();
        if (text && text.length > 50) {
          content += text + "\n\n";
        }
      });
    }

    if (content.length < 100) {
      content = $("article, main, .content, #content, #main")
        .first()
        .text()
        .trim()
        .replace(/\s+/g, " ")
        .substring(0, 20000);
    }

    if (content.length < 100) {
      content = $("body").text().trim().replace(/\s+/g, " ").substring(0, 20000);
    }

    return { title, content: content.substring(0, 30000) };
  } catch (_) {
    return null;
  }
}

module.exports = { searchDuckDuckGo, fetchPageContent };
