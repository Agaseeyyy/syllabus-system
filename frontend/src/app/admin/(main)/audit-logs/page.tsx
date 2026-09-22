import type { Metadata } from "next";

import { getAuditLogs } from "@/modules/admin/data/get-audit-logs";
import { getActivityLogs } from "@/modules/admin/data/get-activity-logs";
import { getAuditFacets } from "@/modules/admin/data/get-audit-facets";
import { AuditLogsView } from "@/modules/admin/components/audit-logs-view";

// @next-codemod-ignore Cache Components adoption: this segment temporarily allows blocking.
// Remove this opt-out after verifying the segment passes validation without it.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export const metadata: Metadata = {
  title: "Audit Logs | Admin",
  description: "System audit trail and syllabus activity history",
};

export default async function AdminAuditLogsPage() {
  const [audit, activity, facets] = await Promise.all([
    getAuditLogs({ page: 1, pageSize: 200 }),
    getActivityLogs({ page: 1, pageSize: 200 }),
    getAuditFacets(),
  ]);

  return (
    <div className="flex flex-1 flex-col">
      <div className="@container/main flex min-h-[calc(100vh-var(--header-height))] flex-1 flex-col gap-4 p-4 lg:p-6 bg-muted/40">
        <AuditLogsView
          logs={audit.ok ? audit.logs : []}
          activityLogs={activity.ok ? activity.logs : []}
          facets={
            facets.ok
              ? facets.data
              : { actions: [], entityTypes: [], activityActions: [] }
          }
          error={audit.ok ? undefined : audit.error}
        />
      </div>
    </div>
  );
}
