"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { SelectableCard } from "@/components/selectable-card";
import { CheckCircle2Icon, CircleIcon, LightbulbIcon } from "lucide-react";
import Link from "next/link";
import { ArrowLeftIcon } from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarSeparator,
} from "@/components/ui/sidebar";

// ─── Data ─────────────────────────────────────────────────────────────────────

export const CHECKLIST_ITEMS = [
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

// ─── Props ────────────────────────────────────────────────────────────────────

interface PanelContentProps {
  checkedItems: string[];
  rejectReason: string;
  onToggleItem: (id: string) => void;
  onRejectReasonChange: (value: string) => void;
}

// ─── Shared inner content (used by both desktop aside and mobile Sheet) ───────

export function WorkspacePanelContent({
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
          <div>
            <p className="text-base font-semibold text-foreground">
              Requirements
            </p>
          </div>
          <p className="text-xs font-medium text-muted-foreground">
            {checkedCount}/{CHECKLIST_ITEMS.length} Checked
          </p>
        </div>
        <Progress
          value={(checkedCount / CHECKLIST_ITEMS.length) * 100}
          className="h-1.5"
        />
      </SidebarHeader>

      <SidebarContent className="overflow-y-auto">
        <SidebarGroup className="p-4">
          <SidebarGroupContent className="flex flex-col gap-3">
            {CHECKLIST_ITEMS.map((item) => (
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
              ></SelectableCard>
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
            <p className="text-sm font-semibold text-foreground">
              Review Status
            </p>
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

// ─── Desktop aside — hidden on mobile ────────────────────────────────────────

export function WorkspaceLeftPanel(props: PanelContentProps) {
  return (
    <Sidebar
      collapsible="none"
      className="hidden h-full shrink-0 border-r border-border bg-sidebar md:flex"
      style={
        {
          "--sidebar-width": "20rem",
        } as React.CSSProperties
      }
    >
      <WorkspacePanelContent {...props} />
    </Sidebar>
  );
}
