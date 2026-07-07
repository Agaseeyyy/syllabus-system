import type { CopilotContext } from "@/modules/syllabus/types/ai-copilot";

export const CONTEXT_COPY: Record<
  CopilotContext,
  { title: string; description: string }
> = {
  framework: {
    title: "Course outcome suggestions",
    description:
      "Generate course outcomes from the fixed program outcomes for this syllabus.",
  },
  tlm: {
    title: "TLM alignment ideas",
    description:
      "Regenerate the teaching-learning matrix from the course context and current outcomes.",
  },
  requirements: {
    title: "Course requirement ideas",
    description:
      "Generate course requirements that keep assessment evidence aligned with outcomes.",
  },
  resources: {
    title: "Reference suggestions",
    description:
      "Generate updated references for the current syllabus draft.",
  },
  unsupported: {
    title: "AI suggestions",
    description:
      "Open Curriculum Framework, TLM, or Course Requirements to see context-aware suggestions.",
  },
};
