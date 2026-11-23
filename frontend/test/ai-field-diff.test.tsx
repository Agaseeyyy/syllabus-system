import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AiFieldDiff } from "@/modules/syllabus/components/editor/section-ai-diff-parts";
import { comparableAiFieldContent } from "@/modules/syllabus/utils/ai-field-content";

afterEach(cleanup);

const TOPIC = "<p>Analyze scheduling algorithms and evaluate their performance.</p>";
const footer = (labels: string) =>
  `<p data-sdg-focus="true"><strong>SDG Focus:</strong><br>${labels}</p>`;

function assertSdgOnlyDiff(expectedFooter: RegExp) {
  expect(screen.queryByText("Current")).toBeNull();
  expect(screen.queryByText("Suggested")).toBeNull();
  expect(screen.queryByText("Topic text unchanged")).toBeNull();
  expect(screen.queryByText("SDG focus added")).toBeNull();
  expect(screen.queryByText("SDG focus updated")).toBeNull();
  expect(document.querySelector(".line-through")).toBeNull();
  const wrapper = document.querySelector('[data-sdg-only-diff="true"]');
  expect(wrapper).toBeTruthy();
  expect(wrapper!.querySelector("[data-sdg-focus]")).toBeTruthy();
  expect(screen.getAllByText(/Analyze scheduling algorithms/)).toHaveLength(1);
  expect(screen.getByText(expectedFooter)).toBeTruthy();
}

describe("AI field content review", () => {
  it("renders equal visible text neutrally despite imported styles and different markup", () => {
    render(<AiFieldDiff current={'<p style="text-align:left"><strong><em>Week 2 - 3</em></strong></p>'}
      suggested="<div><b><i>Week&nbsp;2 - 3</i></b></div>" onAccept={() => {}} onReject={() => {}} />);
    expect(screen.queryByText("Current")).toBeNull();
    expect(screen.queryByText("Suggested")).toBeNull();
    expect(screen.queryByRole("button", { name: "Accept field" })).toBeNull();
    expect(screen.getByText("Week 2 - 3")).toBeTruthy();
  });

  it("still shows changed content and field actions", () => {
    render(<AiFieldDiff current="Week 2 - 3" suggested="Week 4 - 5"
      onAccept={() => {}} onReject={() => {}} />);
    expect(screen.getByText("Current")).toBeTruthy();
    expect(screen.getByText("Suggested")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Accept field" })).toBeTruthy();
  });

  it("decodes entities and ignores serialization whitespace", () => {
    expect(comparableAiFieldContent("Research & ethics")).toBe(comparableAiFieldContent("<p>Research &amp;  ethics</p>"));
  });

  it("retains table boundaries, spans and list structure", () => {
    expect(comparableAiFieldContent("<table><tr><td>A</td><td>B</td></tr></table>"))
      .not.toBe(comparableAiFieldContent("<table><tr><td>AB</td></tr></table>"));
    expect(comparableAiFieldContent('<table><tr><td colspan="2">A</td></tr></table>'))
      .not.toBe(comparableAiFieldContent("<table><tr><td>A</td></tr></table>"));
    expect(comparableAiFieldContent("<ul><li>A</li></ul>"))
      .not.toBe(comparableAiFieldContent("<ol><li>A</li></ol>"));
  });

  describe("SDG-only review diffs", () => {
    it("renders an added SDG footer as one normal cell with only the footer marked", () => {
      render(<AiFieldDiff current={TOPIC} suggested={TOPIC + footer("(3) Good Health and Well-being")}
        onAccept={() => {}} onReject={() => {}} />);
      assertSdgOnlyDiff(/Good Health and Well-being/);
      expect(screen.getByRole("button", { name: "Accept field" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Reject field" })).toBeTruthy();
    });

    it("renders every SDG-only cell the same way, not just the first row", () => {
      const topics = [
        "<p>Analyze scheduling algorithms.</p>",
        "<p>Evaluate database indexes.</p>",
        "<p>Compare network protocols.</p>",
      ];
      const labels = ["(3) Good Health and Well-being", "(4) Quality Education", "(5) Gender Equality"];
      render(<div>
        {topics.map((topic, index) => (
          <AiFieldDiff key={topic} current={topic} suggested={topic + footer(labels[index])}
            onAccept={() => {}} onReject={() => {}} />
        ))}
      </div>);
      expect(screen.queryByText("Current")).toBeNull();
      expect(screen.queryByText("Suggested")).toBeNull();
      expect(screen.queryByText("Topic text unchanged")).toBeNull();
      expect(screen.queryByText("SDG focus added")).toBeNull();
      expect(screen.queryByText("SDG focus updated")).toBeNull();
      expect(document.querySelector(".line-through")).toBeNull();
      expect(document.querySelectorAll('[data-sdg-only-diff="true"]')).toHaveLength(3);
      expect(document.querySelectorAll("[data-sdg-focus]")).toHaveLength(3);
      labels.forEach(label => expect(screen.getByText(label)).toBeTruthy());
      expect(screen.getAllByRole("button", { name: "Accept field" })).toHaveLength(3);
      expect(screen.getAllByRole("button", { name: "Reject field" })).toHaveLength(3);
    });

    it("keeps the destructive Current/Suggested diff when the topic is reworded as well as annotated", () => {
      render(<AiFieldDiff current={TOPIC} suggested={"<p>Analyze and compare scheduling algorithms.</p>" + footer("(3) Good Health and Well-being")}
        onAccept={() => {}} onReject={() => {}} />);
      expect(screen.getByText("Current")).toBeTruthy();
      expect(screen.getByText("Suggested")).toBeTruthy();
      expect(screen.queryByText("Topic text unchanged")).toBeNull();
      expect(screen.queryByText("SDG focus added")).toBeNull();
      expect(document.querySelector('[data-sdg-only-diff="true"]')).toBeNull();
      expect(document.querySelector(".line-through")).toBeTruthy();
    });

    it("renders a changed footer as the same one-cell marked display", () => {
      render(<AiFieldDiff current={TOPIC + footer("(3) Good Health and Well-being")}
        suggested={TOPIC + footer("(4) Quality Education")}
        onAccept={() => {}} onReject={() => {}} />);
      assertSdgOnlyDiff(/Quality Education/);
      expect(screen.getByRole("button", { name: "Accept field" })).toBeTruthy();
    });

    it("stays neutral when the core and the footer are both equal", () => {
      const value = TOPIC + footer("(3) Good Health and Well-being");
      render(<AiFieldDiff current={value} suggested={value} onAccept={() => {}} onReject={() => {}} />);
      expect(screen.queryByText("Current")).toBeNull();
      expect(screen.queryByText("Suggested")).toBeNull();
      expect(screen.queryByText("Topic text unchanged")).toBeNull();
      expect(screen.queryByText("SDG focus added")).toBeNull();
      expect(document.querySelector('[data-sdg-only-diff="true"]')).toBeNull();
      expect(screen.queryByRole("button", { name: "Accept field" })).toBeNull();
      expect(screen.getByText(/Analyze scheduling algorithms/)).toBeTruthy();
    });

    it("shows the reviewed suggested content on accept and current content on reject", () => {
      const withFooter = TOPIC + footer("(3) Good Health and Well-being");
      const { unmount } = render(<AiFieldDiff current={TOPIC} suggested={withFooter}
        reviewed="accept" onAccept={() => {}} onReject={() => {}} />);
      expect(screen.getByText(/Selected/)).toBeTruthy();
      expect(document.querySelector("[data-sdg-focus]")).toBeTruthy();
      expect(screen.getByText(/Good Health and Well-being/)).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Accept field" })).toBeNull();
      unmount();

      render(<AiFieldDiff current={TOPIC} suggested={withFooter}
        reviewed="reject" onAccept={() => {}} onReject={() => {}} />);
      expect(screen.queryByText("Topic text unchanged")).toBeNull();
      expect(screen.queryByText("SDG focus added")).toBeNull();
      expect(document.querySelector("[data-sdg-focus]")).toBeNull();
      expect(screen.getByText(/Analyze scheduling algorithms/)).toBeTruthy();
      expect(screen.getByText(/Rejected/)).toBeTruthy();
    });

    it("leaves non-SDG diffs unchanged", () => {
      render(<AiFieldDiff current="<p>Old criterion</p>" suggested="<p>New criterion</p>"
        onAccept={() => {}} onReject={() => {}} />);
      expect(screen.getByText("Current")).toBeTruthy();
      expect(screen.getByText("Suggested")).toBeTruthy();
      expect(screen.queryByText("Topic text unchanged")).toBeNull();
      expect(document.querySelector('[data-sdg-only-diff="true"]')).toBeNull();
      expect(document.querySelector(".line-through")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Accept field" })).toBeTruthy();
    });
  });
});
