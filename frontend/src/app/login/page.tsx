import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";

import { LoginForm } from "@/modules/auth/components/login-form";
import { getSession } from "@/shared/lib/auth/require-user";
import { redirectByRole } from "@/shared/utils/role";

/**
 * Streams the already-signed-in bounce so the form stays in the static shell.
 * Resolving the session at the page top reads request data there, which makes
 * `/login` a blocking route, and the empty fallback keeps anonymous visitors from
 * waiting on it.
 */
async function SignedInRedirect() {
  const session = await getSession();
  if (session) {
    redirect(redirectByRole(session.user.role));
  }
  return null;
}

/**
 * Reads the dev-login flag on the server at request time and passes it down
 * as a prop, so SSR HTML and hydration always agree (no button flash).
 * `connection()` opts this into the dynamic hole; reading env in the static
 * shell would bake the build-time value instead.
 */
async function LoginFormGate() {
  await connection();
  const devLoginEnabled =
    process.env.NEXT_PUBLIC_ENABLE_DEV_LOGIN === "true" || process.env.NODE_ENV === "development";
  return <LoginForm devLoginEnabled={devLoginEnabled} />;
}

export default function LoginPage() {
  return (
    <>
      <Suspense fallback={null}>
        <SignedInRedirect />
      </Suspense>
      <Suspense fallback={null}>
        <LoginFormGate />
      </Suspense>
    </>
  );
}


