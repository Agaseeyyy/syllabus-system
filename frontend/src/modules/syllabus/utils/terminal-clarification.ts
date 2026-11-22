import type {
  TerminalClarificationAction,
  TerminalClarificationChoice,
  TerminalClarificationKind,
  TerminalClarification,
} from "../types/ai";

/**
 * handoff §50 — rerun semantics for PROMPT-ONLY (terminal-level) clarifications.
 * Pure helpers so the payload shape is testable without booting the poll loop.
 *
 * Books are intentionally NOT carried here: runGenerate's default already
 * reuses the panel's current targetBooks, which the failed run did not change,
 * so every rerun keeps the same books as the request that conflicted.
 */

/** Rerun options consumed by useDraftSyllabusAi.runGenerate. */
export type TerminalClarificationRerun = {
  instruction: string;
  runOptions: {
    includeKeys?: string[];
    ignoreSelection?: boolean;
    /** Clarification reruns are never Scope "Auto"; they carry an explicit intent. */
    auto?: boolean;
  };
};

/**
 * A full-regeneration rerun must be GENUINELY whole-document. The §43 guard
 * re-narrows any instruction that merely repeats the bounded request, so the
 * whole-document commitment leads and the original intent follows explicitly
 * as within-document intent, never as a section-only scope.
 */
export function wholeDocumentInstruction(original: string | null | undefined): string {
  const intent = (original ?? "").trim();
  const base = "Regenerate the complete syllabus in full.";
  if (!intent) return base;
  return `${base} Within that whole-document regeneration, apply this intent (not as a section-only change): ${intent}`;
}

export function buildTerminalClarificationRerun(
  choice: TerminalClarificationChoice,
  latestRequest: string | null,
): TerminalClarificationRerun {
  if (choice.kind === "section_choice") {
    // §73: the SAME instruction, re-run as a segment bounded to the ONE section
    // the instructor picked. Books/context and baseUpdatedAt are untouched:
    // runGenerate preserves the panel's books and the current draft baseline.
    const { instruction, options } = choice.action;
    const chosen = options.find(option => option.key === choice.optionKey) ?? options[0];
    return {
      instruction: instruction ?? latestRequest ?? "",
      runOptions: { includeKeys: chosen ? [chosen.key] : [choice.optionKey] },
    };
  }
  if (choice.kind === "full_mode_conflict") {
    const { routedKeys, instruction } = choice.action;
    if (choice.intent === "narrow") {
      // Segment run on the routed keys, same instruction and same books.
      return { instruction: instruction ?? latestRequest ?? "", runOptions: { includeKeys: [...routedKeys] } };
    }
    // ignoreSelection forces scoped=[] -> mode "full" in runGenerate. Send an
    // explicit auto:false so this is a genuine whole-document commitment and
    // the backend's narrow-instruction guard still owns this path.
    return { instruction: wholeDocumentInstruction(instruction ?? latestRequest), runOptions: { ignoreSelection: true, auto: false } };
  }

  // scope_conflict — instruction is unchanged; only the selection changes.
  const { requestedKeys, currentSelection } = choice.action;
  const includeKeys = choice.intent === "change_selection"
    ? [...requestedKeys]
    : [...currentSelection, ...requestedKeys];
  return { instruction: latestRequest ?? "", runOptions: { includeKeys } };
}

/** Human-readable button labels, kept here so component + tests agree. */
export function terminalClarificationLabels(
  kind: TerminalClarificationKind,
  action: TerminalClarificationAction,
): { primary: string; secondary: string } {
  if (kind === "full_mode_conflict" && action.type === "full_mode_conflict") {
    const keys = action.routedKeys.join(", ");
    return { primary: `Continue as ${keys} change`, secondary: "Continue as full regeneration" };
  }
  if (kind === "scope_conflict" && action.type === "scope_conflict") {
    const keys = action.requestedKeys.join(", ");
    return { primary: `Change selection to ${keys}`, secondary: `Add ${keys} to my selection` };
  }
  return { primary: "", secondary: "" };
}

export function isKnownTerminalClarification(value: TerminalClarification | null | undefined): boolean {
  if (!value || !value.action) return false;
  if (value.kind !== value.action.type) return false;
  if (value.kind === "full_mode_conflict" || value.kind === "scope_conflict") return true;
  return value.kind === "section_choice"
    && value.action.type === "section_choice"
    && Array.isArray(value.action.options)
    && value.action.options.length > 0
    && value.action.options.every(option =>
      typeof option?.key === "string" && option.key.length > 0
      && typeof option?.label === "string" && option.label.length > 0);
}
