import { MessageSquareWarningIcon } from "lucide-react";

import type { ActivityLog } from "@/shared/types/approval";

export function SectionRevisionRemarks({ comments }: { comments: ActivityLog[] }) {
  if (comments.length === 0) return null;
  return (
    <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-950 dark:text-rose-200">
      <div className="flex items-center gap-1.5 font-semibold text-rose-700 dark:text-rose-300">
        <MessageSquareWarningIcon className="size-3.5 shrink-0" />
        <span>Program Chair Revision Remarks ({comments.length})</span>
      </div>
      <div className="mt-1.5 flex flex-col gap-1.5">
        {comments.map((c) => (
          <div key={c.id} className="rounded border border-rose-500/20 bg-rose-500/5 px-2.5 py-1.5">
            <p className="text-xs text-foreground leading-relaxed">{c.note}</p>
            {c.actor?.name && (
              <span className="mt-1 block text-xs text-muted-foreground">
                — {c.actor.name}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
