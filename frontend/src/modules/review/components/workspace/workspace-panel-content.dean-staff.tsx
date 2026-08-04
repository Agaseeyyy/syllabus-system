"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Checkbox } from "@/shared/components/ui/checkbox";
import { Textarea } from "@/shared/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/components/ui/alert-dialog";
import { PersonAvatar } from "@/shared/components/branding/person-avatar";
import { SelectableCard } from "@/shared/components/branding/selectable-card";
import {
  ArrowLeftIcon,
  CheckCircle2Icon,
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

import { DEAN_STAFF_CHECKLIST } from "@/modules/review/lib/constants";
import {
  finalizeSyllabus,
  returnSyllabusToQueue,
} from "@/modules/syllabus/actions/finalization.action";

import {
  type PanelContentProps,
  type WorkspaceChecklistItem,
} from "@/modules/review/types/workspace";

export function DeanStaffWorkspacePanelContent({
  checkedItems,
  rejectReason,
  onToggleItem,
  onRejectReasonChange,
  courseCode,
  courseTitle,
  id,
}: PanelContentProps) {
  const router = useRouter();
  const [finalizing, setFinalizing] = useState(false);
  const [returning, setReturning] = useState(false);
  const [finalizeOpen, setFinalizeOpen] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [rejectError, setRejectError] = useState(false);

  const checklistComplete = DEAN_STAFF_CHECKLIST.every((item) =>
    checkedItems.includes(item.id),
  );

  async function handleFinalize() {
    if (!id) return;
    setFinalizing(true);
    const result = await finalizeSyllabus({ syllabusId: id });
    setFinalizing(false);
    if (result.ok) {
      toast.success("Syllabus released");
      router.push("/dean-staff/finalization-queue");
    } else {
      toast.error(result.error);
    }
  }

  function handleRejectClick() {
    if (!rejectReason.trim()) {
      setRejectError(true);
      return;
    }
    setRejectError(false);
    setReturnOpen(true);
  }

  async function handleReject() {
    if (!id || !rejectReason.trim()) return;
    setReturning(true);
    const result = await returnSyllabusToQueue({
      syllabusId: id,
      reason: rejectReason.trim(),
    });
    setReturning(false);
    if (result.ok) {
      toast.success("Syllabus returned to the finalization queue");
      router.push("/dean-staff/finalization-queue");
    } else {
      toast.error(result.error);
    }
  }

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
          {courseCode && courseTitle ? `${courseCode} — ${courseTitle}` : ""}
        </p>
      </SidebarHeader>

      <SidebarContent className="overflow-y-auto">
        <SidebarGroup className="p-4">
          <SidebarGroupContent className="flex flex-col gap-4">
            <div
              id="finalization-checklist"
              className="flex flex-col gap-2"
            >
              <p className="mb-1 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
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
                <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                  Signatures
                </p>
                <Badge
                  variant="outline"
                  className="rounded-full border-chart-3/30 bg-chart-3/10 px-2 py-0.5 text-xs font-semibold text-chart-3"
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
                  <span className="text-xs font-bold text-muted-foreground">
                    +2
                  </span>
                </div>
              </div>
            </div>

            <SidebarSeparator className="mx-0" />

            <div
              id="finalization-release"
              className="flex flex-col gap-2"
            >
              <AlertDialog open={finalizeOpen} onOpenChange={setFinalizeOpen}>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Finalize & release?</AlertDialogTitle>
                    <AlertDialogDescription>
                      This releases the syllabus as a controlled copy to the
                      repository. This cannot be undone.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel disabled={finalizing}>
                      Cancel
                    </AlertDialogCancel>
                    <AlertDialogAction
                      onClick={handleFinalize}
                      disabled={finalizing}
                    >
                      {finalizing ? "Releasing…" : "Finalize & Release"}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
              <Button
                className="w-full gap-2 font-semibold"
                onClick={() => setFinalizeOpen(true)}
                disabled={finalizing || returning || !id || !checklistComplete}
              >
                <CheckCircle2Icon className="size-4" />
                {finalizing ? "Releasing…" : "Finalize & Release"}
              </Button>
              {!checklistComplete ? (
                <p className="text-xs text-muted-foreground">
                  Complete the formatting checklist to release
                </p>
              ) : null}
            </div>

            <SidebarSeparator className="mx-0" />

            <div className="flex flex-col gap-3">
              <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                Reject & Return to Queue
              </p>
              <Textarea
                value={rejectReason}
                onChange={(e) => {
                  onRejectReasonChange(e.target.value);
                  setRejectError(false);
                }}
                placeholder="Detailed reason for rejection..."
                aria-label="Rejection reason"
                className="min-h-20 resize-none text-sm"
                disabled={returning}
              />
              {rejectError ? (
                <p className="text-xs text-destructive">
                  Add a reason to return this syllabus
                </p>
              ) : null}
              <AlertDialog open={returnOpen} onOpenChange={setReturnOpen}>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Reject & return to queue?</AlertDialogTitle>
                    <AlertDialogDescription>
                      Return this syllabus to the finalization queue? It will be
                      withdrawn from release.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel disabled={returning}>
                      Cancel
                    </AlertDialogCancel>
                    <AlertDialogAction
                      variant="destructive"
                      onClick={handleReject}
                      disabled={returning}
                    >
                      {returning ? "Returning…" : "Reject & Return to Queue"}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
              <Button
                variant="destructive"
                className="w-full gap-2 font-semibold"
                disabled={returning || finalizing}
                onClick={handleRejectClick}
              >
                <XCircleIcon className="size-4" />
                {returning ? "Returning…" : "Reject & Return to Queue"}
              </Button>
            </div>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarSeparator />

      <SidebarFooter className="border-t border-border p-4">
        <div className="text-sm text-muted-foreground">
          Final document control workspace
        </div>
      </SidebarFooter>
    </>
  );
}
