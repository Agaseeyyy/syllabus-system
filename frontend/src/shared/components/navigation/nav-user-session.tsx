"use client";

import { useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useTopLoader } from "nextjs-toploader";

import { NavUser } from "@/shared/components/navigation/nav-user";
import { ROLE_LABELS } from "@/shared/constants/roles";
import { authClient } from "@/shared/lib/auth/auth-client";

const emptySubscribe = () => () => {};

export function NavUserSession() {
  const router = useRouter();
  const loader = useTopLoader();
  const { data: session } = authClient.useSession();
  // Renders the empty state until after hydration, because better-auth may
  // return a cached session synchronously on the client only.
  const isMounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const role = isMounted ? session?.user.role : undefined;
  const user = {
    name: isMounted ? (session?.user.name ?? "") : "",
    email: isMounted ? (session?.user.email ?? "") : "",
    avatar: isMounted ? (session?.user.image ?? "") : "",
    role: role ? ROLE_LABELS[role] : "",
  };

  async function handleLogout() {
    await authClient.signOut();
    loader.start();
    router.refresh();
    loader.done();
  }

  return <NavUser user={user} logout={handleLogout} />;
}
