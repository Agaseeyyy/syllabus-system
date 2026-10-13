import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AiFieldDiff } from "@/modules/syllabus/components/editor/section-ai-diff-parts";
import { comparableAiFieldContent } from "@/modules/syllabus/utils/ai-field-content";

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
});
