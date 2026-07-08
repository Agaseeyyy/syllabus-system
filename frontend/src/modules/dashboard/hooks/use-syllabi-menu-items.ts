"use client";

import { Eye, FileEdit, Download, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";

import type { ActionMenuItem } from "@/shared/components/misc/action-menu";
import type { SyllabiCard } from "@/shared/types/dashboard";

export function useSyllabiMenuItems(status: SyllabiCard["status"], id: string): ActionMenuItem[] {
  const router = useRouter();

  const base: ActionMenuItem[] = [
    {
      type: "item",
      label: "View Details",
      icon: Eye,
      onClick: () => router.push(`/instructors/syllabi-list/${id}`),
    },
    {
      type: "item",
      label: "Edit",
      icon: FileEdit,
      onClick: () => router.push(`/instructors/syllabi-list/${id}`),
    },
  ];

  if (status === "Approved") {
    base.push({ type: "item", label: "Download PDF", icon: Download });
  }

  if (status === "Revision Needed") {
    base.push({
      type: "item",
      label: "Revise",
      icon: RotateCcw,
      onClick: () => router.push(`/instructors/syllabi-list/${id}`),
    });
  }

  return base;
}
