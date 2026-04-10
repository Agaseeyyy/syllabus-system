"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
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
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary transition-all"
            style={{
              width: `${(checkedCount / CHECKLIST_ITEMS.length) * 100}%`,
            }}
          />
        </div>
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-3 px-4 py-4">
          {CHECKLIST_ITEMS.map((item) => (
            <div
              key={item.id}
              role="button"
              tabIndex={0}
              className={cn(
                "cursor-pointer rounded-xl border p-4 transition-colors",
                checkedItems.includes(item.id)
                  ? "border-sidebar-border bg-card"
                  : "border-sidebar-border bg-card/70 hover:border-primary/30",
              )}
              onClick={() => onToggleItem(item.id)}
              onKeyDown={(e) => e.key === "Enter" && onToggleItem(item.id)}
            >
              <div className="flex items-start gap-3">
                <div className="mt-0.5 shrink-0">
                  {checkedItems.includes(item.id) ? (
                    <CheckCircle2Icon className="text-chart-2" />
                  ) : (
                    <CircleIcon className="text-muted-foreground" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-sm font-semibold text-foreground">
                      {item.label}
                    </p>
                    {item.badge ? (
                      <Badge
                        variant="outline"
                        className="border-primary/30 bg-primary/10 text-primary"
                      >
                        {item.badge}
                      </Badge>
                    ) : null}
                  </div>
                  <p className="mt-1 text-xs leading-snug text-muted-foreground">
                    {item.description}
                  </p>
                  {item.action ? (
                    <Button variant="secondary" className="mt-3 w-full">
                      <LightbulbIcon data-icon="inline-start" />
                      {item.action}
                    </Button>
                  ) : null}
                </div>
              </div>
            </div>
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
