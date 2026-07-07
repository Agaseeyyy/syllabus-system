"use client";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Checkbox } from "@/shared/components/ui/checkbox";
import { Textarea } from "@/shared/components/ui/textarea";
import { PersonAvatar } from "@/shared/components/branding/person-avatar";
import { SelectableCard } from "@/shared/components/branding/selectable-card";
import {
  ArrowLeftIcon,
  PrinterIcon,
  XCircleIcon,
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

export const DEAN_STAFF_CHECKLIST: WorkspaceChecklistItem[] = [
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

export function DeanStaffWorkspacePanelContent({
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
              {DEAN_STAFF_CHECKLIST.map((item) => (
                <SelectableCard
                  key={item.id}
                  active={checkedItems.includes(item.id)}
                  title={item.label}
                  description={item.description}
                  className="border-border bg-card hover:border-primary/40"
                  indicator={
                    <Checkbox
                      id={item.id}
                      checked={checkedItems.includes(item.id)}
                      onCheckedChange={() => onToggleItem(item.id)}
                      className="mt-0.5 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    />
                  }
                  onSelect={() => onToggleItem(item.id)}
                />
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
                <PersonAvatar
                  initials="RA"
                  className="size-8 shrink-0"
                  fallbackClassName="bg-muted text-muted-foreground"
                />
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
