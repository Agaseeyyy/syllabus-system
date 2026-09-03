const pdfParse = require("pdf-parse");
const TurndownService = require("turndown");
const {
  FETCH_TIMEOUT_MS,
  MAX_PDF_SIZE_MB,
  MAX_PAGES,
  MAX_HTML_SIZE_MB,
  WALLED_HOSTS,
} = require("../utils/constants");

const turndown = new TurndownService({
  headingStyle: "atx",
  codeBlockStyle: "fenced",
});

turndown.remove(["script", "style", "nav", "footer", "header", "aside", "iframe", "noscript"]);

function isBotChallenge(html, title) {
  if (title && /client challenge|just a moment|performing security/i.test(title)) return true;
  if (/client challenge|just a moment|checking your browser|enable javascript|cf-browser-verification|performing security verification/i.test(html)) return true;
  return false;
}

// NOTE: no generic "small page mentions cookies/bots" branch on purpose:
// every real wall trips the strong markers above, while that branch
// false-positives on small legitimate pages (cookie banners, "robotics").
function isWalledHost(url) {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return WALLED_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

async function fetchWithTimeout(url, { timeout = FETCH_TIMEOUT_MS, headers = {} } = {}) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(timeout),
    headers: {
      "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      Accept: "text/html, application/pdf, */*",
      ...headers,
    },
    redirect: "follow",
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} for ${url}`);
  }

  return response;
}

async function downloadPdf(url) {
  const response = await fetchWithTimeout(url);

  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("application/pdf") && !contentType.includes("octet-stream")) {
    throw new Error(`Not a PDF: ${contentType} for ${url}`);
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > MAX_PDF_SIZE_MB * 1024 * 1024) {
    throw new Error(`PDF too large: ${buffer.length} bytes`);
  }

  return buffer;
}

async function extractTextFromPdf(pdfBuffer) {
  const result = await pdfParse(pdfBuffer, {
    max: MAX_PAGES,
  });

  return {
    text: result.text || "",
    numPages: result.numpages || 0,
    title: result.info?.Title || null,
    author: result.info?.Author || null,
    type: "pdf",
  };
}

async function extractTextFromHtml(html, url) {
  const markdown = turndown.turndown(html);

  const cleaned = markdown
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^\s+|\s+$/g, "")
    .substring(0, 100000);

  return {
    text: cleaned,
    numPages: null,
    title: null,
    author: null,
    type: "html",
    sourceUrl: url,
  };
}

async function extractTextFromUrl(url) {
  if (!url) return null;

  if (url.includes("handle.net")) {
    return null;
  }

  if (isWalledHost(url)) {
    console.log(`[contentExtractor] Skipping walled host: ${url}`);
    return null;
  }

  try {
    const response = await fetchWithTimeout(url);
    const contentType = response.headers.get("content-type") || "";

    if (contentType.includes("text/html") || contentType.includes("text/plain")) {
      const html = await response.text();
      if (html.length > MAX_HTML_SIZE_MB * 1024 * 1024) {
        console.warn(`[contentExtractor] HTML too large: ${url}`);
        return null;
      }

      if (isBotChallenge(html, "")) {
        console.log(`[contentExtractor] Bot challenge detected, skipping: ${url}`);
        return null;
      }

      return await extractTextFromHtml(html, url);
    }

    if (contentType.includes("application/pdf") || contentType.includes("octet-stream")) {
      const buffer = Buffer.from(await response.arrayBuffer());
      if (buffer.length > MAX_PDF_SIZE_MB * 1024 * 1024) {
        console.warn(`[contentExtractor] PDF too large: ${url}`);
        return null;
      }
      return await extractTextFromPdf(buffer);
    }

    console.warn(`[contentExtractor] Unsupported content-type: ${contentType} for ${url}`);
    return null;
  } catch (err) {
    console.warn(`[contentExtractor] Fetch failed for ${url}: ${err.message}`);
    return null;
  }
}

function extractDescriptionFromHtml(html) {
  const markdown = turndown.turndown(html);

  const sectionPatterns = [
    /(?:^|\n)##?\s*(?:About this book|About the Book)\s*\n+([\s\S]{50,3000}?)(?=\n##|\n\*\*|$)/i,
    /(?:^|\n)##?\s*(?:Abstract|Description|Summary|Book Description)\s*\n+([\s\S]{50,2000}?)(?=\n##|\n\*\*|$)/i,
    /\*\*(?:Abstract|Description|Summary|About this book)\*\*\s*([\s\S]{50,2000}?)(?=\n\*\*|\n##|$)/i,
    /\[(?:Abstract|Description|Summary)\]\([^)]*\)\s*\n+\s*([\s\S]{50,2000}?)(?=\n##|\n\*\*|\n\[|$)/i,
  ];

  for (const pattern of sectionPatterns) {
    const match = markdown.match(pattern);
    if (match?.[1]) {
      const text = match[1].replace(/\n+/g, " ").replace(/\s+/g, " ").trim();
      if (text.length > 50) {
        return text.substring(0, 2000);
      }
    }
  }

  const paraPattern = /(?:This book|This volume|This comprehensive|This edited|This text|This collection|This handbook|This reference|This study|This work)\s+[\s\S]{50,2000}?(?=\n\n|\n\*\*|\n##|$)/i;
  const paraMatch = markdown.match(paraPattern);
  if (paraMatch?.[0]) {
    const text = paraMatch[0].replace(/\n+/g, " ").replace(/\s+/g, " ").trim();
    if (text.length > 50) {
      return text.substring(0, 2000);
    }
  }

  const ldJsonMatch = html.match(/<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/gi);
  if (ldJsonMatch) {
    for (const block of ldJsonMatch) {
      try {
        const json = JSON.parse(block.replace(/<\/?script[^>]*>/gi, ""));
        if (json.abstract && json.abstract.length > 50) {
          return json.abstract.substring(0, 2000);
        }
      } catch {}
    }
  }

  const metaPatterns = [
    /<meta\s+name="description"\s+content="([^"]+)"/i,
    /<meta\s+content="([^"]+)"\s+name="description"/i,
    /<meta\s+property="og:description"\s+content="([^"]+)"/i,
    /<meta\s+content="([^"]+)"\s+property="og:description"/i,
  ];

  for (const pattern of metaPatterns) {
    const match = html.match(pattern);
    if (match?.[1] && match[1].length > 50) {
      return match[1].replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'").replace(/&quot;/g, '"');
    }
  }

  return null;
}

module.exports = {
  downloadPdf,
  extractTextFromPdf,
  extractTextFromHtml,
  extractTextFromUrl,
  extractDescriptionFromHtml,
  isBotChallenge,
  isWalledHost,
  fetchWithTimeout,
};
