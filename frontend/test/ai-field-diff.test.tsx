import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AiFieldDiff } from "@/modules/syllabus/components/editor/section-ai-diff-parts";
import { comparableAiFieldContent, hasAiContentChanges } from "@/modules/syllabus/utils/ai-field-content";
import { filterSuggestionToAiCopilotEligibleSections } from "@/modules/syllabus/utils/mappers/ai-suggestion-pick";

afterEach(cleanup);

const TOPIC = "<p>Analyze scheduling algorithms and evaluate their performance.</p>";
const footer = (labels: string) =>
  `<p data-sdg-focus="true"><strong>SDG Focus:</strong><br>${labels}</p>`;

function diffLines() {
  return [...document.querySelectorAll("[data-diff-line]")] as HTMLElement[];
}

describe("AI field content review", () => {
  it("renders equal visible text neutrally despite imported styles and different markup", () => {
    render(<AiFieldDiff current={'<p style="text-align:left"><strong><em>Week 2 - 3</em></strong></p>'}
      suggested="<div><b><i>Week&nbsp;2 - 3</i></b></div>" onAccept={() => {}} onReject={() => {}} />);
    expect(diffLines()).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Accept field" })).toBeNull();
    expect(screen.getByText("Week 2 - 3")).toBeTruthy();
  });

  it("shows a one-line change as old red then new green with field actions", () => {
    render(<AiFieldDiff current="Week 2 - 3" suggested="Week 4 - 5"
      onAccept={() => {}} onReject={() => {}} />);
    expect(diffLines().map(line => line.getAttribute("data-diff-line"))).toEqual(["removed", "added"]);
    expect(screen.queryByText("Current")).toBeNull();
    expect(screen.queryByText("Suggested")).toBeNull();
    expect(screen.getByRole("button", { name: "Accept field" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reject field" })).toBeTruthy();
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

  describe("general line-level diffs", () => {
    it("renders an added SDG footer as one normal topic line plus one added footer line", () => {
      render(<AiFieldDiff current={TOPIC} suggested={TOPIC + footer("(3) Good Health and Well-being")}
        onAccept={() => {}} onReject={() => {}} />);
      expect(document.querySelector("[data-sdg-only-diff]")).toBeNull();
      expect(screen.getAllByText(/Analyze scheduling algorithms/)).toHaveLength(1);
      expect(screen.getByText(/Good Health and Well-being/)).toBeTruthy();
      expect(diffLines().map(line => line.getAttribute("data-diff-line"))).toEqual(["unchanged", "added"]);
      expect(screen.queryByText("Topic text unchanged")).toBeNull();
      expect(screen.queryByText("SDG focus added")).toBeNull();
      expect(screen.getByRole("button", { name: "Accept field" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Reject field" })).toBeTruthy();
    });

    it("renders every cell the same way, not just the first row", () => {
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
      expect(document.querySelectorAll("[data-sdg-only-diff]")).toHaveLength(0);
      expect(document.querySelectorAll("[data-diff-line]")).toHaveLength(6);
      expect(document.querySelectorAll(".line-through")).toHaveLength(0);
      labels.forEach(label => expect(screen.getByText(label)).toBeTruthy());
      expect(screen.getAllByRole("button", { name: "Accept field" })).toHaveLength(3);
      expect(screen.getAllByRole("button", { name: "Reject field" })).toHaveLength(3);
    });

    it("diffs a reworded topic and an added footer line by line", () => {
      render(<AiFieldDiff current={TOPIC} suggested={"<p>Analyze and compare scheduling algorithms.</p>" + footer("(3) Good Health and Well-being")}
        onAccept={() => {}} onReject={() => {}} />);
      expect(screen.queryByText("Current")).toBeNull();
      expect(screen.queryByText("Suggested")).toBeNull();
      expect(document.querySelector("[data-sdg-only-diff]")).toBeNull();
      expect(diffLines().map(line => line.getAttribute("data-diff-line"))).toEqual(["removed", "added", "added"]);
      expect(screen.getByText(/Good Health and Well-being/)).toBeTruthy();
    });

    it("diffs a changed footer as old red and new green without duplicating the topic", () => {
      render(<AiFieldDiff current={TOPIC + footer("(3) Good Health and Well-being")}
        suggested={TOPIC + footer("(4) Quality Education")}
        onAccept={() => {}} onReject={() => {}} />);
      expect(document.querySelector("[data-sdg-only-diff]")).toBeNull();
      expect(screen.getAllByText(/Analyze scheduling algorithms/)).toHaveLength(1);
      expect(diffLines().map(line => line.getAttribute("data-diff-line"))).toEqual(["unchanged", "removed", "added"]);
      expect(screen.getByRole("button", { name: "Accept field" })).toBeTruthy();
    });

    it("stays neutral when the core and the footer are both equal", () => {
      const value = TOPIC + footer("(3) Good Health and Well-being");
      render(<AiFieldDiff current={value} suggested={value} onAccept={() => {}} onReject={() => {}} />);
      expect(diffLines()).toHaveLength(0);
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
      expect(document.querySelector("[data-sdg-focus]")).toBeNull();
      expect(screen.getByText(/Analyze scheduling algorithms/)).toBeTruthy();
      expect(screen.getByText(/Rejected/)).toBeTruthy();
    });

    it("counts an annotation-span-only difference as a change (pending set = applied set)", () => {
      const plain = "<p>Introduction to Gender and Development (GAD).</p>";
      const spanned = '<p><span data-annotation="gad">Introduction to Gender and Development (GAD).</span></p>';
      // Text is identical; only the mark differs. The pending predicate must
      // still surface the section, or Accept all silently skips its spans
      // while claiming everything was applied.
      expect(hasAiContentChanges(plain, spanned)).toBe(true);
      expect(hasAiContentChanges(spanned, spanned)).toBe(false);
      expect(hasAiContentChanges(
        [{ learning_content: plain }],
        [{ learning_content: spanned }],
        ["learning_content"],
      )).toBe(true);

      const sections = [{
        id: "course_outline", label: "Course Outline", kind: "loop",
        fields: [{ name: "learning_content", label: "Learning Content" }],
      }] as never;
      const current = { course_outline: [{ learning_content: plain }] };
      const suggestion = { course_outline: [{ learning_content: spanned }] };
      const pending = filterSuggestionToAiCopilotEligibleSections(suggestion, sections, current);
      // Banner count (pending keys) must equal the applied set for this
      // subset case: the single differing group is pending and applied.
      expect(Object.keys(pending)).toEqual(["course_outline"]);
    });

    it("signatures annotation spans across quoting styles and nesting", () => {
      const plain = "<p>outer inner tail</p>";
      const nested = `<p><span class="keep" data-annotation="gad">outer <span data-annotation='ai'>inner</span> tail</span></p>`;
      const nestedSingle = `<p><span data-annotation=gad>outer <span data-annotation="ai">inner</span> tail</span></p>`;
      const flat = `<p><span data-annotation="gad">outer inner tail</span></p>`;
      // Nested ai mark inside the gad span is a real signature difference,
      // whichever quoting style the attributes use. The flat span carrying
      // only the pre-nesting text must not compare equal to the nested form.
      expect(hasAiContentChanges(plain, nested)).toBe(true);
      expect(hasAiContentChanges(flat, nested)).toBe(true);
      expect(hasAiContentChanges(`<p><span data-annotation="gad">outer inner</span> tail</p>`, nested)).toBe(true);
      expect(hasAiContentChanges(nestedSingle, nested)).toBe(false);
      // Non-annotation markup alone is not a signature change.
      expect(hasAiContentChanges(plain, `<p>outer <span class="keep">inner</span> tail</p>`)).toBe(false);
    });

    it("falls back to the two-block diff for non-SDG table changes", () => {
      render(<AiFieldDiff current="<p>Old criterion</p>" suggested="<table><tr><td>New criterion</td></tr></table>"
        onAccept={() => {}} onReject={() => {}} />);
      expect(screen.getByText("Current")).toBeTruthy();
      expect(screen.getByText("Suggested")).toBeTruthy();
      expect(document.querySelector("[data-sdg-only-diff]")).toBeNull();
      expect(document.querySelector(".line-through")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Accept field" })).toBeTruthy();
    });
  });
});
