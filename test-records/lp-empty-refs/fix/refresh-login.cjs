"use strict";
// Refresh the better-auth session cookie for the live harness (HTTP login).
const fs = require("node:fs");
const API = "http://127.0.0.1:5000";
(async () => {
  const res = await fetch(`${API}/api/auth/sign-in/email`, {
    method: "POST", headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
    body: JSON.stringify({ email: "qa-instructor@cspc.edu.ph", password: "QAPassword123!" }),
  });
  if (!res.ok) throw new Error(`login ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get("set-cookie")];
  const jar = setCookies.filter(Boolean).map(cookie => cookie.split(";")[0]).join("; ");
  fs.writeFileSync("/tmp/opencode/lp-empty-refs/fix-cookie-header.txt", jar);
  const check = await fetch(`${API}/api/v1/syllabus/lpfclone_l1`, { headers: { Cookie: jar } });
  console.log("login refreshed; syllabus check", check.status);
  if (check.status !== 200) process.exit(2);
})().catch(e => { console.error(e); process.exit(1); });
