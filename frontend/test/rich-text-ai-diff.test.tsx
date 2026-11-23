import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { richTextReviewUnits } from "@syllabus-system/shared";
import { RichTextAiDiff } from "@/modules/syllabus/components/editor/rich-text-ai-diff";

afterEach(cleanup);

function diffLines() {
  return [...document.querySelectorAll("[data-diff-line]")] as HTMLElement[];
}

const html = '<h4>Rubric</h4><table><tr><th>Criterion</th><th>Rating</th></tr><tr><td>Accuracy</td><td><strong>Original A</strong></td></tr><tr><td>Organization</td><td>Keep B</td></tr></table><p>Keep note.</p>';
describe("embedded table AI review", () => {
  it("preserves native column groups during a same-shape cell edit", () => {
    const current = '<table><caption>Rubric</caption><colgroup><col style="width: 30%"><col style="width: 70%"></colgroup><tr><td>Keep</td><td>Original</td></tr></table>';
    const suggested = current.replace("Original", "Revised");
    render(<RichTextAiDiff current={current} suggested={suggested} />);
    expect(document.querySelector("table > div")).toBeNull();
    expect(document.querySelectorAll("table > colgroup > col")).toHaveLength(2);
    expect(document.querySelector("col")?.style.width).toBe("30%");
    expect(document.querySelector("table > caption")?.textContent).toBe("Rubric");
    expect(diffLines().map(line => line.getAttribute("data-diff-line"))).toEqual(["removed", "added"]);
  });
  it("preserves text-align from a cell's inline style in the suggestion preview", () => {
    const current = '<table><thead><tr><th style="text-align:center">Criteria</th><th colspan="2" style="text-align: center">Rating</th></tr><tr><th style="text-align:center">20</th><th style="text-align:center">15</th></tr></thead><tbody><tr><td>Accuracy</td><td style="width: 20px; text-align:center">Original</td><td>Keep</td></tr></tbody></table>';
    const suggested = current.replace("Original", "Revised");
    render(<RichTextAiDiff current={current} suggested={suggested} />);
    const styledCells = [...document.querySelectorAll("th[style], td[style]")] as HTMLElement[];
    expect(styledCells.length).toBeGreaterThan(0);
    expect(styledCells.every(cell => cell.style.textAlign === "center")).toBe(true);
    const widthCell = [...document.querySelectorAll("td[style]")].find(cell => cell.textContent?.includes("Revised")) as HTMLElement | undefined;
    expect(widthCell?.style.width).toBe("20px");
    expect(widthCell?.style.textAlign).toBe("center");
  });
  it("shows only the changed cell as a diff and submits its authorized node IDs", () => {
    const unit = richTextReviewUnits(html).find(unit => unit.html.includes("Original A"))!;
    const review = vi.fn();
    render(<RichTextAiDiff current={html} suggested={html.replace("Original A", "New A")} authorizedNodeIds={unit.nodeIds} onReview={review} />);
    expect(diffLines().map(line => line.getAttribute("data-diff-line"))).toEqual(["removed", "added"]);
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
    expect(diffLines().length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Accept field" })).toBeNull();
  });
  it("keeps an appended rubric row scoped to its table in a multi-table field", () => {
    const current = '<p>Class standing</p><table><tr><th>Criteria</th><th>Rating</th></tr><tr><td>Participation</td><td>Class only</td></tr></table><p>Midterm</p><table><tr><th>Criteria</th><th>Rating</th></tr><tr><td>Methodology</td><td>Midterm only</td></tr></table><p>Project</p><table class="table-fixed"><colgroup><col style="width: 16%"><col style="width: 16%"><col style="width: 16%"><col style="width: 16%"><col style="width: 16%"><col style="width: 20%"></colgroup><tr><th rowspan="2">Criteria</th><th colspan="4">Rating</th><th rowspan="2">Score</th></tr><tr><th>20</th><th>15</th><th>10</th><th>5</th></tr><tr><td>Literature review</td><td>Project level one</td><td>Project level one</td><td>Project level one</td><td>Project level one</td><td>____ / 20</td></tr><tr><td>Research design</td><td>Project level two</td><td>Project level two</td><td>Project level two</td><td>Project level two</td><td>____ / 20</td></tr></table><p>Finals</p><table><tr><th>Criteria</th><th>Rating</th></tr><tr><td>Presentation</td><td>Final only</td></tr></table>';
    const suggested = current.replace('<tr><td>Research design</td><td>Project level two</td><td>Project level two</td><td>Project level two</td><td>Project level two</td><td>____ / 20</td></tr>', '<tr><td>Research design</td><td>Project level two</td><td>Project level two</td><td>Project level two</td><td>Project level two</td><td>____ / 20</td></tr><tr><td>Timeliness</td><td>On time</td><td>One day late</td><td>Two days late</td><td>More than two days late</td><td>____ / 20</td></tr>');
    render(<RichTextAiDiff current={current} suggested={suggested} />);
    expect(screen.queryAllByText("Current")).toHaveLength(0);
    expect(diffLines().length).toBeGreaterThan(0);
    expect(screen.getAllByText("Project level one")).toHaveLength(4);
    expect(screen.getByText("Midterm only")).toBeTruthy();
    expect(screen.getByText("Final only")).toBeTruthy();
    expect(screen.getByText("Timeliness")).toBeTruthy();
    expect(screen.getByText("On time")).toBeTruthy();
    expect(screen.queryByText("(Removed)")).toBeNull();
    expect(document.querySelector("table > div")).toBeNull();
    expect(document.querySelectorAll("table > colgroup > col")).toHaveLength(6);
    const markup = renderToStaticMarkup(<RichTextAiDiff current={current} suggested={suggested} />);
    expect(markup).not.toMatch(/<table\b[^>]*>\s*<div/);
  });
  it("keeps wrapper containers neutral while diffing only their changed table cell", () => {
    const wrapped = `<div>${html}</div>`;
    const unit = richTextReviewUnits(wrapped).find(unit => unit.html.includes("Original A"))!;
    render(<RichTextAiDiff current={wrapped} suggested={wrapped.replace("Original A", "New A")}
      authorizedNodeIds={unit.nodeIds} onReview={vi.fn()} />);
    expect(diffLines().length).toBeGreaterThan(0);
    expect(screen.getAllByText("Rubric")).toHaveLength(1);
    expect(screen.getAllByText("Keep B")).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Accept field" })).toHaveLength(1);
  });
  it("§57 keeps a bold rubric title's text-align through the review-unit and preview path", () => {
    const table = '<table><thead><tr><th style="text-align:center">Criteria</th></tr></thead><tbody><tr><td>Describes the topic.</td></tr></tbody></table>';
    const current = [1, 2, 3, 4].map(n => `<p><strong>RUBRIC ${n}</strong></p>${table}`).join("");
    const suggested = current.replace(/<p><strong>/g, '<p style="text-align:center"><strong>');
    // serialize(node) alone drops the <p> wrapper (and its style); centered bold
    // titles must keep serializeOuter so the preview renders them centered.
    const units = richTextReviewUnits(suggested).filter(unit => unit.html.includes("RUBRIC"));
    expect(units).toHaveLength(4);
    expect(units.every(unit => unit.html.startsWith('<p style="text-align:center"><strong>RUBRIC'))).toBe(true);
    render(<RichTextAiDiff current={current} suggested={suggested} />);
    const titles = [...document.querySelectorAll("p")].filter(p => /RUBRIC \d/.test(p.textContent ?? "")) as HTMLElement[];
    expect(titles).toHaveLength(4);
    expect(titles.every(p => p.style.textAlign === "center")).toBe(true);
  });
  it("§58 keeps a canonical <ul data-list-style> envelope through the review-unit and preview path", () => {
    const heading = '<p style="text-align:justify"><span><strong>Books</strong></span></p>';
    const list = '<ul data-list-style="disc" data-list-indent="36" data-list-hanging="18" style="--list-indent:36pt;--list-hanging:18pt"><li><p><span>Bhardwaj, Akash. 2021. Computer fundamentals. Random Publications.</span></p></li><li><p><span>Sharma, Ritika. 2024. Internet and web technologies. Wisdom Press.</span></p></li></ul>';
    const suggested = heading + list;
    // serialize(node) alone drops the <ul> wrapper (and its data-list-style);
    // list units must keep serializeOuter so the preview renders the envelope.
    const units = richTextReviewUnits(suggested);
    const listUnit = units.find(unit => unit.html.includes("data-list-style"));
    expect(listUnit).toBeDefined();
    expect(listUnit!.html.startsWith('<ul data-list-style="disc"')).toBe(true);
    render(<RichTextAiDiff current="" suggested={suggested} reviewGenerated wholeFieldKey="suggested_additional_references" />);
    const ul = document.querySelector("ul[data-list-style]") as HTMLElement | null;
    expect(ul).not.toBeNull();
    expect(ul!.getAttribute("data-list-style")).toBe("disc");
    expect(document.querySelectorAll("li").length).toBe(2);
  });
});
