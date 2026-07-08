"use client";

import type { ReactNode } from "react";

import { Button } from "@/shared/components/ui/button";
import Link from "next/link";

export function QueueActionButton({
  label,
  href,
  icon,
}: {
  label: string;
  href: string;
  icon: ReactNode;
}) {
  return (
    <Button
      asChild
      variant="ghost"
      size="icon"
      className="text-muted-foreground hover:text-foreground"
      aria-label={label}
    >
      <Link href={href}>{icon}</Link>
    </Button>
  );
}