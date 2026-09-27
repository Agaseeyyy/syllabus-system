"use client";

import { useCallback } from "react";

import { Sidebar, SidebarContent } from "@/shared/components/ui/sidebar";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { Avatar, AvatarFallback, AvatarImage } from "@/shared/components/ui/avatar";
import { InstructorRevisionComments } from "./instructor-revision-comments";
import type { ActivityLog } from "@/shared/types/approval";

function useJumpToComment() {
  return useCallback((commentId: string) => {
    const el = document.getElementById(`comment-${commentId}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.remove("comment-highlight-flash");
    void el.offsetWidth;
    el.classList.add("comment-highlight-flash");
    window.setTimeout(
      () => el.classList.remove("comment-highlight-flash"),
      1400,
    );
  }, []);
}

function RevisionBanner({ rejection }: { rejection: ActivityLog }) {
  return (
    <div className="flex items-start gap-2 border-l-2 border-chart-3/40 pl-2">
      {rejection.actor?.image ? (
        <Avatar size="sm" className="mt-0.5">
          <AvatarImage
            src={rejection.actor.image}
            alt={rejection.actor.name ?? ""}
          />
          <AvatarFallback>
            {(rejection.actor.name ?? "?").slice(0, 2)}
          </AvatarFallback>
        </Avatar>
      ) : null}
      <div className="min-w-0">
        <p className="text-xs font-medium text-foreground">
          {rejection.actor?.name ?? "Someone"} returned this for revision
        </p>
        {rejection.note ? (
          <p className="mt-0.5 text-xs text-foreground/90">{rejection.note}</p>
        ) : null}
      </div>
    </div>
  );
}

export interface InstructorRevisionPanelProps {
  id?: string;
  status?: string;
  activity?: ActivityLog[];
  courseCode?: string;
  courseTitle?: string;
}

export function InstructorRevisionPanelContent({
  id,
  status,
  activity,
  courseCode,
  courseTitle,
}: InstructorRevisionPanelProps) {
  const onJumpToComment = useJumpToComment();
  const logs = activity ?? [];
  const latestRejection =
    status === "REVISION"
      ? [...logs]
          .filter((log) => log.action === "REJECTED")
          .sort(
            (a, b) =>
              new Date(b.createdAt).getTime() -
              new Date(a.createdAt).getTime(),
          )[0]
      : undefined;

  return (
    <div className="flex flex-col gap-3 p-3">
      {courseTitle ? (
        <div className="min-w-0 sm:hidden">
          <p className="truncate text-sm font-semibold text-foreground">
            {courseTitle}
          </p>
          {courseCode ? (
            <p className="truncate text-xs text-muted-foreground">{courseCode}</p>
          ) : null}
        </div>
      ) : null}
      {latestRejection ? <RevisionBanner rejection={latestRejection} /> : null}
      <p className="text-sm font-semibold text-foreground">
        Revision Comments
      </p>
      <InstructorRevisionComments
        id={id ?? ""}
        status={status}
        canResolve={false}
        initialComments={logs}
        onJumpToComment={onJumpToComment}
      />
    </div>
  );
}

export function InstructorRevisionPanel(props: InstructorRevisionPanelProps) {
  return (
    <Sidebar
      collapsible="none"
      className="hidden h-full shrink-0 lg:flex"
      style={{ "--sidebar-width": "20rem" } as React.CSSProperties}
    >
      <SidebarContent className="overflow-hidden">
        <ScrollArea className="min-h-0 flex-1">
          <InstructorRevisionPanelContent {...props} />
        </ScrollArea>
      </SidebarContent>
    </Sidebar>
  );
}
