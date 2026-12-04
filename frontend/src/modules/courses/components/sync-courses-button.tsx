"use client";

import { useState, type ComponentProps } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";

import { applyRpaSyncAction } from "@/modules/courses/actions/apply-rpa-sync.action";
import { previewRpaSyncAction } from "@/modules/courses/actions/preview-rpa-sync.action";
import { SyncPreviewSummary } from "@/modules/courses/components/sync-preview-summary";
import type { RpaSyncPreview } from "@/modules/courses/types/rpa-sync";
import { isExpiredPreviewError } from "@/modules/courses/utils/sync-preview";
import { authClient } from "@/shared/lib/auth/auth-client";
import { ROLES } from "@/shared/constants/roles";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@/shared/components/ui/alert";
import { Button } from "@/shared/components/ui/button";
import { Checkbox } from "@/shared/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { Label } from "@/shared/components/ui/label";
import { Spinner } from "@/shared/components/ui/spinner";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";

type SyncStage = "configure" | "previewing" | "preview" | "applying";

type Props = {
  /** Called after a successful sync, e.g. to close the editor. */
  onSynced?: () => void;
  variant?: ComponentProps<typeof Button>["variant"];
};

function getStageAnnouncement(stage: SyncStage): string {
  switch (stage) {
    case "configure":
      return "Configure SIAS course sync.";
    case "previewing":
      return "Fetching current SIAS loads. This can take up to a minute.";
    case "preview":
      return "SIAS sync preview ready for review.";
    case "applying":
      return "Applying the previewed sync.";
  }
}

/**
 * Opens a two-step preview and apply dialog for syncing subject loads from SIAS.
 * Used on the courses toolbar and inside the course-load editor.
 */
export function SyncCoursesButton({ onSynced, variant }: Props) {
  const router = useRouter();
  const { data: session } = authClient.useSession();
  const isAdmin = session?.user?.role === ROLES.ADMIN;

  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState<SyncStage>("configure");
  const [preview, setPreview] = useState<RpaSyncPreview | null>(null);
  const [overwrite, setOverwrite] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isPending = stage === "previewing" || stage === "applying";

  function resetDialogState() {
    setStage("configure");
    setPreview(null);
    setError(null);
  }

  function handleOpen() {
    resetDialogState();
    setOpen(true);
  }

  function handleOpenChange(nextOpen: boolean) {
    if (isPending) return;
    setOpen(nextOpen);
    if (!nextOpen) {
      resetDialogState();
    }
  }

  function handleOverwriteChange(checked: boolean) {
    setOverwrite(checked);
    setPreview(null);
    setError(null);
    setStage("configure");
  }

  async function handlePreview() {
    setError(null);
    setStage("previewing");
    const result = await previewRpaSyncAction({
      overwriteManualCourses: isAdmin && overwrite,
    });
    if (result.ok) {
      setPreview(result.preview);
      setStage("preview");
    } else {
      setError(result.error);
      setStage("configure");
    }
  }

  async function handleApply() {
    if (!preview) return;
    setError(null);
    setStage("applying");
    const result = await applyRpaSyncAction({ token: preview.token });
    if (result.ok) {
      toast.success("Courses synced.");
      onSynced?.();
      router.refresh();
      setOpen(false);
      resetDialogState();
      return;
    }

    if (isExpiredPreviewError(result.error)) {
      setPreview(null);
      setStage("configure");
      setError(`${result.error} Please preview again.`);
      return;
    }

    setError(result.error);
    setStage("preview");
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            onClick={handleOpen}
            disabled={isPending}
            variant={variant}
            className="h-9"
          >
            <RefreshCw
              className={
                isPending ? "mr-2 size-4 animate-spin" : "mr-2 size-4"
              }
            />
            {isPending ? "Syncing courses…" : "Sync Courses"}
          </Button>
        </TooltipTrigger>
        <TooltipContent side="top">
          Fetch the latest subject loads from SIAS. Unsaved plan edits will be
          replaced.
        </TooltipContent>
      </Tooltip>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent
          showCloseButton={!isPending}
          aria-busy={isPending}
          className={stage === "preview" ? "sm:max-w-2xl" : "sm:max-w-md"}
          onInteractOutside={(event) => {
            if (isPending) event.preventDefault();
          }}
          onEscapeKeyDown={(event) => {
            if (isPending) event.preventDefault();
          }}
        >
          <p className="sr-only" aria-live="polite">
            {getStageAnnouncement(stage)}
          </p>

          <DialogHeader>
            <DialogTitle>Sync courses from SIAS</DialogTitle>
            <DialogDescription>
              Preview course changes first, then confirm to apply them. Manual
              course edits are skipped unless an administrator overwrites them.
            </DialogDescription>
          </DialogHeader>

          {stage === "configure" ? (
            <div className="space-y-4">
              {isAdmin ? (
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="sync-courses-overwrite"
                    checked={overwrite}
                    onCheckedChange={(value) =>
                      handleOverwriteChange(value === true)
                    }
                  />
                  <Label htmlFor="sync-courses-overwrite">
                    Overwrite manual course edits for this run
                  </Label>
                </div>
              ) : null}

              {error ? (
                <Alert variant="destructive">
                  <AlertTitle>Preview failed</AlertTitle>
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              ) : null}
            </div>
          ) : null}

          {stage === "previewing" ? (
            <div className="flex items-center gap-3 py-6 text-sm text-muted-foreground">
              <Spinner className="shrink-0" />
              <span>
                Fetching current SIAS loads… This can take up to a minute.
              </span>
            </div>
          ) : null}

          {stage === "preview" && preview ? (
            <div className="space-y-3">
              <SyncPreviewSummary preview={preview} />
              {error ? (
                <Alert variant="destructive">
                  <AlertTitle>Sync failed</AlertTitle>
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              ) : null}
            </div>
          ) : null}

          {stage === "applying" ? (
            <div className="flex items-center gap-3 py-6 text-sm text-muted-foreground">
              <Spinner className="shrink-0" />
              <span>Applying the previewed sync…</span>
            </div>
          ) : null}

          <DialogFooter>
            {stage === "configure" ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleOpenChange(false)}
                >
                  Cancel
                </Button>
                <Button type="button" onClick={handlePreview}>
                  Preview changes
                </Button>
              </>
            ) : null}

            {stage === "previewing" ? (
              <>
                <Button type="button" variant="outline" disabled>
                  Cancel
                </Button>
                <Button type="button" disabled>
                  Preview changes
                </Button>
              </>
            ) : null}

            {stage === "preview" ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setError(null);
                    setStage("configure");
                  }}
                >
                  Back
                </Button>
                <Button type="button" onClick={handleApply}>
                  Apply sync
                </Button>
              </>
            ) : null}

            {stage === "applying" ? (
              <>
                <Button type="button" variant="outline" disabled>
                  Back
                </Button>
                <Button type="button" disabled>
                  Apply sync
                </Button>
              </>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
