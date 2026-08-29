import { Suspense } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { LoginForm } from "@/modules/auth/components/login-form";
import { authClient } from "@/shared/lib/auth/auth-client";
import { redirectByRole } from "@/shared/utils/role";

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


