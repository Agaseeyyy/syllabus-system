import * as React from "react";
import { Check, RefreshCw, Send, Sparkles } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
      <CardHeader className="p-4 pb-2 space-y-0">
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

      <CardContent className="px-4 pb-4 space-y-3">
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
            "{draft}"
          </p>
        )}

        <div className="flex gap-2">
          <Button
            size="sm"
            className={cn(
              "flex-1 gap-1.5 h-8 text-xs",
              accepted && "bg-chart-2 hover:bg-chart-2/90 border-chart-2",
            )}
            onClick={handleAccept}
          >
            <Check className="size-3.5" />
            {accepted ? "Accepted" : "Accept"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className={cn(
              "h-8 text-xs px-3",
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
    <div
      className="hidden lg:flex flex-col border-l border-border bg-background"
      style={{ width: "18rem" } as React.CSSProperties}
    >
      <div className="px-4 py-4 border-b border-border shrink-0">
        <div className="flex items-center gap-2 mb-1">
          <Sparkles className="size-4 text-primary" />
          <h3 className="text-sm font-bold text-foreground">AI Co-pilot</h3>
        </div>
        <p className="text-xs text-muted-foreground leading-relaxed">
          Context aware suggestions based on course description.
        </p>
      </div>

      <ScrollArea className="flex-1">
        <div className="px-3 py-3 space-y-3">
          {suggestions.map((s) => (
            <AISuggestionCard key={s.id} suggestion={s} onAccept={onInject} />
          ))}

          <div className="flex justify-center pt-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSuggestions(INITIAL_AI_SUGGESTIONS)}
              className="gap-1.5 text-xs text-primary hover:text-primary hover:bg-primary/10"
            >
              <RefreshCw className="size-3" />
              Regenerate Ideas
            </Button>
          </div>
        </div>
      </ScrollArea>

      <div className="shrink-0 border-t border-border p-3">
        <div className="flex items-center gap-2">
          <Input
            placeholder="Ask AI to refine or suggest…"
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleChatSend();
            }}
            className="flex-1 h-9 text-sm"
          />
          <Button
            size="icon"
            className="size-9 shrink-0"
            onClick={handleChatSend}
            disabled={!chatInput.trim()}
          >
            <Send className="size-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
