"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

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
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/shared/components/ui/input-group";
import { Label } from "@/shared/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
import {
  AlertCircleIcon,
  CheckCircle2Icon,
  EyeIcon,
  EyeOffIcon,
  RefreshCwIcon,
} from "lucide-react";
import { toast } from "sonner";

import { updateAiConfig } from "@/modules/admin/actions/update-ai-config.action";
import { testAiConnection } from "@/modules/admin/actions/test-ai-connection.action";
import { getAiBalance } from "@/modules/admin/actions/get-ai-balance.action";
import { AiBalanceCard } from "@/modules/admin/components/ai-balance-card";
import type {
  AiBalanceResult,
  AiPublicConfig,
} from "@/modules/admin/data/get-ai-config";

function SourceBadge({ source }: { source: "db" | "env" | "default" }) {
  const label = source === "db" ? "DB override" : source === "default" ? "default" : "from env";
  return (
    <Badge variant={source === "db" ? "default" : "secondary"}>
      {label}
    </Badge>
  );
}

function parseAiErrorMessage(raw: string): { title: string; message: string } {
  if (!raw) return { title: "Connection test failed", message: "An unexpected error occurred." };

  const jsonMatch = raw.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]);
      const extracted =
        parsed?.error?.message ||
        parsed?.message ||
        (typeof parsed?.error === "string" ? parsed.error : null);
      if (extracted) {
        const prefix = raw.slice(0, jsonMatch.index).trim().replace(/:$/, "");
        return {
          title: prefix || "Connection test failed",
          message: String(extracted).trim(),
        };
      }
    } catch {}
  }

  return { title: "Connection test failed", message: raw };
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
  const [dailyGenerationLimit, setDailyGenerationLimit] = useState(String(config.dailyGenerationLimit));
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
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadBalance();
  }, []);

  function handleSave() {
    const limit = Number(dailyGenerationLimit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 1000) {
      toast.error("Daily generation limit must be a whole number between 1 and 1000.");
      return;
    }
    startTransition(async () => {
      const input: Parameters<typeof updateAiConfig>[0] = {
        provider,
        model,
        baseUrl,
        dailyGenerationLimit: limit,
      };
      if (apiKey.trim()) input.apiKey = apiKey.trim();
      const result = await updateAiConfig(input);
      if (result.ok) {
        toast.success("Saved AI configuration. New generations use it immediately.");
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
        toast.success(`Connection successful (${result.result.latencyMs}ms)`);
      } else {
        const errorMsg = result.result.error ?? "Connection failed";
        setTestState({
          status: "error",
          message: errorMsg,
        });
        toast.error(`Connection failed: ${errorMsg}`);
      }
    } else {
      setTestState({ status: "error", message: result.error });
      toast.error(`Connection failed: ${result.error}`);
    }
  }

  function handleClearKey() {
    startTransition(async () => {
      const result = await updateAiConfig({ apiKey: null });
      if (result.ok) {
        toast.success("Cleared stored API key. The system will use the environment key.");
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
    dailyGenerationLimit !== String(config.dailyGenerationLimit) ||
    apiKey.trim().length > 0;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
      <Card className="lg:col-span-3">
        <CardHeader>
          <CardTitle>
            LLM Provider Configuration
          </CardTitle>
          <CardDescription>
            Overrides the server environment for AI features. Saved values are
            stored in the database and take effect immediately.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="llm-provider">Provider</Label>
                <SourceBadge source={config.source.provider} />
              </div>
              <Input
                id="llm-provider"
                value={provider}
                onChange={(e) => {
                  setProvider(e.target.value);
                  if (testState.status !== "idle") setTestState({ status: "idle" });
                }}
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
                onChange={(e) => {
                  setModel(e.target.value);
                  if (testState.status !== "idle") setTestState({ status: "idle" });
                }}
                placeholder="deepseek-chat"
              />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="daily-generation-limit">Daily generation limit</Label>
              <SourceBadge source={config.source.dailyGenerationLimit} />
            </div>
            <Input
              id="daily-generation-limit"
              type="number"
              min={1}
              max={1000}
              step={1}
              value={dailyGenerationLimit}
              onChange={(e) => setDailyGenerationLimit(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Per user, resets at midnight Asia/Manila. Admins are exempt.
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="llm-base-url">Base URL</Label>
              <SourceBadge source={config.source.baseUrl} />
            </div>
            <Input
              id="llm-base-url"
              value={baseUrl}
              onChange={(e) => {
                setBaseUrl(e.target.value);
                if (testState.status !== "idle") setTestState({ status: "idle" });
              }}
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
            <InputGroup>
              <InputGroupInput
                id="llm-api-key"
                type={showKey ? "text" : "password"}
                value={apiKey}
                onChange={(e) => {
                  setApiKey(e.target.value);
                  if (testState.status !== "idle") setTestState({ status: "idle" });
                }}
                placeholder={
                  config.hasApiKey
                    ? `Saved: ${config.apiKeyMasked}. Leave empty to keep.`
                    : "No key configured"
                }
                autoComplete="off"
              />
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  type="button"
                  size="icon-xs"
                  onClick={() => setShowKey((v) => !v)}
                  aria-label={showKey ? "Hide key" : "Show key"}
                >
                  {showKey ? <EyeOffIcon /> : <EyeIcon />}
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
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
                "Leave empty to keep the current value."
              )}
            </p>
          </div>

          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={handleSave} disabled={isPending || !hasChanges}>
                {isPending ? "Saving…" : "Save Configuration"}
              </Button>
              <Button
                variant="outline"
                onClick={() => void handleTest()}
                disabled={testState.status === "loading"}
              >
                {testState.status === "loading" ? (
                  <>
                    <RefreshCwIcon className="mr-2 size-4 animate-spin" />
                    Testing Connection…
                  </>
                ) : (
                  "Test Connection"
                )}
              </Button>
            </div>

            {testState.status === "success" ? (
              <Alert>
                <CheckCircle2Icon className="size-4 text-chart-2" />
                <AlertTitle>
                  <span className="text-chart-2">Connection successful</span>
                </AlertTitle>
                <AlertDescription>
                  <div className="flex flex-col gap-1.5">
                    <span>
                      Provider responded in <span className="font-semibold text-foreground">{testState.latencyMs}ms</span>.
                    </span>
                    {testState.sample ? (
                      <span className="font-mono text-xs bg-background/70 px-2 py-1 rounded border border-border/60 text-foreground/80 break-all select-all">
                        Sample: {testState.sample}
                      </span>
                    ) : null}
                  </div>
                </AlertDescription>
              </Alert>
            ) : null}

            {testState.status === "error" ? (() => {
              const err = parseAiErrorMessage(testState.message);
              return (
                <Alert variant="destructive">
                  <AlertCircleIcon className="size-4 text-destructive" />
                  <AlertTitle className="break-words">
                    {err.title}
                  </AlertTitle>
                  <AlertDescription className="min-w-0 wrap-anywhere break-all sm:break-words mt-0.5">
                    {err.message}
                  </AlertDescription>
                </Alert>
              );
            })() : null}
          </div>
        </CardContent>
      </Card>

      <div className="h-full lg:col-span-2">
        <AiBalanceCard
          balance={balance}
          loading={balanceLoading}
          provider={config.provider}
          onRefresh={loadBalance}
        />
      </div>
    </div>
  );
}
