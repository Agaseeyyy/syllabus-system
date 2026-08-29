import { cache } from "react";
import { redirect } from "next/navigation";
import { headers } from "next/headers";

import type { AuthSession } from "./auth-client";
import { authClient } from "./auth-client";
import { redirectByRole, isRoleGuardDisabled } from "@/shared/utils/role";
import type { Role } from "@/shared/constants/roles";

/**
 * Server-side session guard that requires an authenticated user.
 * Optionally validates allowed roles and automatically redirects unauthorized users
 * to their respective role's dashboard.
 */
export const requireUser = cache(async (allowedRoles?: Role[]): Promise<AuthSession> => {
  const headerList = await headers();
  const cookie = headerList.get("cookie") ?? "";

  const { data: session } = await authClient.getSession({
    fetchOptions: {
      headers: {
        cookie,
      },
    },
  });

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

