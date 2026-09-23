import { Suspense } from "react";
import { redirect } from "next/navigation";

import { getSession } from "@/shared/lib/auth/require-user";
import { redirectByRole } from "@/shared/utils/role";

/**
 * Streams the landing redirect: resolving the session at the page top would read
 * request data in the static shell and make `/` a blocking route.
 */
async function HomeRedirect(): Promise<never> {
  const session = await getSession();
  redirect(session ? redirectByRole(session.user.role) : "/login");
}

export default function Home() {
  return (
    <Suspense fallback={null}>
      <HomeRedirect />
    </Suspense>
  );
}

