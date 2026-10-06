"use client";

import { useEffect, useState, type ReactNode } from "react";
import { CalendarClock } from "lucide-react";

import { API_BASE_URL } from "@/shared/lib/api";
import { Badge } from "@/shared/components/ui/badge";

/**
 * Header badge showing the syllabus submission deadline: calendar icon plus
 * the date only; the full date and its meaning live in the tooltip. While a
 * deadline is configured it takes the place of `fallback` (the System Online
 * indicator); with none configured the fallback stays, so the health signal
 * is only ever hidden, never lost.
 */
export function DeadlineBadge({ fallback }: { fallback: ReactNode }) {
  const [deadline, setDeadline] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_BASE_URL}/v1/settings`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((settings) => {
        if (!cancelled) {
          setDeadline(settings?.syllabusDeadlineAt ?? null);
          setLoaded(true);
        }
      })
      .catch(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!loaded || !deadline) return <>{fallback}</>;

  const closed = new Date(deadline).getTime() <= Date.now();
  const shortDate = new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
  }).format(new Date(deadline));
  const fullDate = new Intl.DateTimeFormat("en-US", {
    dateStyle: "long",
    timeStyle: "short",
  }).format(new Date(deadline));

  return (
    <Badge
      variant={closed ? "destructive" : "outline"}
      title={
        closed
          ? `Syllabus submission closed on ${fullDate}.`
          : `Syllabus submission closes on ${fullDate}.`
      }
    >
      <CalendarClock className="size-3 shrink-0" aria-hidden />
      {shortDate}
    </Badge>
  );
}
