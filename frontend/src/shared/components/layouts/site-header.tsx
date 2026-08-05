"use client";

import { useEffect, useState } from "react";
import { Bell, Search } from "lucide-react";
import {
  FilePlus,
  FileEdit,
  SendHorizonal,
  CheckCircle2,
  RotateCcw,
  Download,
  type LucideIcon,
} from "lucide-react";
import { API_BASE_URL } from "@/shared/lib/config/constants";
import { Separator } from "@/shared/components/ui/separator";
import { SidebarTrigger } from "@/shared/components/ui/sidebar";
import { StatusBadge } from "@/shared/components/data-display/status-badge";
import { Button } from "@/shared/components/ui/button";
import { ThemeToggle } from "@/shared/components/theme/theme-toggle";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/shared/components/ui/input-group";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/components/ui/popover";
import { headerConfig } from "@/shared/constants/header-config";
import { RECENT_ACTIVITIES, activityConfig } from "@/shared/types/activity";
import { usePathname } from "next/navigation";
import { cn } from "@/shared/utils/utils";
import type { RecentActivity } from "@/shared/types/activity";
import { Status, StatusIndicator, StatusLabel } from "../ui/status";

// ─── Icon map ─────────────────────────────────────────────────────────────────

const iconMap: Record<string, LucideIcon> = {
  FilePlus,
  FileEdit,
  SendHorizonal,
  CheckCircle2,
  RotateCcw,
  Download,
};

// ─── Activity Row ─────────────────────────────────────────────────────────────

function ActivityRow({ activity }: { activity: RecentActivity }) {
  const config = activityConfig[activity.action];
  const Icon = iconMap[config.iconName];

  return (
    <div className="flex items-start gap-3 px-4 py-3 hover:bg-accent/50 transition-colors">
      {/* Icon bubble */}
      <div
        className={cn(
          "flex size-8 shrink-0 items-center justify-center rounded-full mt-0.5",
          config.bgClass,
        )}
      >
        <Icon className={cn("size-3.5", config.iconClass)} />
      </div>

      {/* Content */}
      <div className="flex flex-1 flex-col gap-0.5 min-w-0">
        <p className="text-sm leading-snug">
          <span className="font-semibold text-foreground">
            {activity.actor}
          </span>{" "}
          <span className="text-muted-foreground">
            {config.label.toLowerCase()}
          </span>
        </p>
        <p className="text-xs text-foreground font-medium truncate">
          {activity.courseCode} · {activity.courseTitle}
        </p>
        <p className="text-xs text-muted-foreground">{activity.timestamp}</p>
      </div>
    </div>
  );
}

// ─── SiteHeader ───────────────────────────────────────────────────────────────

export function SiteHeader() {
  const pathname = usePathname();
  const pageHeader = headerConfig[pathname];
  const pageTitle = pageHeader?.title;
  const pageDescription = pageHeader?.description;
  const searchPlaceholder = pageHeader?.searchPlaceholder;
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

  const unreadCount = RECENT_ACTIVITIES.length;

  return (
    <header className="sticky top-0 z-50 bg-background flex h-12 h-(--header-height) shrink-0 items-center gap-2 border-b transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-(--header-height) py-8">
      <div className="flex w-full items-center gap-1 px-4 lg:gap-2 lg:px-6">
        <SidebarTrigger className="-ml-1 text-primary!" />
        <Separator orientation="vertical" className="mx-2" />

        {/* Page title + description */}
        <div>
          <h1 className="font-bold dark:text-foreground line-clamp-1 fluid-lg">
            {pageTitle}
          </h1>
          <p className="text-sm text-muted-foreground line-clamp-1 max-md:text-xs">
            {pageDescription}
          </p>
        </div>

        {/* Right side actions */}
        <div className="ml-auto flex items-center gap-2">
          {searchPlaceholder ? (
            <InputGroup className="hidden h-8 w-[min(24rem,36vw)] border-border/70 bg-card/70 shadow-xs lg:flex">
              <InputGroupAddon align="inline-start">
                <InputGroupText>
                  <Search />
                </InputGroupText>
              </InputGroupAddon>
              <InputGroupInput
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
              />
            </InputGroup>
          ) : null}

          {showSystemStatus ? (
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
          ) : null}

          <ThemeToggle />

          {/* Activity bell popover */}
          {/*<Popover>*/}
          {/*<PopoverTrigger asChild>
              <Button
                variant={searchPlaceholder ? "outline" : "ghost"}
                size="icon"
                className={cn(
                  "relative text-muted-foreground hover:text-foreground",
                  searchPlaceholder &&
                    "border-border/70 bg-card/70 hover:bg-accent",
                )}
              >
                <Bell className="size-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground leading-none">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
                <span className="sr-only">Recent Activity</span>
              </Button>
            </PopoverTrigger>*/}

          {/*<PopoverContent
              align="end"
              className="w-80 p-0 overflow-hidden"
              sideOffset={8}
            >*/}
          {/* Popover header */}
          {/*<div className="flex items-center justify-between px-4 py-3 border-b border-border">
                <h3 className="font-semibold text-sm text-foreground">
                  Recent Activity
                </h3>
                <span className="text-xs text-muted-foreground">
                  {unreadCount} events
                </span>
              </div>*/}

          {/* Activity list */}
          {/*{RECENT_ACTIVITIES.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-10 gap-2 text-muted-foreground">
                  <Bell className="size-8 opacity-30" />
                  <p className="text-sm">No recent activity.</p>
                </div>
              ) : (
                <div className="divide-y divide-border max-h-96 overflow-y-auto">
                  {RECENT_ACTIVITIES.map((activity) => (
                    <ActivityRow key={activity.id} activity={activity} />
                  ))}
                </div>
              )}*/}

          {/* Popover footer */}
          {/*<div className="border-t border-border px-4 py-2.5">
                <Button
                  variant="ghost"
                  className="w-full text-xs text-muted-foreground hover:text-foreground"
                >
                  View all activity
                </Button>
              </div>
            </PopoverContent>
          </Popover>*/}
        </div>
      </div>
    </header>
  );
}
