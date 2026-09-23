import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getCookieCache } from "better-auth/cookies";

import type { AuthSession } from "@/shared/lib/auth/auth-client";
import { ROLES, type Role } from "@/shared/constants/roles";
import { hasRole, routeTree, redirectByRole, isRoleGuardDisabled } from "@/shared/utils/role";

///Which role owns each protected route tree, keyed by the tree's first path
const PROTECTED_TREES: Record<string, Role[]> = {
  instructors: [ROLES.INSTRUCTOR],
  "dean-staff": [ROLES.STAFF],
  "program-chair": [ROLES.PC],
  admin: [ROLES.ADMIN],
};

export async function proxy(request: NextRequest) {
  const allowedRoles = PROTECTED_TREES[routeTree(request.nextUrl.pathname)];
  if (!allowedRoles) {
    return NextResponse.next();
  }

  // better-auth prefixes its session cookies with `__Secure-` when the backend's
  // advanced.useSecureCookies is on (same AUTH_COOKIE_SECURE we mirror). Resolve
  // the one name it actually wrote; guessing the other bounces a signed-in user
  // to /login. Reused for the session_data read below.
  const isSecure = process.env.AUTH_COOKIE_SECURE === "true";
  const tokenName = isSecure
    ? "__Secure-better-auth.session_token"
    : "better-auth.session_token";
  const sessionToken = request.cookies.get(tokenName)?.value;

  if (!sessionToken) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  if (isRoleGuardDisabled()) {
    return NextResponse.next();
  }

  // Read the role straight from the encrypted cookie cache. The proxy never
  // makes an API call, so a cold/undecryptable/expired cache is a fail-open: let
  // it through and `requireUser` (which does fall back to the API) redirects one
  // step later.
  let userRole: Role | null = null;
  const secret = process.env.BETTER_AUTH_SECRET;
  if (secret) {
    try {
      const cached = await getCookieCache<AuthSession & { updatedAt: number }>(request.headers, {
        strategy: "jwe",
        secret,
        isSecure,
      });
      if (cached?.session && cached.user) userRole = cached.user.role as Role;
    } catch {
      // treat as cold cache below
    }
  }

  if (userRole === null) {
    return NextResponse.next();
  }

  if (!hasRole(userRole, ...allowedRoles, ROLES.ADMIN)) {
    return NextResponse.redirect(new URL(redirectByRole(userRole), request.url));
  }

  return NextResponse.next();
}

// Runs on app routes only; which of them are gated, and against which role, is
export const config = {
  matcher: ["/((?!api|_next|favicon.ico|robots.txt|sitemap.xml|.*\\.[A-Za-z0-9]+$).*)"],
};
