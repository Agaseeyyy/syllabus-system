"use client";

import { useState, useTransition, type ComponentProps } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";

import { runRpaSyncAction } from "@/modules/courses/actions/run-rpa-sync.action";
import { authClient } from "@/shared/lib/auth/auth-client";
import { ROLES } from "@/shared/constants/roles";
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
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";

type Props = {
  /** Called after a successful sync, e.g. to close the editor. */
  onSynced?: () => void;
  variant?: ComponentProps<typeof Button>["variant"];
};

/**
 * Fetches the current subject loads and replaces the covered program plans.
 * Used on the courses toolbar and inside the course-load editor.
 */
export function SyncCoursesButton({ onSynced, variant }: Props) {
  const router = useRouter();
  const { data: session } = authClient.useSession();
  const isAdmin = session?.user?.role === ROLES.ADMIN;
  const [open, setOpen] = useState(false);
  const [overwrite, setOverwrite] = useState(false);
  const [pending, startTransition] = useTransition();

  function run() {
    setOpen(false);
    startTransition(async () => {
      const result = await runRpaSyncAction({
        overwriteManualCourses: isAdmin && overwrite,
      });
      if (result.ok) {
        toast.success("Courses synced.");
        onSynced?.();
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            onClick={() => (isAdmin ? setOpen(true) : run())}
            disabled={pending}
            variant={variant}
            className="h-9"
          >
            <RefreshCw className={pending ? "mr-2 size-4 animate-spin" : "mr-2 size-4"} />
            {pending ? "Syncing courses…" : "Sync Courses"}
          </Button>
        </TooltipTrigger>
        <TooltipContent side="top">
          Fetch the latest subject loads from SIAS. Unsaved plan edits will be
          replaced.
        </TooltipContent>
      </Tooltip>

      {isAdmin ? (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Sync courses from SIAS</DialogTitle>
              <DialogDescription>
                This replaces the course load for every program covered by the
                sync. Manual course edits are skipped.
              </DialogDescription>
            </DialogHeader>

            <div className="flex items-center gap-2">
              <Checkbox
                id="sync-courses-overwrite"
                checked={overwrite}
                onCheckedChange={(value) => setOverwrite(value === true)}
              />
              <Label htmlFor="sync-courses-overwrite">
                Overwrite manual course edits for this run
              </Label>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button onClick={run}>Sync Courses</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}
