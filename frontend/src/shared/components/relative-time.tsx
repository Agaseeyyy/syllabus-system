"use client";

import { useSyncExternalStore } from "react";

import { relativeTime } from "@/shared/utils/relative-time";

const emptySubscribe = () => () => {};

// relativeTime() reads Date.now(), so a server-rendered value never matches
// the client's hydration render. Until the client takes over, show a fixed
// UTC date derived only from the timestamp — byte-identical on both sides —
// then swap in the relative form.
function fallbackDate(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(iso));
}

export function RelativeTime({ date }: { date: string }) {
  const isMounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  return <>{isMounted ? relativeTime(date) : fallbackDate(date)}</>;
}
