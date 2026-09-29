"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/shared/components/ui/button";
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
import { ArrowLeftIcon, CheckCircle2Icon } from "lucide-react";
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

import { checkSyllabus } from "@/modules/review/actions/finalization.action";

import type { PanelContentProps } from "@/modules/review/types/workspace";

export function DeanStaffWorkspacePanelContent({
  id,
  status,
  courseCode,
  courseTitle,
}: PanelContentProps) {
  const router = useRouter();
  const isChecked = status === "Checked" || status === "CHECKED";
  const [checking, setChecking] = useState(false);
  const [checkOpen, setCheckOpen] = useState(false);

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

  return (
    <>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild size="sm" className="-ml-1.5 w-fit">
              <Link href="/dean-staff/print-queue">
                <ArrowLeftIcon className="size-3.5" />
                <span className="text-xs">Back</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>

        {courseTitle ? (
          <div className="min-w-0 sm:hidden">
            <p className="truncate text-sm font-semibold text-foreground">
              {courseTitle}
            </p>
            {courseCode ? (
              <p className="truncate text-xs text-muted-foreground">
                {courseCode}
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold text-foreground">
            Actions
          </p>
        </div>
      </SidebarHeader>

      <SidebarContent className="overflow-y-auto">
        <SidebarGroup>
          <SidebarGroupContent>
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
              className="w-full"
              onClick={() => setCheckOpen(true)}
              disabled={checking || !id || isChecked}
            >
              <CheckCircle2Icon className="size-4" />
              {isChecked ? "Already Checked" : checking ? "Checking…" : "Mark as Checked"}
            </Button>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarSeparator />

      <SidebarFooter>
        <div className="text-sm text-muted-foreground">
          Print queue workspace
        </div>
      </SidebarFooter>
    </>
  );
}
