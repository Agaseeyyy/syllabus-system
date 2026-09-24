import type { ColumnDef } from "@tanstack/react-table";

import { Badge } from "@/shared/components/ui/badge";
import { relativeTime } from "@/shared/utils/relative-time";
import type { AuditLogEntry } from "@/modules/admin/data/get-audit-logs";
import type { ActivityLogEntry } from "@/modules/admin/data/get-activity-logs";

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  LOGIN: "Login",
  SETTINGS_UPDATED: "Settings Updated",
  USER_ROLE_CHANGED: "User Role Changed",
  BOOK_SYNC_TRIGGERED: "Book Sync Triggered",
  AI_CONFIG_UPDATED: "AI Config Updated",
  AI_CONNECTION_TESTED: "AI Connection Tested",
};

export type SystemAuditRow = AuditLogEntry & { key: string };
export type ActivityRow = ActivityLogEntry & { key: string };

export function systemColumns(): ColumnDef<SystemAuditRow>[] {
  return [
    {
      id: "event",
      header: "Event",
      cell: ({ row }) => (
        <div className="flex flex-col">
          <span className="text-sm font-medium text-foreground">
            {AUDIT_ACTION_LABELS[row.original.action] ?? row.original.action}
          </span>
          <span className="text-xs text-muted-foreground">
            {row.original.actor?.name ?? "system"}
          </span>
        </div>
      ),
    },
    {
      accessorKey: "entityType",
      header: "Entity",
      cell: ({ row }) => (
        <Badge variant="outline">{row.getValue("entityType")}</Badge>
      ),
    },
    {
      id: "detail",
      header: "Detail",
      cell: ({ row }) => (
        <span className="block max-w-90 truncate text-sm text-muted-foreground">
          {row.original.metadata ? JSON.stringify(row.original.metadata) : (row.original.entityId ?? "")}
        </span>
      ),
    },
    {
      accessorKey: "createdAt",
      header: () => <span className="flex justify-end">When</span>,
      cell: ({ row }) => (
        <span className="flex justify-end whitespace-nowrap text-sm text-muted-foreground">
          {relativeTime(row.getValue("createdAt"))}
        </span>
      ),
    },
  ];
}

export const activityColumns: ColumnDef<ActivityRow>[] = [
  {
    accessorKey: "action",
    header: "Action",
    cell: ({ row }) => (
      <span className="text-sm font-medium text-foreground">
        {row.getValue("action")}
      </span>
    ),
  },
  {
    id: "actor",
    header: "Actor",
    cell: ({ row }) => (
      <span className="text-sm text-muted-foreground">
        {row.original.actor?.name ?? "Unknown"}
      </span>
    ),
  },
  {
    id: "syllabus",
    header: "Syllabus",
    cell: ({ row }) => (
      <span className="block max-w-80 truncate text-sm text-muted-foreground">
        {row.original.syllabus?.title ?? ""}
      </span>
    ),
  },
  {
    id: "note",
    header: "Note",
    cell: ({ row }) => (
      <span className="block max-w-60 truncate text-sm text-muted-foreground">
        {row.original.note ?? ""}
      </span>
    ),
  },
  {
    accessorKey: "createdAt",
    header: () => <span className="flex justify-end">When</span>,
    cell: ({ row }) => (
      <span className="flex justify-end whitespace-nowrap text-sm text-muted-foreground">
        {relativeTime(row.getValue("createdAt"))}
      </span>
    ),
  },
];
