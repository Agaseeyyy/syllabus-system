"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";
import {
  CheckCircle2,
  RotateCcw,
  SendHorizonal,
  Undo2,
  BookUser,
  Hourglass,
  Bell,
  type LucideIcon,
} from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/components/ui/popover";
import { relativeTime } from "@/shared/utils/relative-time";
import { routeTree } from "@/shared/utils/role";
import { useNotificationFeed } from "@/shared/hooks/use-notification-feed";
import {
  useSyllabusDetailBase,
  useSyllabusDetailHref,
} from "@/shared/hooks/use-syllabus-detail-href";
import type { AppNotification, NotificationType } from "@/shared/types/notification";
import { cn } from "@/shared/utils/utils";

const typeConfig: Record<
  NotificationType,
  { icon: LucideIcon; iconClass: string; bgClass: string }
> = {
  SYLLABUS_SUBMITTED: {
    icon: SendHorizonal,
    iconClass: "text-chart-4",
    bgClass: "bg-chart-4/10",
  },
  SYLLABUS_APPROVED: {
    icon: CheckCircle2,
    iconClass: "text-chart-2",
    bgClass: "bg-chart-2/10",
  },
  SYLLABUS_REVISION_REQUESTED: {
    icon: RotateCcw,
    iconClass: "text-destructive",
    bgClass: "bg-destructive/10",
  },
  SYLLABUS_RETURNED: {
    icon: Undo2,
    iconClass: "text-chart-3",
    bgClass: "bg-chart-3/10",
  },
  COURSE_ASSIGNED: {
    icon: BookUser,
    iconClass: "text-chart-1",
    bgClass: "bg-chart-1/10",
  },
  // Pending/requested share the hourglass + chart-3 tint, decided ones the
  // check + the family tint of their workflow (approvals chart-2, assignments
  // chart-1, next to COURSE_ASSIGNED).
  COURSE_PENDING_APPROVAL: {
    icon: Hourglass,
    iconClass: "text-chart-3",
    bgClass: "bg-chart-3/10",
  },
  CURRICULUM_PENDING_APPROVAL: {
    icon: Hourglass,
    iconClass: "text-chart-3",
    bgClass: "bg-chart-3/10",
  },
  COURSE_APPROVED: {
    icon: CheckCircle2,
    iconClass: "text-chart-2",
    bgClass: "bg-chart-2/10",
  },
  CURRICULUM_APPROVED: {
    icon: CheckCircle2,
    iconClass: "text-chart-2",
    bgClass: "bg-chart-2/10",
  },
  ASSIGNMENT_APPROVAL_REQUESTED: {
    icon: Hourglass,
    iconClass: "text-chart-3",
    bgClass: "bg-chart-3/10",
  },
  ASSIGNMENT_REQUEST_RESOLVED: {
    icon: CheckCircle2,
    iconClass: "text-chart-1",
    bgClass: "bg-chart-1/10",
  },
};

/**
 * Which catalog page a PC-approval notification opens. A pending row is
 * reviewed by the chair on its catalog; an approved row is confirmed to its
 * creator, who sees it on the same catalog.
 */
const APPROVAL_CATALOG_ROUTE: Partial<Record<NotificationType, string>> = {
  COURSE_PENDING_APPROVAL: "courses",
  COURSE_APPROVED: "courses",
  CURRICULUM_PENDING_APPROVAL: "curricula",
  CURRICULUM_APPROVED: "curricula",
  // Assignment requests (Feature C) are decided on the courses page's pending
  // panel: an approver lands where the queue lives, the requester sees the
  // outcome next to their own open requests. COURSE_ASSIGNED stays as-is.
  ASSIGNMENT_APPROVAL_REQUESTED: "courses",
  ASSIGNMENT_REQUEST_RESOLVED: "courses",
};

function NotificationRow({
  notification,
  onOpen,
}: {
  notification: AppNotification;
  onOpen: (notification: AppNotification) => void;
}) {
  const config = typeConfig[notification.type];
  const Icon = config.icon;

  return (
    <button
      type="button"
      onClick={() => onOpen(notification)}
      className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/50"
    >
      <div
        className={cn(
          "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full",
          config.bgClass,
        )}
      >
        <Icon className={cn("size-3.5", config.iconClass)} />
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="text-sm leading-snug font-semibold text-foreground line-clamp-2">
          {notification.title}
        </p>
        {notification.body ? (
          <p className="text-xs text-muted-foreground line-clamp-2">{notification.body}</p>
        ) : null}
        <p className="text-xs text-muted-foreground">{relativeTime(notification.createdAt)}</p>
      </div>

      {!notification.readAt && (
        <span className="mt-2 size-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />
      )}
    </button>
  );
}

export function NotificationBell() {
  const router = useRouter();
  const detailBase = useSyllabusDetailBase();
  const detailHref = useSyllabusDetailHref();
  const { items, unreadCount, loading, loadingMore, hasMore, loadMore, markRead, markAllRead } =
    useNotificationFeed();

  const handleScroll = useCallback(
    (event: React.UIEvent<HTMLDivElement>) => {
      const el = event.currentTarget;
      if (!hasMore || loadingMore) return;
      if (el.scrollHeight - el.scrollTop - el.clientHeight < 48) {
        loadMore();
      }
    },
    [hasMore, loadingMore, loadMore],
  );

  const handleOpen = (notification: AppNotification) => {
    markRead(notification.id);
    if (notification.syllabusId) {
      router.push(detailHref(notification.syllabusId));
      return;
    }
    if (notification.type === "COURSE_ASSIGNED" && routeTree(detailBase) !== "dean-staff") {
      // No syllabus exists yet — send them to the wizard that starts one.
      // The dean-staff tree is review-only and has no create route.
      router.push(`${detailBase}/create-syllabus`);
      return;
    }
    const catalog = APPROVAL_CATALOG_ROUTE[notification.type];
    // The dean-staff tree has no courses/curricula routes; staff never receive
    // these types (they go to the program's PCs or the creator).
    if (catalog && routeTree(detailBase) !== "dean-staff") {
      // Pending submissions land with the Pending filter active, so the exact
      // item under review is on screen; decided events land on the plain
      // catalog, where the entity is now visible among its peers.
      const needsReviewFilter =
        notification.type === "COURSE_PENDING_APPROVAL" ||
        notification.type === "CURRICULUM_PENDING_APPROVAL";
      router.push(
        `/${routeTree(detailBase)}/${catalog}${needsReviewFilter ? "?status=PENDING" : ""}`,
      );
    }
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="quiet" size="icon" className="relative">
          <Bell className="size-4" />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground leading-none">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
          <span className="sr-only">Notifications</span>
        </Button>
      </PopoverTrigger>

      <PopoverContent align="end" className="w-80 overflow-hidden" sideOffset={8}>
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h3 className="text-sm font-semibold text-foreground">Notifications</h3>
          <span className="text-xs text-muted-foreground">
            {unreadCount > 0 ? `${unreadCount} unread` : "All caught up"}
          </span>
        </div>

        {loading ? (
          <div className="space-y-3 p-4">
            <div className="h-10 animate-pulse rounded-md bg-muted" />
            <div className="h-10 animate-pulse rounded-md bg-muted" />
            <div className="h-10 animate-pulse rounded-md bg-muted" />
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-10 text-muted-foreground">
            <Bell className="size-8 opacity-30" />
            <p className="text-sm">No notifications yet.</p>
          </div>
        ) : (
          <div className="max-h-96 divide-y divide-border overflow-y-auto" onScroll={handleScroll}>
            {items.map((notification) => (
              <NotificationRow
                key={notification.id}
                notification={notification}
                onOpen={handleOpen}
              />
            ))}
            {loadingMore ? (
              <div className="px-4 py-3">
                <div className="h-10 animate-pulse rounded-md bg-muted" />
              </div>
            ) : null}
          </div>
        )}

        <div className="border-t border-border px-4 py-2.5">
          <Button
            variant="quiet"
            className="w-full"
            disabled={unreadCount === 0}
            onClick={markAllRead}
          >
            Mark all as read
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
