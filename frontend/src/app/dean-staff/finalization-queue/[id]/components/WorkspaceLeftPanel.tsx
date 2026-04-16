"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { PrinterIcon, XCircleIcon } from "lucide-react";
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
    id: "margins",
    label: "ISO Standard Margins",
    description: 'Left: 1.5", Top/Bottom/Right: 1.0"',
  },
  {
    id: "font",
    label: "Font Consistency",
    description: "Arial 11pt body text, Arial 12pt bold headings",
  },
  {
    id: "signatory",
    label: "Signatory Alignment",
    description: "Verify spacing for Faculty, Chair, and Dean",
  },
  {
    id: "metadata",
    label: "Metadata Verification",
    description: "Header Control No. and Effective Date",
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
  onRejectReasonChange,
}: PanelContentProps) {
  return (
    <>
      <SidebarHeader className="gap-3 border-b border-border p-4">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild size="sm" className="-ml-2 w-fit">
              <Link href="/dean-staff/finalization-queue">
                <ArrowLeftIcon />
                <span>Workspace</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <p className="text-xs text-muted-foreground leading-snug">
          CS 302 — AI Ethics &amp; Society
        </p>
      </SidebarHeader>

      <SidebarContent className="overflow-y-auto">
        <SidebarGroup className="p-4">
          <SidebarGroupContent className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <p className="mb-1 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                Formatting Checklist
              </p>
              {CHECKLIST_ITEMS.map((item) => (
                <div
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  className="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-card p-3 transition-colors hover:border-primary/40"
                  onClick={() => onToggleItem(item.id)}
                  onKeyDown={(e) => e.key === "Enter" && onToggleItem(item.id)}
                >
                  <Checkbox
                    id={item.id}
                    checked={checkedItems.includes(item.id)}
                    onCheckedChange={() => onToggleItem(item.id)}
                    className="mt-0.5 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  />
                  <div className="min-w-0">
                    <label
                      htmlFor={item.id}
                      className="cursor-pointer text-sm font-medium leading-none text-foreground"
                    >
                      {item.label}
                    </label>
                    <p className="mt-1 text-xs leading-snug text-muted-foreground">
                      {item.description}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <SidebarSeparator className="mx-0" />

            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                  Signatures
                </p>
                <Badge
                  variant="outline"
                  className="rounded-full border-chart-2/30 bg-chart-2/10 px-2 py-0.5 text-[10px] font-semibold text-chart-2"
                >
                  Ready to sign
                </Badge>
              </div>
              <div className="flex items-center gap-2">
                <Avatar className="size-8 shrink-0">
                  <AvatarFallback className="bg-muted text-xs font-semibold text-muted-foreground">
                    RA
                  </AvatarFallback>
                </Avatar>
                <div className="flex size-8 shrink-0 items-center justify-center rounded-full border-2 border-dashed border-border">
                  <span className="text-[10px] font-bold text-muted-foreground">
                    +2
                  </span>
                </div>
              </div>
            </div>

            <SidebarSeparator className="mx-0" />

            <div className="flex flex-col gap-2">
              <Button className="w-full gap-2 font-semibold">
                <PrinterIcon className="size-4" />
                Finalized &amp; Print Syllabus
              </Button>
              <p className="text-center text-xs leading-relaxed text-muted-foreground">
                Applies &quot;CONTROLLED COPY&quot; watermarks, locks editing,
                and records ISO release date.
              </p>
            </div>

            <SidebarSeparator className="mx-0" />

            <div className="flex flex-col gap-3">
              <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                Return to Finalization Queue
              </p>
              <Textarea
                value={rejectReason}
                onChange={(e) => onRejectReasonChange(e.target.value)}
                placeholder="Detailed reason for rejection..."
                className="min-h-20 resize-none text-sm"
              />
              <Button
                variant="destructive"
                className="w-full gap-2 font-semibold"
                disabled={!rejectReason.trim()}
              >
                <XCircleIcon className="size-4" />
                Reject &amp; Return
              </Button>
            </div>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarSeparator />

      <SidebarFooter className="border-t border-border p-4">
        <div className="text-xs text-muted-foreground">
          Final document control workspace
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
