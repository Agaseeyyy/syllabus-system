import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { authClient } from "@/shared/lib/auth/auth-client";
import { redirectByRole } from "@/shared/utils/role";

export default async function Home() {
  const { data: session } = await authClient.getSession({
    fetchOptions: {
      headers: await headers(),
    },
  });

  if (session) {
    redirect(redirectByRole(session.user.role));
  }

  redirect("/login");
}

