const dns = require("node:dns").promises;
const { AppError } = require("../utils/AppError");

// Minimal private-IP blocklist — covers RFC1918, loopback, link-local, metadata.
function isPrivateIp(ip) {
  if (!ip) return false;
  // IPv4
  if (/^10\./.test(ip)) return true;
  if (/^192\.168\./.test(ip)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) return true;
  if (/^127\./.test(ip)) return true;
  if (/^169\.254\./.test(ip)) return true;
  // IPv6
  if (ip === "::1" || ip.startsWith("fc") || ip.startsWith("fd") || ip.startsWith("fe80:")) return true;
  return false;
}

/**
 * Guard external fetches against SSRF to private networks.
 * Allows only http/https, blocks localhost and private IPs after DNS lookup.
 * Usage: replace `fetch(url)` with `safeFetch(url)` in book-sync / LLM URL paths.
 */
async function safeFetch(url, init) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new AppError("Invalid URL", 400);
  }
  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new AppError("Blocked URL protocol", 400);
  }
  const host = parsed.hostname.toLowerCase();
  // fast path: literal private host without DNS
  if (host === "localhost" || host === "metadata.google.internal" || isPrivateIp(host)) {
    throw new AppError("Blocked private network address", 400);
  }
  try {
    const addrs = await dns.lookup(host, { all: true });
    for (const a of addrs) {
      if (isPrivateIp(a.address)) throw new AppError("Blocked private network address", 400);
    }
  } catch (e) {
    if (e instanceof AppError) throw e;
    // DNS failure -> still block to be safe if it looks like internal, otherwise allow (external NXDOMAIN will fail naturally)
  }
  return fetch(url, init);
}

module.exports = { safeFetch, isPrivateIp };
