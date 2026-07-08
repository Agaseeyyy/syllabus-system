import type { ProgramOutcome } from "@/shared/lib/program-outcomes";

import type { EditableSyllabusSection } from "./editor";
import type { SyllabusContents } from "./syllabus";

export type CopilotContext =
  | "framework"
  | "tlm"
  | "requirements"
  | "resources"
  | "unsupported";

export type AICopilotPanelProps = {
  activeSection?: EditableSyllabusSection;
  selectedProgramOutcomes: ProgramOutcome[];
  fullDraftInstruction: string;
  onFullDraftInstructionChange: (value: string) => void;
  isGeneratingFull: boolean;
  isInlineSectionGenerating: boolean;
  pendingSectionCount: number;
  onGenerateFullDraft: () => Promise<boolean>;
  onAcceptAllPending: () => void;
  fullDraftReviewBannerCount: number | null;
  onDismissFullDraftBanner: () => void;
  onReviewSuggestions: () => void;
};

export type SyllabusAiSuggestion = {
  mode: "full" | "section";
  targetSection?: string;
  suggestion: Partial<SyllabusContents>;
  sources?: { title: string; uri: string }[];
};

export type ReplaceContentConfirm = {
  title: string;
  description: string;
  onConfirm: () => void;
};

export type { ProgramOutcome };
