"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { DashboardCard } from "@/shared/components/cards/dashboard-card";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Status, StatusIndicator, StatusLabel } from "@/shared/components/ui/status";
import { EyeIcon, EyeOffIcon, RefreshCwIcon, ZapIcon } from "lucide-react";
import { toast } from "sonner";

import { updateAiConfig } from "@/modules/admin/actions/update-ai-config.action";
import { testAiConnection } from "@/modules/admin/actions/test-ai-connection.action";
import { getAiBalance } from "@/modules/admin/actions/get-ai-balance.action";
import type {
  AiBalanceResult,
  AiPublicConfig,
} from "@/modules/admin/data/get-ai-config";

function SourceBadge({ source }: { source: "db" | "env" }) {
  return (
    <Badge variant={source === "db" ? "default" : "secondary"}>
      {source === "db" ? "DB override" : "from env"}
    </Badge>
  );
}

type TestState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "success"; latencyMs: number; sample?: string }
  | { status: "error"; message: string };

export function AiConfigForm({ config }: { config: AiPublicConfig }) {
  const router = useRouter();
  const [provider, setProvider] = useState(config.provider);
  const [model, setModel] = useState(config.model);
  const [baseUrl, setBaseUrl] = useState(config.baseUrl);
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [isPending, startTransition] = useTransition();

  const [testState, setTestState] = useState<TestState>({ status: "idle" });
  const [balance, setBalance] = useState<AiBalanceResult | null>(null);
  const [balanceLoading, setBalanceLoading] = useState(true);

  function loadBalance() {
    setBalanceLoading(true);
    getAiBalance()
      .then((result) => {
        if (result.ok) {
          setBalance(result.result);
        } else {
          setBalance({ ok: false, error: result.error });
        }
      })
      .finally(() => setBalanceLoading(false));
  }

  useEffect(() => {
    loadBalance();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleSave() {
    startTransition(async () => {
      const input: Parameters<typeof updateAiConfig>[0] = {
        provider,
        model,
        baseUrl,
      };
      if (apiKey.trim()) input.apiKey = apiKey.trim();
      const result = await updateAiConfig(input);
      if (result.ok) {
        toast.success("AI configuration saved. New generations use it immediately.");
        setApiKey("");
        router.refresh();
        loadBalance();
      } else {
        toast.error(result.error);
      }
    });
  }

  async function handleTest() {
    setTestState({ status: "loading" });
    const candidate: Record<string, string> = { provider, model, baseUrl };
    if (apiKey.trim()) candidate.apiKey = apiKey.trim();
    const result = await testAiConnection(candidate);
    if (result.ok) {
      if (result.result.ok) {
        setTestState({
          status: "success",
          latencyMs: result.result.latencyMs,
          sample: result.result.sample,
        });
      } else {
        setTestState({
          status: "error",
          message: result.result.error ?? "Connection failed",
        });
      }
    } else {
      setTestState({ status: "error", message: result.error });
    }
  }

  function handleClearKey() {
    startTransition(async () => {
      const result = await updateAiConfig({ apiKey: null });
      if (result.ok) {
        toast.success("Stored key cleared. Falling back to environment key.");
        setApiKey("");
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  }

  const hasChanges =
    provider !== config.provider ||
    model !== config.model ||
    baseUrl !== config.baseUrl ||
    apiKey.trim().length > 0;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
      <Card className="lg:col-span-3">
        <CardHeader>
          <CardTitle className="text-base font-semibold text-foreground">
            LLM Provider Configuration
          </CardTitle>
          <CardDescription>
            Overrides the server environment for all AI features (syllabus
            generation, keyword generation). Saved values are stored in the
            database and take effect immediately, no restart needed.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="llm-provider">Provider</Label>
                <SourceBadge source={config.source.provider} />
              </div>
              <Input
                id="llm-provider"
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
                placeholder="deepseek"
              />
            </div>
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="llm-model">Model</Label>
                <SourceBadge source={config.source.model} />
              </div>
              <Input
                id="llm-model"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="deepseek-chat"
              />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="llm-base-url">Base URL</Label>
              <SourceBadge source={config.source.baseUrl} />
            </div>
            <Input
              id="llm-base-url"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://api.deepseek.com/v1"
            />
            <p className="text-xs text-muted-foreground">
              Any OpenAI-compatible endpoint works (DeepSeek, OpenRouter, Ollama,
              LM Studio).
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="llm-api-key">API Key</Label>
              <SourceBadge source={config.source.apiKey} />
            </div>
            <div className="relative">
              <Input
                id="llm-api-key"
                type={showKey ? "text" : "password"}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={
                  config.hasApiKey
                    ? `Saved: ${config.apiKeyMasked}. Leave empty to keep.`
                    : "No key configured"
                }
                className="pr-10"
                autoComplete="off"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                aria-label={showKey ? "Hide key" : "Show key"}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showKey ? <EyeOffIcon className="size-4" /> : <EyeIcon className="size-4" />}
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              {config.hasApiKey && config.source.apiKey === "db" ? (
                <>
                  A custom key is stored in the database.{" "}
                  <button
                    type="button"
                    onClick={handleClearKey}
                    disabled={isPending}
                    className="underline underline-offset-2 hover:text-foreground"
                  >
                    Clear and fall back to env
                  </button>
                </>
              ) : (
                "Leave empty to keep using the current value."
              )}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <Button onClick={handleSave} disabled={isPending || !hasChanges}>
              {isPending ? "Saving..." : "Save Configuration"}
            </Button>
            <Button variant="outline" onClick={() => void handleTest()} disabled={testState.status === "loading"}>
              {testState.status === "loading" ? "Testing..." : "Test Connection"}
            </Button>
            {testState.status === "success" ? (
              <span className="text-sm text-green-600 dark:text-green-400">
                OK · {testState.latencyMs}ms{testState.sample ? ` · "${testState.sample}"` : ""}
              </span>
            ) : null}
            {testState.status === "error" ? (
              <span className="max-w-64 truncate text-sm text-destructive" title={testState.message}>
                {testState.message}
              </span>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <DashboardCard
        title="Credit Balance"
        description="Remaining credits on the cloud provider"
        action={
          <Button variant="ghost" size="icon" onClick={loadBalance} disabled={balanceLoading} aria-label="Refresh balance">
            <RefreshCwIcon className={balanceLoading ? "size-4 animate-spin" : "size-4"} />
          </Button>
        }
        cardClassName="lg:col-span-2"
      >
        {balanceLoading && !balance ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <ZapIcon className="size-4 animate-pulse" />
            Checking balance...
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
              ? " Local models (Ollama, LM Studio) have no credit balance."
              : ""}
          </p>
        )}
      </DashboardCard>
    </div>
  );
}
