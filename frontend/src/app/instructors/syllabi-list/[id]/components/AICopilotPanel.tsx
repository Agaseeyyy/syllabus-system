"use client";

import * as React from "react";
import { motion, AnimatePresence } from "motion/react";
import { Check, RefreshCw, Send, Sparkles } from "lucide-react";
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
import { cardItem, staggerContainer } from "@/lib/animations";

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
    <motion.div
      variants={cardItem}
      whileHover={{ y: -2, boxShadow: "0 4px 16px rgba(0,0,0,0.06)" }}
      transition={{ duration: 0.2 }}
      layout
    >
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
          <AnimatePresence mode="wait">
            {editing ? (
              <motion.div
                key="editing"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
              >
                <Textarea
                  autoFocus
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  rows={4}
                  className="text-sm resize-none leading-relaxed"
                />
              </motion.div>
            ) : (
              <motion.p
                key="viewing"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                className="text-sm text-muted-foreground leading-relaxed"
              >
                &ldquo;{draft}&rdquo;
              </motion.p>
            )}
          </AnimatePresence>

          <div className="flex gap-2">
            <motion.div className="flex-1" whileTap={{ scale: 0.97 }}>
              <Button
                className={cn(
                  "w-full gap-1.5 text-xs",
                  accepted && "bg-chart-2 hover:bg-chart-2/90 border-chart-2",
                )}
                onClick={handleAccept}
              >
                <Check data-icon="inline-start" />
                {accepted ? "Accepted" : "Accept"}
              </Button>
            </motion.div>
            <motion.div whileTap={{ scale: 0.97 }}>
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
            </motion.div>
          </div>
        </CardContent>
      </Card>
    </motion.div>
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
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.15, ease: "easeOut" }}
        >
          <div className="mb-1 flex items-center gap-2">
            <motion.div
              animate={{ rotate: [0, 15, -15, 0] }}
              transition={{ duration: 2, repeat: Infinity, repeatDelay: 5 }}
            >
              <Sparkles className="size-4 text-primary" />
            </motion.div>
            <h3 className="text-sm font-bold text-foreground">AI Co-pilot</h3>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Context aware suggestions based on course description.
          </p>
        </motion.div>
      </SidebarHeader>

      <SidebarContent className="overflow-y-auto">
        <motion.div
          className="flex flex-col gap-3"
          variants={staggerContainer}
          initial="hidden"
          animate="visible"
        >
          <SidebarGroup className="p-3">
            <SidebarGroupContent className="flex flex-col gap-3">
              <AnimatePresence initial={false}>
                {suggestions.map((s) => (
                  <AISuggestionCard
                    key={s.id}
                    suggestion={s}
                    onAccept={onInject}
                  />
                ))}
              </AnimatePresence>

              <div className="flex justify-center pt-1">
                <motion.div
                  whileHover={{ scale: 1.04 }}
                  whileTap={{ scale: 0.96 }}
                >
                  <Button
                    variant="ghost"
                    onClick={() => setSuggestions(INITIAL_AI_SUGGESTIONS)}
                    className="gap-1.5 text-xs text-primary hover:text-primary hover:bg-primary/10"
                  >
                    <motion.span
                      animate={{
                        rotate:
                          suggestions === INITIAL_AI_SUGGESTIONS ? 0 : 360,
                      }}
                      transition={{ duration: 0.4 }}
                    >
                      <RefreshCw data-icon="inline-start" />
                    </motion.span>
                    Regenerate Ideas
                  </Button>
                </motion.div>
              </div>
            </SidebarGroupContent>
          </SidebarGroup>
        </motion.div>
      </SidebarContent>

      <SidebarFooter className="border-t border-border p-3">
        <motion.div
          className="flex items-center gap-2"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.2, ease: "easeOut" }}
        >
          <Input
            placeholder="Ask AI to refine or suggest…"
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleChatSend();
            }}
            className="flex-1 text-sm"
          />
          <motion.div whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }}>
            <Button
              size="icon"
              className="shrink-0"
              onClick={handleChatSend}
              disabled={!chatInput.trim()}
            >
              <Send />
            </Button>
          </motion.div>
        </motion.div>
      </SidebarFooter>
    </Sidebar>
  );
}
