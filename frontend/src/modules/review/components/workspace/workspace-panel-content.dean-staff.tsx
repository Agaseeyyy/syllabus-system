"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/shared/components/ui/button";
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

import {
  checkSyllabus,
  returnSyllabusForRevision,
} from "@/modules/review/actions/finalization.action";

import type { PanelContentProps } from "@/modules/review/types/workspace";

export function DeanStaffWorkspacePanelContent({
  rejectReason,
  onRejectReasonChange,
  id,
  status,
}: PanelContentProps) {
  const router = useRouter();
  const isChecked = status === "Checked" || status === "CHECKED";
  const [checking, setChecking] = useState(false);
  const [returning, setReturning] = useState(false);
  const [checkOpen, setCheckOpen] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [rejectError, setRejectError] = useState(false);

  async function handleCheck() {
    if (!id) return;
    setChecking(true);
    const result = await checkSyllabus({ syllabusId: id });
    setChecking(false);
    if (result.ok) {
      toast.success("Syllabus checked");
      router.push("/dean-staff/print-queue");
    } else {
      toast.error(result.error);
    }
  }

  function handleReturnClick() {
    if (!rejectReason.trim()) {
      setRejectError(true);
      return;
    }
    setRejectError(false);
    setReturnOpen(true);
  }

  async function handleReturn() {
    if (!id || !rejectReason.trim()) return;
    setReturning(true);
    const result = await returnSyllabusForRevision({
      syllabusId: id,
      reason: rejectReason.trim(),
    });
    setReturning(false);
    if (result.ok) {
      toast.success("Syllabus returned for revision");
      router.push("/dean-staff/print-queue");
    } else {
      toast.error(result.error);
    }
  }

  return (
    <>
      <SidebarHeader className="gap-2 border-b border-border p-3">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              size="sm"
              className="-ml-1.5 w-fit text-muted-foreground"
            >
              <Link href="/dean-staff/print-queue">
                <ArrowLeftIcon className="size-3.5" />
                <span className="text-xs">Back</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>

        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold text-foreground">
            Actions
          </p>
        </div>
      </SidebarHeader>

      <SidebarContent className="overflow-y-auto">
        <SidebarGroup className="p-4 pb-0">
          <SidebarGroupContent className="flex flex-col gap-2">
            <AlertDialog open={checkOpen} onOpenChange={setCheckOpen}>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Mark as checked?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This confirms that the syllabus has been reviewed and
                    verified for format and printing standards.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel disabled={checking}>
                    Cancel
                  </AlertDialogCancel>
                  <AlertDialogAction
                    onClick={handleCheck}
                    disabled={checking}
                  >
                    {checking ? "Checking…" : "Mark as Checked"}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
            <Button
              className="w-full gap-2 font-semibold"
              onClick={() => setCheckOpen(true)}
              disabled={checking || returning || !id || isChecked}
            >
              <CheckCircle2Icon className="size-4" />
              {isChecked ? "Already Checked" : checking ? "Checking…" : "Mark as Checked"}
            </Button>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarSeparator className="my-4" />

        <SidebarGroup className="p-4 pt-0">
          <SidebarGroupContent className="flex flex-col gap-3">
            <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              Return for Revision
            </p>
              <Textarea
                value={rejectReason}
                onChange={(e) => {
                  onRejectReasonChange(e.target.value);
                  setRejectError(false);
                }}
                placeholder="Detailed reason for return..."
                aria-label="Revision reason"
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
                    <AlertDialogTitle>Return for revision?</AlertDialogTitle>
                    <AlertDialogDescription>
                      Return this syllabus to the author for revision? It will
                      be withdrawn from the print queue.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel disabled={returning}>
                      Cancel
                    </AlertDialogCancel>
                    <AlertDialogAction
                      variant="destructive"
                      onClick={handleReturn}
                      disabled={returning}
                    >
                      {returning ? "Returning…" : "Return for Revision"}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
              <Button
                variant="destructive"
                className="w-full gap-2 font-semibold"
                disabled={returning || checking}
                onClick={handleReturnClick}
              >
                <XCircleIcon className="size-4" />
                {returning ? "Returning…" : "Return for Revision"}
              </Button>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarSeparator />

      <SidebarFooter className="border-t border-border p-4">
        <div className="text-sm text-muted-foreground">
          Print queue workspace
        </div>
      </SidebarFooter>
    </>
  );
}
