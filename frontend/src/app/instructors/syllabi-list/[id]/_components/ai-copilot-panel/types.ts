import type { EditableSyllabusSection } from "../../types";

export type CopilotContext =
  | "framework"
  | "tlm"
  | "requirements"
  | "unsupported";

export type ProgramOutcome = {
  id: string;
  label: string;
  description: string;
};

export type Suggestion = {
  id: string;
  title: string;
  body: string;
  target: CopilotContext;
  tags: string[];
};

export type AICopilotPanelProps = {
  activeSection?: EditableSyllabusSection;
};
