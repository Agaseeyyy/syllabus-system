import { Suspense } from "react";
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

export default function LoginPage() {
  return (
    <>
      <Suspense fallback={null}>
        <SignedInRedirect />
      </Suspense>
      <LoginForm />
    </>
  );
}


