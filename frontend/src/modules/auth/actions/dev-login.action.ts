"use server";

import { cookies, headers } from "next/headers";

import { DEV_TEST_ACCOUNTS } from "@/modules/auth/constants/dev-accounts";
import { API_BASE_URL } from "@/shared/lib/api";

export type DevLoginResult = { ok: true } | { ok: false; error: string };

type CookieJar = Awaited<ReturnType<typeof cookies>>;

/**
 * Quick sign-in for the seeded QA accounts. Server-only: the shared password
 * comes from DEV_LOGIN_PASSWORD (never NEXT_PUBLIC_), the flag is re-checked
 * here instead of trusting the client, and the backend session cookies are
 * forwarded to the browser response.
 */
export async function quickDevLogin(email: string): Promise<DevLoginResult> {
  const enabled =
    process.env.NEXT_PUBLIC_ENABLE_DEV_LOGIN === "true" || process.env.NODE_ENV === "development";
  if (!enabled) return { ok: false, error: "Dev login is disabled." };

  if (!DEV_TEST_ACCOUNTS.some((account) => account.email === email)) {
    return { ok: false, error: "Unknown test account." };
  }

  const password = process.env.DEV_LOGIN_PASSWORD;
  if (!password) return { ok: false, error: "Dev login is not configured on the server." };

  const headerList = await headers();
  const origin = headerList.get("origin") ?? "http://localhost:3000";

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/auth/sign-in/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ email, password }),
      cache: "no-store",
    });
  } catch {
    return { ok: false, error: "Could not reach the server. Try again." };
  }

  if (!response.ok) {
    const message = await response
      .json()
      .then((body: { message?: string }) => body?.message)
      .catch(() => undefined);
    return { ok: false, error: message ?? "Could not sign in. Try again." };
  }

  const jar = await cookies();
  for (const raw of response.headers.getSetCookie()) {
    setCookieFromRaw(jar, raw);
  }

  return { ok: true };
}

function setCookieFromRaw(jar: CookieJar, raw: string) {
  const [nameValue, ...attrs] = raw.split(";").map((part) => part.trim());
  const eq = nameValue.indexOf("=");
  if (eq <= 0) return;
  const name = nameValue.slice(0, eq);
  const rawValue = nameValue.slice(eq + 1);
  let value = rawValue;
  try {
    value = decodeURIComponent(rawValue);
  } catch {
    // keep the raw value when it is not valid percent-encoding
  }

  const options: {
    path?: string;
    httpOnly?: boolean;
    secure?: boolean;
    sameSite?: "lax" | "strict" | "none";
    maxAge?: number;
    expires?: Date;
  } = {};

  for (const attr of attrs) {
    const attrEq = attr.indexOf("=");
    const key = (attrEq === -1 ? attr : attr.slice(0, attrEq)).trim().toLowerCase();
    const val = attrEq === -1 ? "" : attr.slice(attrEq + 1).trim();
    switch (key) {
      case "path":
        options.path = val || "/";
        break;
      case "httponly":
        options.httpOnly = true;
        break;
      case "secure":
        options.secure = true;
        break;
      case "samesite": {
        const normalized = val.toLowerCase();
        if (normalized === "strict" || normalized === "none") options.sameSite = normalized;
        else options.sameSite = "lax";
        break;
      }
      case "max-age": {
        const maxAge = Number(val);
        if (Number.isFinite(maxAge)) options.maxAge = maxAge;
        break;
      }
      case "expires": {
        const expires = new Date(val);
        if (!Number.isNaN(expires.getTime())) options.expires = expires;
        break;
      }
    }
  }

  jar.set(name, value, options);
}
