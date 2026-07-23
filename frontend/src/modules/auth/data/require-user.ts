import { cache } from "react";
import { redirect } from "next/navigation";

import { getSession } from "@/modules/auth/data/get-session";
import type { AuthSession } from "@/modules/auth/types";

export const requireUser = cache(async (): Promise<AuthSession> => {
  const session = await getSession();

  if (!session) {
    redirect("/login");
  }

  return session;
});
