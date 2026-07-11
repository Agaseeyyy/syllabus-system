import { authClient } from "@/modules/auth/lib/auth-client";
import { AuthSession } from "@/modules/auth/types";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

export const requireUser = cache(async (): Promise<AuthSession> => {
  const { data: session } = await authClient.getSession({
    fetchOptions: {
      headers: await headers(),
    },
  });

  // if (!session) {
  //   redirect("/login");
  // }

  return session as AuthSession;
});
