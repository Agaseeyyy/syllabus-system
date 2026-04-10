"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { PrinterIcon, XCircleIcon } from "lucide-react";
import Link from "next/link";
import { ArrowLeftIcon } from "lucide-react";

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
    <div className="flex flex-1 flex-col overflow-y-auto min-w-0 h-full">
      {/* Header */}
      <div className="px-4 py-4 border-b border-border shrink-0">
        <Button
          variant="ghost"
          size="sm"
          className="gap-1.5 -ml-2 text-muted-foreground hover:text-foreground mb-2 h-7"
          asChild
        >
          <Link href="/program-chair/review-queue">
            <ArrowLeftIcon className="size-3.5" />
            Workspace
          </Link>
        </Button>
        <p className="text-xs text-muted-foreground leading-snug">
          CS 302 — AI Ethics &amp; Society
        </p>
      </div>

      {/* Formatting Checklist */}
      <div className="flex flex-col gap-2 px-4 py-4 shrink-0">
        <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-1">
          Formatting Checklist
        </p>
        {CHECKLIST_ITEMS.map((item) => (
          <div
            key={item.id}
            role="button"
            tabIndex={0}
            className="flex items-start gap-3 rounded-lg border border-border bg-card p-3 cursor-pointer hover:border-primary/40 transition-colors"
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
                className="text-sm font-medium text-foreground cursor-pointer leading-none"
              >
                {item.label}
              </label>
              <p className="text-xs text-muted-foreground mt-1 leading-snug">
                {item.description}
              </p>
            </div>
          </div>
        ))}
      </div>

      <Separator />

      {/* Signatures */}
      <div className="flex flex-col gap-3 px-4 py-4 shrink-0">
        <div className="flex items-center justify-between">
          <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
            Signatures
          </p>
          <Badge
            variant="outline"
            className="rounded-full px-2 py-0.5 text-[10px] font-semibold bg-chart-2/10 border-chart-2/30 text-chart-2"
          >
            Ready to sign
          </Badge>
        </div>
        <div className="flex items-center gap-2">
          <Avatar className="size-8 shrink-0">
            <AvatarFallback className="text-xs font-semibold bg-muted text-muted-foreground">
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

      <Separator />

      {/* Watermark & Print */}
      <div className="flex flex-col gap-2 px-4 py-4 shrink-0">
        <Button className="w-full gap-2 font-semibold">
          <PrinterIcon className="size-4" />
          Watermark &amp; Print Final Syllabus
        </Button>
        <p className="text-[11px] text-muted-foreground text-center leading-relaxed">
          Applies &quot;CONTROLLED COPY&quot; watermarks, locks editing, and
          records ISO release date.
        </p>
      </div>

      <Separator />

      {/* Reject & Return */}
      <div className="flex flex-col gap-3 px-4 py-4">
        <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
          Return to Program Chair
        </p>
        <Textarea
          value={rejectReason}
          onChange={(e) => onRejectReasonChange(e.target.value)}
          placeholder="Detailed reason for rejection..."
          className="resize-none text-sm min-h-20"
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
    </div>
  );
}

// ─── Desktop aside — hidden on mobile ────────────────────────────────────────

export function WorkspaceLeftPanel(props: PanelContentProps) {
  return (
    <aside className="hidden md:flex h-full w-80 shrink-0 flex-col border-r border-border bg-sidebar overflow-hidden">
      <WorkspacePanelContent {...props} />
    </aside>
  );
}
