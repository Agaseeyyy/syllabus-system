import type { EditableSyllabusSection } from "@/modules/syllabus/types";
import type { ProgramOutcome } from "@/shared/lib/program-outcomes";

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

export type { ProgramOutcome };
