import { createAuthClient } from "better-auth/react";
import { inferAdditionalFields } from "better-auth/client/plugins";
import { redirectByRole, hasRole } from "@/shared/utils/role";
import type { Role } from "@/shared/constants/roles";

export const authClient = createAuthClient({
  baseURL:
    typeof window !== "undefined"
      ? window.location.origin
      : (process.env.NEXT_PUBLIC_API_URL || undefined),
  plugins: [
    // Mirrors backend/src/shared/lib/auth.mjs so $Infer.Session types role.
    inferAdditionalFields({
      user: {
        role: { type: ["INSTRUCTOR", "STAFF", "PC", "ADMIN"] },
      },
    }),
  ],
});

export type AuthSession = typeof authClient.$Infer.Session;
export { redirectByRole, hasRole };
export type { Role };
