// fallow-ignore-file unused-file — SSRF guard reserved for the security-hardening worktree to wire up
const dns = require("node:dns").promises;
const { AppError } = require("../utils/AppError");

// Minimal private IP blocklist. Covers RFC1918, loopback, link-local, and metadata addresses.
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
 * Protect external fetch requests from SSRF to private networks.
 * Allow only HTTP and HTTPS protocols.
 * Block localhost and private IP addresses after DNS lookup.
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
    // On DNS failure, block internal-looking addresses. External NXDOMAIN failures fail later.
  }
  return fetch(url, init);
}

module.exports = { safeFetch, isPrivateIp };
