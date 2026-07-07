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

import {
  type PanelContentProps,
  type WorkspaceChecklistItem,
} from "@/modules/review/types/workspace";

export const PROGRAM_CHAIR_CHECKLIST: WorkspaceChecklistItem[] = [
  {
    id: "institutional",
    label: "Institutional Information",
    description:
      "Vision, Mission, and Core Values match current academic year standards.",
  },
  {
    id: "course",
    label: "Course Information",
    description:
      "Course code, title, and prerequisites are valid against curriculum map.",
  },
  {
    id: "outcomes",
    label: "Learning Outcomes",
    description:
      "3 outcomes flagged for revision. Taxonomy levels may be too low for 3rd year.",
    action: "Review Suggestions",
    badge: "AI CHECK",
  },
  {
    id: "curriculum",
    label: "Curriculum Matrix",
    description:
      "Alignment between outcomes and assessment methods is consistent.",
  },
  {
    id: "references",
    label: "References",
    description:
      "Bibliography includes at least 3 sources from the last 5 years.",
  },
  {
    id: "grading",
    label: "Grading System",
    description: "Pending verification of percentage breakdown.",
  },
];

export function ProgramChairWorkspacePanelContent({
  checkedItems,
  rejectReason,
  onToggleItem,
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
