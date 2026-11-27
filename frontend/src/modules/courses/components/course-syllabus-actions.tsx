"use client";

import Link from "next/link";
import { Eye, FilePlus2 } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import type { CourseSyllabusActions as CourseSyllabusActionLinks } from "@/modules/courses/types/program-plan";

export function CourseSyllabusActions({
  actions,
  compact = false,
}: {
  actions?: CourseSyllabusActionLinks;
  compact?: boolean;
}) {
  if (!actions?.createHref && !actions?.viewHref) return null;

  return (
    <div className={compact ? "flex flex-wrap justify-end gap-1" : "flex w-full gap-2"}>
      {actions.createHref ? (
        <Button
          asChild
          size="sm"
          variant="muted"
          className={compact ? "h-8" : "h-8 flex-1"}
        >
          <Link href={actions.createHref}>
            <FilePlus2 className="size-3.5" />
            <span className="text-xs font-semibold">Create Syllabus</span>
          </Link>
        </Button>
      ) : null}
      {actions.viewHref ? (
        <Button
          asChild
          size="sm"
          variant="outline"
          className={compact ? "h-8" : "h-8 flex-1"}
        >
          <Link href={actions.viewHref}>
            <Eye className="size-3.5" />
            <span className="text-xs font-semibold">View Syllabus</span>
          </Link>
        </Button>
      ) : null}
    </div>
  );
}
