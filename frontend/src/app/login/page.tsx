import { Suspense } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { LoginForm } from "@/modules/auth/components/login-form";
import { authClient } from "@/shared/lib/auth/auth-client";
import { redirectByRole } from "@/shared/utils/role";

// @next-codemod-ignore Cache Components adoption: this segment temporarily allows blocking.
// Remove this opt-out after verifying the segment passes validation without it.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export default async function LoginPage() {
  const headerList = await headers();
  const cookie = headerList.get("cookie") ?? "";

  const { data: session } = await authClient.getSession({
    fetchOptions: {
      headers: {
        cookie,
      },
    },
  });

  if (session) {
    redirect(redirectByRole(session.user.role));
  }

  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}


