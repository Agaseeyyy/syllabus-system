"use strict";
// Shared TEST-ONLY harness helpers for timing repeats. No applies, no source writes.
import fs from "node:fs";
import path from "node:path";

export const API = "http://localhost:5000";
export const BASE = API + "/api/v1";
export const OUT = path.dirname(new URL(import.meta.url).pathname);
export const EMAIL = "qa-instructor@cspc.edu.ph";
export const PASSWORD = "QAPassword123!"; // QA dev-test account (frontend login-form.tsx)

let cookie = "";
export const getCookie = () => cookie;

export async function refresh() {
  const res = await fetch(`${API}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost:3000", referer: "http://localhost:3000/login" },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  if (!res.ok) throw new Error(`sign-in ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const raw = typeof res.headers.getSetCookie === "function"
    ? res.headers.getSetCookie()
    : [res.headers.get("set-cookie")].filter(Boolean);
  cookie = raw.map(c => c.split(";")[0]).join("; ");
  fs.writeFileSync(path.join(OUT, "cookies.txt"), cookie, { mode: 0o600 });
  return cookie;
}

export async function api(p, { method = "GET", body, authRetry = true, timeoutMs = 120000 } = {}) {
  const doReq = () => fetch(BASE + p, {
    method,
    headers: { "content-type": "application/json", cookie, origin: "http://localhost:3000" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  let res = await doReq();
  if (res.status === 401 && authRetry) {
    await refresh();
    res = await doReq();
  }
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* non-json */ }
  return { status: res.status, json, text };
}

export function write(name, obj) {
  const p = path.join(OUT, name);
  fs.writeFileSync(p, typeof obj === "string" ? obj : JSON.stringify(obj, null, 2));
  return p;
}
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const now = () => new Date().toISOString();
export function unwrap(payload) {
  return payload?.syllabus ?? payload?.resources ?? payload;
}
