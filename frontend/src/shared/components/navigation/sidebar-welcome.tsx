"use client";

import { useSyncExternalStore } from "react";

import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";
import { authClient } from "@/shared/lib/auth/auth-client";

const emptySubscribe = () => () => {};

export function SidebarWelcome() {
  const { data: session } = authClient.useSession();
  // Empty until after hydration so the shimmer skeleton renders immediately.
  const isMounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const firstName = isMounted
    ? (session?.user.name?.trim().split(/\s+/)[0] ?? "")
    : "";

  return (
    <PhantomSkeleton loading={!firstName}>
      Welcome, <span className="text-primary">{firstName}</span>
    </PhantomSkeleton>
  );
}
