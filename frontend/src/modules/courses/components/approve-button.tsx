"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { approveCourse } from "@/modules/courses/actions/approve-course.action";
import { approveCurriculum } from "@/modules/courses/actions/approve-curriculum.action";
import { Button } from "@/shared/components/ui/button";

type ApproveButtonProps = {
  kind: "course" | "curriculum";
  id: string;
  /** Short entity label used in the toast and a11y text, e.g. course code or name. */
  label: string;
  /** "icon" for the compact table-row style, "footer" for the card-button style. */
  display?: "icon" | "footer";
};

/**
 * PC/ADMIN approval of a pending course or curriculum. The backend approve is
 * first-wins, so a double click is harmless; the row simply disappears from the
 * pending filter once the cache revalidates.
 */
export function ApproveButton({
  kind,
  id,
  label,
  display = "footer",
}: ApproveButtonProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const handleApprove = () => {
    startTransition(async () => {
      const result =
        kind === "course"
          ? await approveCourse({ courseId: id })
          : await approveCurriculum({ curriculumId: id });

      if (result.success) {
        toast.success(`${label} approved.`);
        router.refresh();
      } else if ("errors" in result && result.errors) {
        toast.error(result.errors);
      } else {
        toast.error(`Failed to approve ${kind}.`);
      }
    });
  };

  if (display === "icon") {
    return (
      <Button
        type="button"
        size="bare"
        variant="ghost"
        disabled={isPending}
        onClick={handleApprove}
        className="size-7"
        title={`Approve ${label}`}
        aria-label={`Approve ${label}`}
      >
        {isPending ? (
          <Loader2 className="size-3.5 animate-spin text-muted-foreground" />
        ) : (
          <Check className="size-3.5 text-chart-2 hover:text-chart-2" />
        )}
      </Button>
    );
  }

  return (
    <Button
      type="button"
      variant="muted"
      size="sm"
      disabled={isPending}
      onClick={handleApprove}
      className="flex-1 h-8"
    >
      {isPending ? (
        <Loader2 className="size-3.5 animate-spin" />
      ) : (
        <Check className="size-3.5" />
      )}
      <span className="text-xs font-semibold">Approve</span>
    </Button>
  );
}
