import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { richTextReviewUnits } from "@syllabus-system/shared";
import { RichTextAiDiff } from "@/modules/syllabus/components/editor/rich-text-ai-diff";

afterEach(cleanup);
const html = '<h4>Rubric</h4><table><tr><th>Criterion</th><th>Rating</th></tr><tr><td>Accuracy</td><td><strong>Original A</strong></td></tr><tr><td>Organization</td><td>Keep B</td></tr></table><p>Keep note.</p>';
describe("embedded table AI review", () => {
  it("shows only the changed cell as a diff and submits its authorized node IDs", () => {
    const unit = richTextReviewUnits(html).find(unit => unit.html.includes("Original A"))!;
    const review = vi.fn();
    render(<RichTextAiDiff current={html} suggested={html.replace("Original A", "New A")} authorizedNodeIds={unit.nodeIds} onReview={review} />);
    expect(screen.getAllByText("Current")).toHaveLength(1);
    expect(screen.getAllByText("Suggested")).toHaveLength(1);
    expect(screen.getAllByText("Keep B")).toHaveLength(1);
    expect(screen.getAllByText("Rubric")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Accept field" }));
    expect(review).toHaveBeenCalledWith(unit.key, unit.nodeIds, "accept");
    fireEvent.click(screen.getByRole("button", { name: "Reject field" }));
    expect(review).toHaveBeenCalledWith(unit.key, unit.nodeIds, "reject");
  });
  it("displays formatting-only differences neutrally", () => {
    render(<RichTextAiDiff current={html} suggested={html.replace("Original A", "Original&nbsp;A")} />);
    expect(screen.queryByText("Current")).toBeNull();
    expect(screen.queryByRole("button", { name: "Accept field" })).toBeNull();
  });
  it("keeps structural changes at section level", () => {
    render(<RichTextAiDiff current={html} suggested={html.replace('</table>', '<tr><td>New row</td><td>New value</td></tr></table>')} onReview={vi.fn()} />);
    expect(screen.getByText("Suggested")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Accept field" })).toBeNull();
  });
  it("keeps wrapper containers neutral while diffing only their changed table cell", () => {
    const wrapped = `<div>${html}</div>`;
    const unit = richTextReviewUnits(wrapped).find(unit => unit.html.includes("Original A"))!;
    render(<RichTextAiDiff current={wrapped} suggested={wrapped.replace("Original A", "New A")}
      authorizedNodeIds={unit.nodeIds} onReview={vi.fn()} />);
    expect(screen.getAllByText("Current")).toHaveLength(1);
    expect(screen.getAllByText("Rubric")).toHaveLength(1);
    expect(screen.getAllByText("Keep B")).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Accept field" })).toHaveLength(1);
  });
});
