"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { SelectableCard } from "@/components/selectable-card";
import { CheckCircle2Icon, CircleIcon, LightbulbIcon } from "lucide-react";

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
    description: "Course code, title, and prerequisites are valid against curriculum map.",
  },
  {
    id: "outcomes",
    label: "Learning Outcomes",
    description: "3 outcomes flagged for revision. Taxonomy levels may be too low for 3rd year.",
    action: "Review Suggestions",
    badge: "AI CHECK",
  },
  {
    id: "curriculum",
    label: "Curriculum Matrix",
    description: "Alignment between outcomes and assessment methods is consistent.",
  },
  {
    id: "references",
    label: "References",
    description: "Bibliography includes at least 3 sources from the last 5 years.",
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
    <div className="flex h-full min-w-0 flex-1 flex-col bg-sidebar">
      <div className="sticky top-0 border-b border-sidebar-border bg-sidebar px-4 py-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-base font-semibold text-foreground">Requirements</p>
          </div>
          <p className="text-xs font-medium text-muted-foreground">
            {checkedCount}/{CHECKLIST_ITEMS.length} Checked
          </p>
        </div>
        <Progress
          value={(checkedCount / CHECKLIST_ITEMS.length) * 100}
          className="h-1.5"
        />
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-3 px-4 py-4">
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
                  ? "border-sidebar-border bg-card"
                  : "border-sidebar-border bg-card/70 hover:border-primary/30"
              }
              onSelect={() => onToggleItem(item.id)}
            >
            </SelectableCard>
          ))}
        </div>
      </ScrollArea>

      <div className="sticky bottom-0 mt-auto border-t border-sidebar-border bg-sidebar px-4 py-4">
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
      </div>
    </div>
  );
}

// ─── Desktop aside — hidden on mobile ────────────────────────────────────────

export function WorkspaceLeftPanel(props: PanelContentProps) {
  return (
    <aside className="hidden h-full w-80 shrink-0 flex-col border-r border-border/70 bg-sidebar md:flex">
      <WorkspacePanelContent {...props} />
    </aside>
  );
}
