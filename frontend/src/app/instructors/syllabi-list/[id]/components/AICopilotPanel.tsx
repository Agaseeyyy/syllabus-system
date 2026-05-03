"use client";

import { Check, RefreshCw, Send, Sparkles } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
} from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";
import { INITIAL_AI_SUGGESTIONS } from "../data";
import type { AISuggestion } from "../types";

// ─── AI Suggestion Card ───────────────────────────────────────────────────────

function AISuggestionCard({
  suggestion,
  onAccept,
}: {
  suggestion: AISuggestion;
  onAccept: (text: string) => void;
}) {
  const [accepted, setAccepted] = React.useState(false);
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(suggestion.text);

  function handleAccept() {
    onAccept(draft);
    setAccepted(true);
    setEditing(false);
  }

  return (
    <Card className="border-border bg-card shadow-none">
      <CardHeader className="gap-0 p-4 pb-2">
        {suggestion.relevance && (
          <div className="flex justify-end mb-2">
            <Badge className="bg-chart-2/20 text-chart-2 border-chart-2/30 text-[10px] font-semibold">
              {suggestion.relevance}
            </Badge>
          </div>
        )}
        <CardTitle className="text-xs font-semibold text-foreground">
          Proposed Outcome
        </CardTitle>
      </CardHeader>

      <CardContent className="flex flex-col gap-3 px-4 pb-4">
        {editing ? (
          <Textarea
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={4}
            className="text-sm resize-none leading-relaxed"
          />
        ) : (
          <p className="text-sm text-muted-foreground leading-relaxed">
            &ldquo;{draft}&rdquo;
          </p>
        )}

        <div className="flex gap-2">
          <Button
            className={cn(
              "w-full gap-1.5 text-xs flex-1",
              accepted && "bg-chart-2 hover:bg-chart-2/90 border-chart-2",
            )}
            onClick={handleAccept}
          >
            <Check data-icon="inline-start" />
            {accepted ? "Accepted" : "Accept"}
          </Button>
          <Button
            variant="outline"
            className={cn(
              "text-xs",
              editing && "border-primary text-primary",
            )}
            onClick={() => setEditing((v) => !v)}
          >
            {editing ? "Done" : "Edit"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

// ─── AI Co-pilot Panel ────────────────────────────────────────────────────────

export function AICopilotPanel({
  onInject,
}: {
  onInject: (text: string) => void;
}) {
  const [chatInput, setChatInput] = React.useState("");
  const [suggestions, setSuggestions] = React.useState<AISuggestion[]>(
    INITIAL_AI_SUGGESTIONS,
  );

  function handleChatSend() {
    const trimmed = chatInput.trim();
    if (!trimmed) return;
    setSuggestions((prev) => [
      ...prev,
      { id: Date.now(), relevance: null, text: trimmed },
    ]);
    setChatInput("");
  }

  return (
    <Sidebar
      side="right"
      collapsible="none"
      className="hidden h-full shrink-0 border-l border-border bg-sidebar lg:flex"
      style={
        {
          "--sidebar-width": "18rem",
        } as React.CSSProperties
      }
    >
      <SidebarHeader className="border-b border-border p-4">
        <div className="mb-1 flex items-center gap-2">
          <Sparkles className="size-4 text-primary" />
          <h3 className="text-sm font-bold text-foreground">AI Co-pilot</h3>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Context aware suggestions based on course description.
        </p>
      </SidebarHeader>

      <SidebarContent className="overflow-y-auto">
        <SidebarGroup className="p-3">
          <SidebarGroupContent className="flex flex-col gap-3">
            {suggestions.map((s) => (
              <AISuggestionCard
                key={s.id}
                suggestion={s}
                onAccept={onInject}
              />
            ))}

            <div className="flex justify-center pt-1">
              <Button
                variant="ghost"
                onClick={() => setSuggestions(INITIAL_AI_SUGGESTIONS)}
                className="gap-1.5 text-xs text-primary hover:text-primary hover:bg-primary/10"
              >
                <RefreshCw data-icon="inline-start" />
                Regenerate Ideas
              </Button>
            </div>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="border-t border-border p-3">
        <div className="flex items-center gap-2">
          <Input
            placeholder="Ask AI to refine or suggest…"
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleChatSend();
            }}
            className="flex-1 text-sm"
          />
          <Button
            size="icon"
            className="shrink-0"
            onClick={handleChatSend}
            disabled={!chatInput.trim()}
          >
            <Send />
          </Button>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
