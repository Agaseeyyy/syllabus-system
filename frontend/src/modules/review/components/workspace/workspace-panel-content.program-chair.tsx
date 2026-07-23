"use client";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Progress } from "@/shared/components/ui/progress";
import { Avatar, AvatarFallback } from "@/shared/components/ui/avatar";
import { SelectableCard } from "@/shared/components/branding/selectable-card";
import {
  ArrowLeftIcon,
  CheckCircle2Icon,
  CircleIcon,
  LightbulbIcon,
  PencilIcon,
} from "lucide-react";
import Link from "next/link";
import {
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarSeparator,
} from "@/shared/components/ui/sidebar";

import { PROGRAM_CHAIR_CHECKLIST } from "@/modules/review/lib/constants";
import { ActivityFeed } from "@/modules/syllabus/components/approval/activity-feed";

import {
  type PanelContentProps,
  type WorkspaceChecklistItem,
} from "@/modules/review/types/workspace";

const STATUS_LABEL: Record<string, string> = {
  PENDING: "Pending Review",
  DRAFT: "Draft",
  REVISION: "Under Revision",
  APPROVED: "Approved",
};

export function ProgramChairWorkspacePanelContent({
  checkedItems,
  rejectReason,
  onToggleItem,
  id,
  status,
  sections,
  openSectionPaths,
  onComment,
}: PanelContentProps) {
  const checkedCount = checkedItems.length;

  return (
    <>
      <SidebarHeader className="gap-3 border-b border-border p-4">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild size="sm" className="-ml-2 w-fit">
              <Link href="/program-chair/review-queue">
                <ArrowLeftIcon />
                <span>Workspace</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <div className="mb-4 flex items-center justify-between gap-3">
          <p className="text-base font-semibold text-foreground">Requirements</p>
          <p className="text-xs font-medium text-muted-foreground">
            {checkedCount}/{PROGRAM_CHAIR_CHECKLIST.length} Checked
          </p>
        </div>
        <Progress
          value={(checkedCount / PROGRAM_CHAIR_CHECKLIST.length) * 100}
          className="h-1.5"
        />
      </SidebarHeader>

      <SidebarContent className="overflow-y-auto">
        <SidebarGroup className="p-4">
          <SidebarGroupContent className="flex flex-col gap-3">
            {PROGRAM_CHAIR_CHECKLIST.map((item) => (
              <SelectableCard
                key={item.id}
                active={checkedItems.includes(item.id)}
                title={item.label}
                description={item.description}
                indicator={
                  checkedItems.includes(item.id) ? (
                    <CheckCircle2Icon className="text-chart-2" />
                  ) : (
                    <CircleIcon className="text-muted-foreground" />
                  )
                }
                badge={
                  item.badge ? (
                    <Badge
                      variant="outline"
                      className="border-primary/30 bg-primary/10 text-primary"
                    >
                      {item.badge}
                    </Badge>
                  ) : undefined
                }
                action={
                  item.action ? (
                    <Button variant="secondary" className="w-full">
                      <LightbulbIcon data-icon="inline-start" />
                      {item.action}
                    </Button>
                  ) : undefined
                }
                className={
                  checkedItems.includes(item.id)
                    ? "border-border bg-card"
                    : "border-border bg-card/70 hover:border-primary/30"
                }
                onSelect={() => onToggleItem(item.id)}
              />
            ))}
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      {sections?.length ? (
        <SidebarGroup className="p-4">
          <SidebarGroupContent className="flex flex-col gap-2">
            <p className="text-sm font-semibold text-foreground">
              Review Sections
            </p>
            <p className="text-xs text-muted-foreground">
              Open a section to attach a revision comment.
            </p>
            <div className="flex flex-col gap-1.5">
              {sections.map((section) => {
                const hasOpen = openSectionPaths?.has(section.id);
                return (
                  <div
                    key={section.id}
                    className="flex items-center justify-between gap-2 rounded-md border border-border bg-card px-3 py-2"
                  >
                    <span className="min-w-0 truncate text-sm text-foreground">
                      {section.label}
                    </span>
                    <div className="flex items-center gap-2">
                      {hasOpen ? (
                        <Badge
                          variant="outline"
                          className="border-chart-3/30 bg-chart-3/10 text-chart-3"
                        >
                          Open comment
                        </Badge>
                      ) : null}
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => onComment?.(section.id)}
                        disabled={!onComment}
                      >
                        <PencilIcon data-icon="inline-start" />
                        Comment
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </SidebarGroupContent>
        </SidebarGroup>
      ) : null}

      <SidebarSeparator />

      <SidebarGroup className="p-4">
        <SidebarGroupContent className="flex flex-col gap-2">
          <p className="text-sm font-semibold text-foreground">
            Activity
          </p>
          {status ? (
            <p className="text-xs text-muted-foreground">
              Current status:{" "}
              <span className="font-medium text-foreground">
                {STATUS_LABEL[status] ?? status}
              </span>
            </p>
          ) : null}
          {id ? <ActivityFeed id={id} /> : null}
        </SidebarGroupContent>
      </SidebarGroup>

      <SidebarSeparator />

      <SidebarFooter className="border-t border-border p-4">
        <div className="flex items-center gap-3">
          <Avatar className="size-9">
            <AvatarFallback className="bg-muted text-xs font-semibold text-muted-foreground">
              SL
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground">Review Status</p>
            <p className="truncate text-xs text-muted-foreground">
              {rejectReason.trim()
                ? rejectReason
                : "Action required on Outcomes & References"}
            </p>
          </div>
        </div>
      </SidebarFooter>
    </>
  );
}
