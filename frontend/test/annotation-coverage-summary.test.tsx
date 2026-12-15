import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AnnotationCoverageSummary } from "@/modules/review/components/workspace/annotation-coverage-summary";
import { ReviewWorkspaceFooter } from "@/modules/review/components/workspace/review-workspace-footer";
import { computeCopilotWarnings } from "@/modules/syllabus/utils/copilot-warnings";
import { TooltipProvider } from "@/shared/components/ui/tooltip";
import type { SyllabusContents, TemplateStructure } from "@/shared/types/syllabus";

afterEach(cleanup);

// Same minimal structure/contents builders as copilot-warnings.test.ts.
const structure = {
  loops: [
    {
      name: "learning_plan",
      semantic: { id: "plan", role: "learning_plan", confirmed: true },
      fields: [
        { name: "time_frame_contact_hours", semantic: { id: "week", role: "week_range", confirmed: true } },
        { name: "content_area", semantic: { id: "content", role: "learning_content", confirmed: true } },
      ],
    },
    {
      name: "assessment",
      semantic: { id: "assessment", role: "rubric", confirmed: true },
      fields: [{ name: "task", semantic: { id: "task", role: "assessment", confirmed: true } }],
    },
  ],
  variables: [
    { name: "suggested_additional_references", semantic: { id: "refs", role: "references", confirmed: true } },
  ],
} as unknown as TemplateStructure;

const contentsWith = (topicText: string): SyllabusContents => ({
  learning_plan: [{ time_frame_contact_hours: "Week 1", content_area: topicText, _sdgIds: '["SDG4"]' }],
  assessment: [{ task: "Quiz" }],
  suggested_additional_references: "Kurose, J. (2021). Computer Networking.",
}) as unknown as SyllabusContents;

const PLAIN_TOPIC = "<p>Introduction to computing systems and networks.</p>";
const MARKED_TOPIC =
  '<p>Intro <span data-annotation="sdg">quality education</span> and ' +
  '<span data-annotation="gad">gender equality</span> plus ' +
  '<span data-annotation="ai">responsible AI use</span>.</p>';

const renderSummary = (contents: SyllabusContents) =>
  render(
    <TooltipProvider>
      <AnnotationCoverageSummary contents={contents} />
    </TooltipProvider>,
  );

describe("AnnotationCoverageSummary", () => {
  it("renders nothing when the syllabus has text but zero marks", () => {
    const { container } = renderSummary(contentsWith(PLAIN_TOPIC));
    expect(container.innerHTML).toBe("");
    expect(screen.queryByText("Highlights")).toBeNull();
    expect(screen.queryByText("none yet")).toBeNull();
  });

  it("renders the label and per-dimension counts when at least one mark exists", () => {
    renderSummary(contentsWith(MARKED_TOPIC));
    expect(screen.getByText("Highlights")).toBeTruthy();
    expect(screen.getByText("SDG")).toBeTruthy();
    expect(screen.getByText("GAD")).toBeTruthy();
    expect(screen.getByText("AI")).toBeTruthy();
    expect(screen.getAllByText("1")).toHaveLength(3);
  });

  it("counts a configured custom dimension when dimensions are supplied", () => {
    const marked =
      '<p>Intro <span data-annotation="dei">inclusive teams</span> and ' +
      '<span data-annotation="dei">diverse voices</span>.</p>';
    render(
      <TooltipProvider>
        <AnnotationCoverageSummary
          contents={contentsWith(marked)}
          dimensions={[
            { key: "sdg", label: "SDG", name: "Sustainable Development Goal", color: "cyan", guidance: "", auto: true, enabled: true, builtin: true },
            { key: "gad", label: "GAD", name: "Gender and Development", color: "yellow", guidance: "", auto: true, enabled: true, builtin: true },
            { key: "ai", label: "AI", name: "Artificial Intelligence", color: "green", guidance: "", auto: true, enabled: true, builtin: true },
            { key: "dei", label: "DEI", name: "Diversity, Equity and Inclusion", color: "magenta", guidance: "", auto: true, enabled: true, builtin: false },
          ]}
        />
      </TooltipProvider>,
    );
    expect(screen.getByText("DEI")).toBeTruthy();
    expect(screen.getByText("2")).toBeTruthy();
  });

  it("hides a disabled dimension that carries no marks and keeps one that does", () => {
    const marked = '<p>Intro <span data-annotation="dei">inclusive teams</span>.</p>';
    const { rerender } = render(
      <TooltipProvider>
        <AnnotationCoverageSummary
          contents={contentsWith(marked)}
          dimensions={[
            { key: "sdg", label: "SDG", name: "Sustainable Development Goal", color: "cyan", guidance: "", auto: true, enabled: true, builtin: true },
            { key: "gad", label: "GAD", name: "Gender and Development", color: "yellow", guidance: "", auto: true, enabled: true, builtin: true },
            { key: "ai", label: "AI", name: "Artificial Intelligence", color: "green", guidance: "", auto: true, enabled: true, builtin: true },
            { key: "dei", label: "DEI", name: "Diversity, Equity and Inclusion", color: "magenta", guidance: "", auto: true, enabled: false, builtin: false },
            { key: "green_it", label: "Green IT", name: "Sustainable computing", color: "blue", guidance: "", auto: true, enabled: false, builtin: false },
          ]}
        />
      </TooltipProvider>,
    );
    // Disabled but marked: the legend still has to explain the mark on the page.
    expect(screen.getByText("DEI")).toBeTruthy();
    // Disabled and unmarked: no dot, no count, nothing to explain.
    expect(screen.queryByText("Green IT")).toBeNull();
    rerender(
      <TooltipProvider>
        <AnnotationCoverageSummary
          contents={contentsWith(marked)}
          dimensions={[
            { key: "sdg", label: "SDG", name: "Sustainable Development Goal", color: "cyan", guidance: "", auto: true, enabled: true, builtin: true },
            { key: "gad", label: "GAD", name: "Gender and Development", color: "yellow", guidance: "", auto: true, enabled: true, builtin: true },
            { key: "ai", label: "AI", name: "Artificial Intelligence", color: "green", guidance: "", auto: true, enabled: true, builtin: true },
            { key: "dei", label: "DEI", name: "Diversity, Equity and Inclusion", color: "magenta", guidance: "", auto: true, enabled: false, builtin: false },
            { key: "green_it", label: "Green IT", name: "Sustainable computing", color: "blue", guidance: "", auto: true, enabled: true, builtin: false },
          ]}
        />
      </TooltipProvider>,
    );
    // Enabled with no marks still shows its zero, matching the coverage counts.
    expect(screen.getByText("Green IT")).toBeTruthy();
    expect(screen.getAllByText("0").length).toBeGreaterThan(0);
  });

  it("lists marks whose dimension is gone, so the counts still add up", () => {
    // Reviewer probe: dei + sdg marks stored, but settings only define sdg/gad/ai.
    const marked =
      '<p><span data-annotation="dei">inclusive teams</span> and ' +
      '<span data-annotation="sdg">quality education</span>.</p>';
    const { container } = render(
      <TooltipProvider>
        <AnnotationCoverageSummary
          contents={contentsWith(marked)}
          dimensions={[
            { key: "sdg", label: "SDG", name: "Sustainable Development Goal", color: "cyan", guidance: "", auto: true, enabled: true, builtin: true },
            { key: "gad", label: "GAD", name: "Gender and Development", color: "yellow", guidance: "", auto: true, enabled: true, builtin: true },
            { key: "ai", label: "AI", name: "Artificial Intelligence", color: "green", guidance: "", auto: true, enabled: true, builtin: true },
          ]}
        />
      </TooltipProvider>,
    );
    // The orphan key is labelled by its own key, upper case, in the light-gray
    // swatch class. The chip uses the swatch tokens, never the pastel mark class
    // that paints marked text.
    const orphan = screen.getByText("DEI").closest("span");
    expect(orphan).toBeTruthy();
    expect(orphan?.parentElement?.innerHTML).toContain("annotation-swatch-lightGray");
    expect(orphan?.parentElement?.innerHTML).not.toContain("annotation-color-");
    expect(orphan?.textContent).toContain("1");
    // Every stored mark is still on the footer: 1 sdg + 1 dei, no mark lost.
    const counts = [...container.querySelectorAll("span.tabular-nums")].map(node => Number(node.textContent));
    expect(counts.reduce((sum, value) => sum + value, 0)).toBe(2);
    expect(counts).toContain(0);
  });

  it("keeps an orphan-only document visible instead of hiding the summary", () => {
    const onlyOrphan = '<p><span data-annotation="dei">inclusive teams</span></p>';
    render(
      <TooltipProvider>
        <AnnotationCoverageSummary
          contents={contentsWith(onlyOrphan)}
          dimensions={[
            { key: "sdg", label: "SDG", name: "Sustainable Development Goal", color: "cyan", guidance: "", auto: true, enabled: true, builtin: true },
            { key: "gad", label: "GAD", name: "Gender and Development", color: "yellow", guidance: "", auto: true, enabled: true, builtin: true },
            { key: "ai", label: "AI", name: "Artificial Intelligence", color: "green", guidance: "", auto: true, enabled: true, builtin: true },
          ]}
        />
      </TooltipProvider>,
    );
    expect(screen.getByText("Highlights")).toBeTruthy();
    expect(screen.getByText("DEI")).toBeTruthy();
  });

  it("renders nothing for an unmarked document with empty settings, and never crashes", () => {
    const { container } = render(
      <TooltipProvider>
        <AnnotationCoverageSummary contents={contentsWith(PLAIN_TOPIC)} dimensions={[]} />
      </TooltipProvider>,
    );
    expect(container.innerHTML).toBe("");
    // Empty settings with a mark still falls back to the built-ins plus the
    // orphan row, so the counts never disappear.
    const marked = '<p><span data-annotation="dei">inclusive teams</span></p>';
    render(
      <TooltipProvider>
        <AnnotationCoverageSummary contents={contentsWith(marked)} dimensions={[]} />
      </TooltipProvider>,
    );
    expect(screen.getByText("DEI")).toBeTruthy();
  });
});

describe("ReviewWorkspaceFooter highlights wrapper", () => {
  const footerProps = {
    status: "APPROVED",
    isPending: false,
    draftCommentCount: 0,
    submitting: false,
    onSendRevision: vi.fn(),
    onApprove: vi.fn(),
  };

  it("collapses the mt-1 wrapper when the summary renders nothing", () => {
    const { container } = render(
      <TooltipProvider>
        <ReviewWorkspaceFooter
          {...footerProps}
          highlights={<AnnotationCoverageSummary contents={contentsWith(PLAIN_TOPIC)} />}
        />
      </TooltipProvider>,
    );
    const wrapper = [...container.querySelectorAll("div")].find((div) =>
      div.className.split(/\s+/).includes("empty:hidden"),
    );
    expect(wrapper).toBeTruthy();
    expect(wrapper?.className.split(/\s+/)).toContain("mt-1");
  });
});

describe("computeCopilotWarnings annotation warning", () => {
  it("never returns an 'annotations' warning for text with no marks", () => {
    const warnings = computeCopilotWarnings({
      contents: contentsWith(PLAIN_TOPIC),
      structure,
      termWeeks: 1,
    });
    expect(warnings.some((warning) => (warning.id as string) === "annotations")).toBe(false);
  });
});
