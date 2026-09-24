"use client";

import { RefreshCwIcon, ZapIcon } from "lucide-react";

import { DashboardCard } from "@/shared/components/cards/dashboard-card";
import { Button } from "@/shared/components/ui/button";
import { Status, StatusIndicator, StatusLabel } from "@/shared/components/ui/status";
import type { AiBalanceResult } from "@/modules/admin/data/get-ai-config";

type AiBalanceCardProps = {
  balance: AiBalanceResult | null;
  loading: boolean;
  provider: string;
  onRefresh: () => void;
};

export function AiBalanceCard({ balance, loading, provider, onRefresh }: AiBalanceCardProps) {
  return (
    <DashboardCard
      title="Credit Balance"
      description="Remaining credits on the cloud provider"
      action={
        <Button variant="ghost" size="icon" onClick={onRefresh} disabled={loading} aria-label="Refresh balance">
          <RefreshCwIcon className={loading ? "size-4 animate-spin" : "size-4"} />
        </Button>
      }
      cardClassName="lg:col-span-2"
    >
      {loading && !balance ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <ZapIcon className="size-4 animate-pulse" />
          Checking balance…
        </div>
      ) : balance?.ok ? (
        <div className="flex flex-col gap-3">
          <div className="flex items-end justify-between">
            <span className="text-3xl font-semibold tracking-tight tabular-nums">
              {"balance" in balance && balance.balance !== null && balance.balance !== undefined
                ? `${balance.currency ?? ""} ${balance.balance}`
                : "remaining" in balance && balance.remaining !== null && balance.remaining !== undefined
                  ? `${balance.remaining.toFixed(2)}`
                  : "Active"}
            </span>
            <Status variant={"isAvailable" in balance && balance.isAvailable === false ? "error" : "success"}>
              <StatusIndicator />
              <StatusLabel>
                {"isAvailable" in balance && balance.isAvailable === false ? "Unavailable" : "Available"}
              </StatusLabel>
            </Status>
          </div>
          {"usage" in balance && typeof balance.usage === "number" ? (
            <div className="flex flex-col gap-1 text-xs text-muted-foreground">
              <div className="flex justify-between">
                <span>Usage</span>
                <span className="tabular-nums">{balance.usage}</span>
              </div>
              <div className="flex justify-between">
                <span>Limit</span>
                <span className="tabular-nums">{balance.limit ?? "unlimited"}</span>
              </div>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">Live balance from the provider billing API.</p>
          )}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          {balance?.error ?? "Balance lookup unavailable."}
          {balance?.unsupported
            ? provider === "ollama" || provider === "lmstudio"
              ? " Local models (Ollama, LM Studio) have no credit balance."
              : " This provider does not expose a credit check API."
            : ""}
        </p>
      )}
    </DashboardCard>
  );
}
