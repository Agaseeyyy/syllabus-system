"use client";

import { useMemo } from "react";
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  Link2Icon,
  Loader2Icon,
  ShieldAlertIcon,
} from "lucide-react";

import type {
  GenerationEvent,
  LinkedUpdateFinding,
  TerminalClarification,
  TerminalClarificationChoice,
} from "@/modules/syllabus/types/ai";
import {
  isKnownTerminalClarification,
  terminalClarificationLabels,
} from "@/modules/syllabus/utils/terminal-clarification";
import { Button } from "@/shared/components/ui/button";
import { cn } from "@/shared/utils/utils";

/**
 * Derives the live narration line from the event stream — first-person
 * agent voice ("Searching the campus library…"), the way Gemini /
 * NotebookLM narrate phases. Events are the transport; THIS is the user
 * interface. Returns null before there's anything to say.
 */
function narrateFromEvents(events: GenerationEvent[]): string | null {
  if (!events || events.length === 0) return null;
  const types = events.map((event) => event.type);
  if (types.includes("guard_rejected")) return null; // terminal — card handles it
  if (types.includes("done")) return null;
  if (types.includes("failed")) return null;
  if (types.includes("aligned")) {
    return "The system matches weekly readings to catalog books…";
  }
  if (types.includes("repaired")) {
    return "The system restores references from the campus library catalog…";
  }
  const latestGroundingGap = [...events].reverse().find(
    (event) => event.type === "grounding_gap",
  );
  if (latestGroundingGap) {
    // Events are newest-last. Narrate the newest per-week gap so the long
    // evidence-oracle window shows movement instead of one static sentence.
    const message = String(latestGroundingGap.message ?? "")
      .replace(/^Evidence oracle:\s*/i, "")
      .trim();
    return message
      ? `Checking library evidence: ${message}`
      : "The system checks each reference against the campus library catalog…";
  }
  const chunkDone = new Set(
    events.filter((e) => e.type === "chunk_done").map((e) => e.message),
  );
  const referencesDone = [...chunkDone].some((message) => /references/i.test(message));
  if (referencesDone) {
    return "The system finalizes the reading list…";
  }
  if (types.includes("chunk_done")) {
    return "Sections are ready for review below.";
  }
  return "The system reads course details and program outcomes…";
}

function eventFind(events: GenerationEvent[], type: GenerationEvent["type"]) {
  return events.find((event) => event.type === type) ?? null;
}

/**
 * handoff §50 — the two fix-it choices for a PROMPT-ONLY terminal conflict.
 * Rendered only for a known descriptor; unknown/absent kinds fall back to the
 * plain alert text exactly as before. Buttons obey the caller's busy state.
 */
function TerminalClarificationChoices({
  clarification,
  disabled = false,
  onResolve,
}: {
  clarification: TerminalClarification;
  disabled?: boolean;
  onResolve: (choice: TerminalClarificationChoice) => void;
}) {
  if (!isKnownTerminalClarification(clarification)) return null;
  const { kind, action } = clarification;
  // §73: a neutral section choice can offer any number of mapped sections.
  // Each button is the same instruction rebounded to one section; no other
  // terminal surface (progress, red failure) is rendered alongside it.
  if (kind === "section_choice" && action.type === "section_choice") {
    return (
      <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Choose the section SAM should update">
        {action.options.map(option => (
          <Button
            key={option.key}
            variant="outline"
            size="sm"
            disabled={disabled}
            className="h-auto min-h-7 shrink whitespace-normal text-left"
            aria-label={option.label}
            onClick={() => onResolve({ kind, intent: "select_section", action, optionKey: option.key })}
          >
            <span>{option.label}</span>
            {option.recommended ? (
              <span
                aria-hidden
                className="ml-1.5 rounded-full border border-primary/40 bg-primary/10 px-1.5 py-0.5 text-xs font-medium leading-none text-primary"
              >
                Recommended
              </span>
            ) : null}
          </Button>
        ))}
      </div>
    );
  }
  const labels = terminalClarificationLabels(kind, action);
  let choices: TerminalClarificationChoice[];
  if (kind === "full_mode_conflict" && action.type === "full_mode_conflict") {
    choices = [
      { kind, intent: "narrow", action },
      { kind, intent: "full", action },
    ];
  } else if (kind === "scope_conflict" && action.type === "scope_conflict") {
    choices = [
      { kind, intent: "change_selection", action },
      { kind, intent: "add_to_selection", action },
    ];
  } else {
    return null;
  }
  const [primary, secondary] = choices;
  if (!primary || !secondary) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Choose how to continue">
      <Button
        variant="outline"
        size="sm"
        disabled={disabled}
        className="h-auto min-h-7 shrink whitespace-normal text-left"
        onClick={() => onResolve(primary)}
      >
        {labels.primary}
      </Button>
      <Button
        variant="outline"
        size="sm"
        disabled={disabled}
        className="h-auto min-h-7 shrink whitespace-normal text-left"
        onClick={() => onResolve(secondary)}
      >
        {labels.secondary}
      </Button>
    </div>
  );
}

/**
 * A related section the finished edit left behind. Detection upstream is
 * read-only, so this card is the only route from "these rows disagree" to a
 * write, and it states the mismatch instead of claiming anything was changed.
 */
function LinkedUpdateCard({
  finding,
  disabled = false,
  onApply,
  onDismiss,
}: {
  finding: LinkedUpdateFinding;
  disabled?: boolean;
  onApply: (finding: LinkedUpdateFinding) => void;
  onDismiss: () => void;
}) {
  const count = finding.rows.length;
  return (
    <div
      className="mt-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2.5 text-xs leading-snug"
      role="note"
    >
      <div className="flex items-start gap-2">
        <Link2Icon className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-foreground">
            {finding.targetLabel} is out of step with {finding.sourceLabel}
          </p>
          <ul className="mt-1 space-y-0.5 text-foreground/90">
            {finding.rows.map((row) => (
              <li key={row.label} className="truncate" title={finding.action === "rename_mention" ? `${row.label} → ${row.topic}` : `${row.label}: ${row.topic}`}>
                <span className="font-medium text-foreground">{row.label}</span>
                {finding.action === "rename_mention" ? ` → ${row.topic}` : `: ${row.topic}`}
              </li>
            ))}
          </ul>
          <div className="mt-2 flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={disabled} onClick={() => onApply(finding)}>
              {finding.splitRows?.length ? `Split into ${finding.splitRows.length} rows` : `Update ${count} ${count === 1 ? "row" : "rows"}`}
            </Button>
            <Button variant="quiet" size="sm" onClick={onDismiss}>
              Dismiss
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Generation status surface: one narration line while working, one card at
 * the end. Guard rejections render as the actionable sentence itself (the
 * message IS the interface); successes get a single summary line — the
 * audit history stays in the backend, not on the user's screen.
 */
export function GenerationStatus({
  events,
  isBusy = false,
  finalSectionCount,
  hasPendingSuggestions = true,
  clarificationPrompt,
  terminalClarification,
  onResolveTerminalClarification,
  failureMessage,
  reasonCode,
  linkedUpdates,
  onApplyLinkedUpdate,
  onDismissLinkedUpdate,
}: {
  events: GenerationEvent[];
  isBusy?: boolean;
  finalSectionCount?: number;
  hasPendingSuggestions?: boolean;
  clarificationPrompt?: string | null;
  terminalClarification?: TerminalClarification | null;
  onResolveTerminalClarification?: (choice: TerminalClarificationChoice) => void;
  failureMessage?: string | null;
  reasonCode?: string | null;
  linkedUpdates?: LinkedUpdateFinding[];
  onApplyLinkedUpdate?: (finding: LinkedUpdateFinding) => void;
  onDismissLinkedUpdate?: (finding: LinkedUpdateFinding) => void;
}) {
  const guardEvent = eventFind(events, "guard_rejected");
  const guardFlagEvent = eventFind(events, "guard_flagged");
  const noChangesEvent = eventFind(events, "no_changes");
  const doneEvent = noChangesEvent ?? eventFind(events, "done");
  const failedEvent = eventFind(events, "failed");

  const narration = useMemo(
    () => narrateFromEvents(events),
    [events],
  );

  // §72 — ONE state rule: a terminal clarification owns the whole surface.
  // When a known descriptor is present, the clarification card is the only
  // thing rendered: no destructive failure card, no busy narration, no
  // success/scope banners. The hook clears isGenerating/progress alongside it,
  // so the panel's "Generating…" step list disappears in the same commit.
  const hasTerminalClarification = Boolean(
    terminalClarification && isKnownTerminalClarification(terminalClarification),
  );

  // Clarification prompt from AI model. A known PROMPT-ONLY terminal descriptor
  // adds fix-it choice buttons under the same alert; unknown/absent kinds stay
  // plain text exactly as before (backward compatible).
  if (clarificationPrompt) {
    return (
      <div
        className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs leading-snug"
        role="alert"
      >
        <ShieldAlertIcon
          className="mt-0.5 size-4 shrink-0 text-warning"
          aria-hidden
        />
        <div className="min-w-0 flex-1">
          <span className="text-foreground">
            <span className="font-semibold">Clarification needed:</span> {clarificationPrompt}
          </span>
          {hasTerminalClarification && terminalClarification && onResolveTerminalClarification ? (
            <TerminalClarificationChoices
              clarification={terminalClarification}
              disabled={isBusy}
              onResolve={onResolveTerminalClarification}
            />
          ) : null}
        </div>
      </div>
    );
  }

  // §63: a neutral terminal outcome (all requested books already cited). The
  // backend still reports it on the failed-status job for uniform polling, but
  // it is not a defect: render a plain info card, never a destructive alert,
  // and offer no accept/reject/apply action.
  if (reasonCode === "ALREADY_SATISFIED") {
    return (
      <div
        className="flex items-start gap-2 rounded-lg border border-border bg-background/70 px-3 py-2 text-xs leading-snug"
        role="status"
      >
        <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className="text-foreground">
          {failureMessage || failedEvent?.message || "Already satisfied. No changes were needed."}
        </span>
      </div>
    );
  }

  // Policy conformance events (round 13) are advisory like guard flags:
  // bleed/missing render as warning notes with a readable label, the
  // first-pass success renders as a plain status note. Unknown event types
  // never reach these filters, so a new backend event cannot break the panel.
  const policyFailureEvents = events.filter(
    event => event.type === "policy_bleed" || event.type === "policy_clause_missing",
  );
  // The bleed label derives from the field(s) the event names, so a
  // CQI-only bleed is not mislabeled as a course-requirements problem.
  const policyFailureLabel = (event: GenerationEvent): string => {
    if (event.type !== "policy_bleed") return "Mandated-clause check:";
    const namesRequirements = event.message.includes("course_requirements");
    const namesCqi = event.message.includes("continuous_quality_improvement_measures");
    if (namesRequirements && namesCqi) return "Clause check (course requirements, quality mechanisms):";
    if (namesCqi) return "Quality-mechanisms clause check:";
    if (namesRequirements) return "Course-requirements clause check:";
    return "Clause check:";
  };
  const policyFailureBanners = policyFailureEvents.map((event, index) => (
    <div
      key={`${event.type}:${index}`}
      className="mb-2 flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs leading-snug"
      role="note"
    >
      <ShieldAlertIcon className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
      <span className="text-foreground">
        <span className="font-semibold">{policyFailureLabel(event)}</span>{" "}
        {event.message}
      </span>
    </div>
  ));
  // A repaired bleed is informational (round 15): the check fired and the
  // retry cleaned the draft. Rendered as a plain status line, not a warning.
  const policyBleedRepairedEvents = events.filter(event => event.type === "policy_bleed_repaired");
  const policyBleedRepairedBanners = policyBleedRepairedEvents.map((event, index) => (
    <div
      key={`${event.type}:${index}`}
      className="mb-2 flex items-start gap-2 rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-xs leading-snug"
      role="status"
    >
      <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
      <span className="text-foreground">{event.message}</span>
    </div>
  ));
  // An exempted dimension (round 18) is informational too: the check was
  // deliberately suppressed by seeded evidence, which is not a problem.
  const policyBleedExemptEvents = events.filter(event => event.type === "policy_bleed_exempt" || event.type === "policy_clause_unmarked");
  const policyBleedExemptBanners = policyBleedExemptEvents.map((event, index) => (
    <div
      key={`${event.type}:${index}`}
      className="mb-2 flex items-start gap-2 rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-xs leading-snug"
      role="status"
    >
      <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
      <span className="text-foreground">{event.message}</span>
    </div>
  ));
  const policySuccessEvent = eventFind(events, "policy_clauses_present") ?? eventFind(events, "policy_clauses_repaired");
  const policySuccessBanner = policySuccessEvent ? (
    <div
      className="mb-2 flex items-start gap-2 rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-xs leading-snug"
      role="status"
    >
      <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
      <span className="text-foreground">{policySuccessEvent.message}</span>
    </div>
  ) : null;

  // Guard flags are advisory. When an instruction is off-course, generation
  // continues for the course subject and the banner explains why. The banner
  // remains visible after generation completes to explain the result.
  const guardFlagBanner = guardFlagEvent ? (
    <div
      className="mb-2 flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs leading-snug"
      role="note"
    >
      <ShieldAlertIcon
        className="mt-0.5 size-4 shrink-0 text-warning"
        aria-hidden
      />
      <span className="text-foreground">
        {guardFlagEvent.message}{" "}
        <span className="text-muted-foreground">
          You can edit the instruction and generate again.
        </span>
      </span>
    </div>
  ) : null;

  // Terminal states — one card, never a log.
  if (guardEvent) {
    return (
      <div
        className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs leading-snug"
        role="alert"
      >
        <ShieldAlertIcon
          className="mt-0.5 size-4 shrink-0 text-warning"
          aria-hidden
        />
        <span className="text-foreground">{guardEvent.message}</span>
      </div>
    );
  }

  if (failedEvent) {
    return (
      <div
        className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs leading-snug"
        role="alert"
      >
        <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
        <div className="min-w-0 flex-1">
          <span className="text-foreground break-words">
            {failureMessage || failedEvent.message}
          </span>
          {terminalClarification && onResolveTerminalClarification ? (
            <TerminalClarificationChoices
              clarification={terminalClarification}
              disabled={isBusy}
              onResolve={onResolveTerminalClarification}
            />
          ) : null}
        </div>
      </div>
    );
  }

  if (doneEvent && !isBusy) {
    // Once the last suggestion is applied the review prompt is stale; the
    // apply toast is the terminal acknowledgement.
    if (!noChangesEvent && !hasPendingSuggestions && !linkedUpdates?.length) {
      return <>{guardFlagBanner}{policyFailureBanners}{policyBleedRepairedBanners}{policyBleedExemptBanners}{policySuccessBanner}</>;
    }
    const repaired = eventFind(events, "repaired");
    const aligned = eventFind(events, "aligned");
    const summaryParts = [
      finalSectionCount
        ? `${finalSectionCount} section${finalSectionCount === 1 ? "" : "s"} generated`
        : "Draft generated",
    ];
    if (repaired || aligned) summaryParts.push("library references checked");
    return (
      <>
        {guardFlagBanner}
        {policyFailureBanners}
        {policyBleedRepairedBanners}{policyBleedExemptBanners}
        {policySuccessBanner}
        <div
          className="flex items-start gap-2 rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-xs leading-snug"
          role="status"
        >
          <CheckCircle2Icon
            className="mt-0.5 size-4 shrink-0 text-success"
            aria-hidden
          />
          <span className="text-foreground">
            {noChangesEvent ? noChangesEvent.message : `${summaryParts.join(" · ")}. `}
            {!noChangesEvent && (
              <span className="text-muted-foreground">
                Review the suggestions below before you apply them.
              </span>
            )}
          </span>
        </div>
        {linkedUpdates?.map(finding => (
          <LinkedUpdateCard
            key={`${finding.targetSection}:${finding.rows.map(row => row.label).join("|")}`}
            finding={finding}
            disabled={isBusy}
            onApply={onApplyLinkedUpdate ?? (() => {})}
            onDismiss={() => onDismissLinkedUpdate?.(finding)}
          />
        ))}
      </>
    );
  }

  // Working state — only show while actively generating
  if (isBusy) {
    return (
      <>
        {guardFlagBanner}
        {policyFailureBanners}
        {policyBleedRepairedBanners}{policyBleedExemptBanners}
        <div
          className="flex items-center gap-2 rounded-lg px-1 py-1 text-xs text-muted-foreground"
          role="status"
          aria-live="polite"
        >
          <Loader2Icon className="size-3.5 shrink-0 animate-spin" aria-hidden />
          <span className={cn("truncate leading-snug")}>
            {narration ?? "The system reads course details and program outcomes…"}
          </span>
        </div>
      </>
    );
  }

  // Not busy: show advisory banner if one was flagged during prior generation
  if (guardFlagBanner || policyFailureBanners.length || policyBleedRepairedBanners.length || policyBleedExemptBanners.length || policySuccessBanner) {
    return <>{guardFlagBanner}{policyFailureBanners}{policyBleedRepairedBanners}{policyBleedExemptBanners}{policySuccessBanner}</>;
  }

  return null;
}
