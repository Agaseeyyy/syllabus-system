import { cache } from "react";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { getCookieCache } from "better-auth/cookies";

import type { AuthSession } from "./auth-client";
import { authClient } from "./auth-client";
import { redirectByRole, isRoleGuardDisabled } from "@/shared/utils/role";
import type { Role } from "@/shared/constants/roles";

export const getSession = cache(async (): Promise<AuthSession | null> => {
  const headerList = await headers();

  // better-auth's encrypted session cookie cache, written by the backend beside
  // the session cookie: an AES decrypt instead of an HTTP round-trip. A miss is
  // "unknown", never "logged out", so fall through to the authoritative API read.
  // isSecure mirrors the backend's advanced.useSecureCookies (same
  // AUTH_COOKIE_SECURE) so we decrypt the exact cookie name it wrote.
  const secret = process.env.BETTER_AUTH_SECRET;
  if (secret) {
    try {
      // The generic must carry the cache-envelope field `updatedAt`, which
      // getCookieCache's constraint requires and bare AuthSession omits.
      const cached = await getCookieCache<AuthSession & { updatedAt: number }>(headerList, {
        strategy: "jwe",
        secret,
        isSecure: process.env.AUTH_COOKIE_SECURE === "true",
      });
      if (cached?.session && cached.user) return cached;
    } catch {
      // undecryptable/stale entry — fall through to the API read
    }
  }

  // A watcher restart briefly stops the development backend. A refused
  // connection is temporary service unavailability, not an expired session.
  for (let attempt = 0; ; attempt++) {
    try {
      const { data } = await authClient.getSession({
        fetchOptions: {
          headers: { cookie: headerList.get("cookie") ?? "" },
        },
      });
      return data;
    } catch (error) {
      const cause = error instanceof Error ? error.cause : undefined;
      const isConnectionRefused = cause instanceof Error &&
        "code" in cause && cause.code === "ECONNREFUSED";
      if (!isConnectionRefused || attempt >= 2) throw error;
      await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
    }
  }
});

export const requireUser = cache(async (allowedRoles?: Role[]): Promise<AuthSession> => {
  const session = await getSession();

  if (!session) {
    redirect("/login");
  }

  if (allowedRoles && allowedRoles.length > 0 && !isRoleGuardDisabled()) {
    const userRole = session.user.role as Role;
    if (!allowedRoles.includes(userRole) && userRole !== "ADMIN") {
      redirect(redirectByRole(userRole));
    }
  }

  return session;
});
