"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, Eye } from "lucide-react";
import { toast } from "sonner";

import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
} from "@/shared/components/ui/context-menu";
import { CardTitle } from "@/shared/components/ui/card";
import { Badge } from "@/shared/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import type { ColumnDef } from "@tanstack/react-table";
import { relativeTime } from "@/shared/utils/relative-time";
import { useSyllabusDetailHref } from "@/shared/hooks/use-syllabus-detail-href";
import type { AuditLogEntry } from "@/modules/admin/data/get-audit-logs";
import type { ActivityLogEntry } from "@/modules/admin/data/get-activity-logs";
import type { AuditFacets } from "@/modules/admin/data/get-audit-facets";

const AUDIT_ACTION_LABELS: Record<string, string> = {
  LOGIN: "Login",
  SETTINGS_UPDATED: "Settings Updated",
  USER_ROLE_CHANGED: "User Role Changed",
  BOOK_SYNC_TRIGGERED: "Book Sync Triggered",
  AI_CONFIG_UPDATED: "AI Config Updated",
  AI_CONNECTION_TESTED: "AI Connection Tested",
};

type SystemAuditRow = AuditLogEntry & { key: string };
type ActivityRow = ActivityLogEntry & { key: string };

function systemColumns(onSelectEntity?: (entityId: string) => void): ColumnDef<SystemAuditRow>[] {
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

const activityColumns: ColumnDef<ActivityRow>[] = [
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

function FilterSelect({
  value,
  onChange,
  placeholder,
  options,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  options: { value: string; label: string; count?: number }[];
}) {
  return (
    <Select value={value || "all"} onValueChange={(v) => onChange(v === "all" ? "" : v)}>
      <SelectTrigger size="sm" className="w-48">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">All</SelectItem>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
            {typeof o.count === "number" ? ` (${o.count})` : ""}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function AuditLogsView({
  logs,
  activityLogs,
  facets,
  error,
}: {
  logs: AuditLogEntry[];
  activityLogs: ActivityLogEntry[];
  facets: AuditFacets;
  error?: string;
}) {
  const router = useRouter();
  const detailHref = useSyllabusDetailHref();
  const [actionFilter, setActionFilter] = useState("");
  const [entityFilter, setEntityFilter] = useState("");
  const [activityActionFilter, setActivityActionFilter] = useState("");
  const [tab, setTab] = useState("system");

  const systemRows = useMemo<SystemAuditRow[]>(
    () =>
      logs
        .filter(
          (l) =>
            (!actionFilter || l.action === actionFilter) &&
            (!entityFilter || l.entityType === entityFilter)
        )
        .map((l) => ({ ...l, key: l.id })),
    [logs, actionFilter, entityFilter]
  );

  const activityRows = useMemo<ActivityRow[]>(
    () =>
      activityLogs
        .filter((l) => !activityActionFilter || l.action === activityActionFilter)
        .map((l) => ({ ...l, key: l.id })),
    [activityLogs, activityActionFilter]
  );

  if (error) {
    return (
      <p className="p-4 text-sm text-muted-foreground">{error}</p>
    );
  }

  return (
    <Tabs value={tab} onValueChange={setTab}>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <TabsList>
          <TabsTrigger value="system">System Audit</TabsTrigger>
          <TabsTrigger value="activity">Syllabus Activity</TabsTrigger>
        </TabsList>
        <div className="flex items-center gap-2">
          {tab === "system" ? (
            <>
              <FilterSelect
                value={actionFilter}
                onChange={setActionFilter}
                placeholder="All actions"
                options={facets.actions.map((a) => ({
                  value: a.value,
                  label: AUDIT_ACTION_LABELS[a.value] ?? a.value,
                  count: a.count,
                }))}
              />
            <FilterSelect
              value={entityFilter}
              onChange={setEntityFilter}
              placeholder="All entities"
              options={facets.entityTypes.map((e) => ({
                value: e.value,
                label: e.value,
                count: e.count,
              }))}
            />
            </>
          ) : (
            <FilterSelect
              value={activityActionFilter}
              onChange={setActivityActionFilter}
              placeholder="All actions"
              options={facets.activityActions.map((a) => ({
                value: a.value,
                label: a.value,
                count: a.count,
              }))}
            />
          )}
        </div>
      </div>

      <TabsContent value="system" className="mt-4">
        <DataTableCard
          title="System Audit Trail"
        >
          <DataTable
            columns={systemColumns()}
            data={systemRows}
            emptyLabel="No audit events recorded."
            pageSize={12}
            paginationLabel={(s, e, t) => `Showing ${s}–${e} of ${t} events`}
            onRowClick={async (row) => {
              const detail = row.original.metadata
                ? JSON.stringify(row.original.metadata)
                : (row.original.entityId ?? row.original.action);
              await navigator.clipboard.writeText(detail);
              toast.success("Copied audit detail.");
            }}
            renderRowContextMenu={(row) => (
              <ContextMenuContent className="w-48">
                <ContextMenuItem
                  onClick={async () => {
                    const detail = row.original.metadata
                      ? JSON.stringify(row.original.metadata)
                      : (row.original.entityId ?? row.original.action);
                    await navigator.clipboard.writeText(detail);
                    toast.success("Copied audit detail.");
                  }}
                >
                  <Copy className="size-3.5" />
                  <span>Copy Detail</span>
                </ContextMenuItem>
                <ContextMenuItem
                  onClick={async () => {
                    await navigator.clipboard.writeText(row.original.action);
                    toast.success("Copied action.");
                  }}
                >
                  <Copy className="size-3.5" />
                  <span>Copy Action</span>
                </ContextMenuItem>
              </ContextMenuContent>
            )}
          />
        </DataTableCard>
      </TabsContent>

      <TabsContent value="activity" className="mt-4">
        <DataTableCard title="Syllabus Activity History">
          <DataTable
            columns={activityColumns}
            data={activityRows}
            emptyLabel="No syllabus activity recorded."
            pageSize={12}
            paginationLabel={(s, e, t) => `Showing ${s}–${e} of ${t} entries`}
            onRowClick={(row) => {
              if (row.original.syllabus?.id) {
                router.push(detailHref(row.original.syllabus.id));
              }
            }}
            renderRowContextMenu={(row) => (
              <ContextMenuContent className="w-48">
                {row.original.syllabus?.id && (
                  <ContextMenuItem
                    onClick={() => {
                      router.push(detailHref(row.original.syllabus!.id));
                    }}
                  >
                    <Eye className="size-3.5" />
                    <span>View Syllabus</span>
                  </ContextMenuItem>
                )}
                <ContextMenuItem
                  onClick={async () => {
                    await navigator.clipboard.writeText(
                      row.original.syllabus?.title || row.original.action,
                    );
                    toast.success("Copied activity details.");
                  }}
                >
                  <Copy className="size-3.5" />
                  <span>Copy Activity</span>
                </ContextMenuItem>
              </ContextMenuContent>
            )}
          />
        </DataTableCard>
      </TabsContent>
    </Tabs>
  );
}
