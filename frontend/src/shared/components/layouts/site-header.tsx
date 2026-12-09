"use client";

import { useEffect, useState } from "react";
import { API_BASE_URL } from "@/shared/lib/api";
import { Separator } from "@/shared/components/ui/separator";
import { SidebarTrigger } from "@/shared/components/ui/sidebar";
import { ThemeToggle } from "@/shared/components/theme/theme-toggle";
import { NotificationBell } from "@/shared/components/notifications/notification-bell";
import { DeadlineBadge } from "@/shared/components/deadline-badge";
import { headerConfig } from "@/shared/constants/header-config";
import { usePathname } from "next/navigation";
import { Status, StatusIndicator, StatusLabel } from "../ui/status";

// ─── SiteHeader ───────────────────────────────────────────────────────────────

export function SiteHeader({
  titleAs = "h1",
}: {
  /**
   * A page that renders its own h1 passes "p" here so the document keeps a
   * single h1 instead of two competing page titles.
   */
  titleAs?: "h1" | "p";
}) {
  const pathname = usePathname();
  const pageHeader = headerConfig[pathname];
  const pageTitle = pageHeader?.title;
  const pageDescription = pageHeader?.description;
  const showSystemStatus = pageHeader?.showSystemStatus ?? true;

  const [systemOnline, setSystemOnline] = useState<boolean | null>(null);

  useEffect(() => {
    if (!showSystemStatus) return;
    let cancelled = false;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    fetch(`${API_BASE_URL}/v1/book-lookup/healthz`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then((res) => {
        if (!cancelled) setSystemOnline(res.ok);
      })
      .catch(() => {
        if (!cancelled) setSystemOnline(false);
      })
      .finally(() => clearTimeout(timeout));

    return () => {
      cancelled = true;
      controller.abort();
      clearTimeout(timeout);
    };
  }, [showSystemStatus]);

  return (
    <header className="sticky top-0 z-50 bg-background flex h-12 h-(--header-height) shrink-0 items-center gap-2 border-b transition-size ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-(--header-height) py-8">
      <div className="flex w-full items-center gap-1 px-4 lg:gap-2 lg:px-6">
        <SidebarTrigger className="-ml-1" />
        <Separator orientation="vertical" className="mx-2" />

        {/* Page title + description */}
        <div>
          {titleAs === "h1" ? (
            <h1 className="font-bold dark:text-foreground line-clamp-1 fluid-lg">
              {pageTitle}
            </h1>
          ) : (
            <p className="font-bold dark:text-foreground line-clamp-1 fluid-lg">{pageTitle}</p>
          )}
          <p className="text-sm text-muted-foreground line-clamp-1 max-md:text-xs">
            {pageDescription}
          </p>
        </div>

        {/* Right side actions */}
        <div className="ml-auto flex items-center gap-2">
          <DeadlineBadge
            fallback={
              showSystemStatus ? (
                systemOnline === null ? (
                  <Status variant="default">
                    <StatusIndicator />
                    <StatusLabel>Checking…</StatusLabel>
                  </Status>
                ) : systemOnline ? (
                  <Status variant="success">
                    <StatusIndicator />
                    <StatusLabel>System Online</StatusLabel>
                  </Status>
                ) : (
                  <Status variant="error">
                    <StatusIndicator />
                    <StatusLabel>System Offline</StatusLabel>
                  </Status>
                )
              ) : null
            }
          />

          <ThemeToggle />

          <NotificationBell />
        </div>
      </div>
    </header>
  );
}
