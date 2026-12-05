import { Activity } from "lucide-react";

import { Badge } from "@/shared/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";

import type { AiUsageData, AiUsageMetrics } from "@/modules/admin/data/get-ai-usage";

function formatTokens(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

function formatReset(resetAt: string): string {
  const parsed = new Date(resetAt);
  if (Number.isNaN(parsed.getTime())) return resetAt;
  return new Intl.DateTimeFormat("en-PH", {
    timeZone: "Asia/Manila",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(parsed);
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-lg font-semibold tabular-nums text-foreground">{formatTokens(value)}</span>
    </div>
  );
}

function Totals({ metrics }: { metrics: AiUsageMetrics }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <Metric label="Requests today" value={metrics.requests} />
      <Metric label="Input tokens" value={metrics.inputTokens} />
      <Metric label="Output tokens" value={metrics.outputTokens} />
      <Metric label="Total tokens" value={metrics.totalTokens} />
    </div>
  );
}

/**
 * Read-only usage summary for administrators. `data` is null when the admin
 * usage endpoint could not be reached; the settings page still renders.
 */
export function AiUsageCard({ data }: { data: AiUsageData | null }) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <Activity className="size-4 text-primary" />
          <CardTitle>AI Usage</CardTitle>
        </div>
        <CardDescription>
          {data
            ? `Daily limit ${data.limit} per user. Resets at ${formatReset(data.resetAt)} Asia/Manila.`
            : "Generation requests and token usage by user."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col">
        <div className="flex flex-col gap-4">
        {!data ? (
          <p className="text-sm text-muted-foreground">
            Usage data is unavailable right now. Generation settings remain editable.
          </p>
        ) : (
          <>
            <Totals metrics={data.today} />
            {data.users.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No generations in the last {data.days} days.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-md border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>User</TableHead>
                      <TableHead>Today / limit</TableHead>
                      <TableHead className="text-right">{data.days}-day tokens</TableHead>
                      <TableHead className="text-right">Requests / day</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.users.map((user) => {
                      const perDayRequests = Math.round(user.totals.requests / Math.max(1, data.days));
                      return (
                        <TableRow key={user.userId}>
                          <TableCell>
                            <div className="flex flex-col gap-0.5">
                              <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                                {user.name || user.email || user.userId}
                                {user.exempt ? (
                                  <Badge variant="outline" tint="success" size="xs">Exempt</Badge>
                                ) : null}
                              </span>
                              <span className="text-xs text-muted-foreground">{user.email || user.role}</span>
                            </div>
                          </TableCell>
                          <TableCell>
                            {user.today.requests} / {user.exempt ? "unlimited" : data.limit}
                          </TableCell>
                          <TableCell className="text-right">
                            {formatTokens(user.totals.totalTokens)}
                          </TableCell>
                          <TableCell className="text-right">
                            {formatTokens(perDayRequests)}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </>
        )}
        </div>
      </CardContent>
    </Card>
  );
}
