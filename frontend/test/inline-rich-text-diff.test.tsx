import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AiFieldDiff } from "@/modules/syllabus/components/editor/section-ai-diff-parts";

afterEach(cleanup);

const TOPIC = "<p>Analyze scheduling algorithms and evaluate their performance.</p>";
const footer = (labels: string) =>
  `<p data-sdg-focus="true"><strong>SDG Focus:</strong><br>${labels}</p>`;

function diffLines() {
  return [...document.querySelectorAll("[data-diff-line]")] as HTMLElement[];
}

function listItems(tone?: "added" | "removed") {
  const selector = tone ? `li[data-diff-line="${tone}"]` : "li";
  return [...document.querySelectorAll(selector)] as HTMLElement[];
}

describe("inline rich-text line diff", () => {
  const TYPOGRAPHY_CLASSES = [
    "rich-text-content",
    "text-xs",
    "keep-empty-line",
    "[&_p]:m-0",
    "[&_p]:leading-relaxed",
    "[&_ul]:list-disc",
    "[&_ol]:list-decimal",
  ];

  it("wraps block output in the same typography contract as FieldText", () => {
    render(<AiFieldDiff
      current="<p>Keep this line.</p>"
      suggested="<p>Keep this line.</p><p><strong>Added line.</strong></p>"
      onAccept={() => {}} onReject={() => {}} />);

    const container = document.querySelector(".rich-text-content.text-xs") as HTMLElement | null;
    expect(container).toBeTruthy();
    for (const cls of TYPOGRAPHY_CLASSES) {
      expect(container!.classList.contains(cls)).toBe(true);
    }
    // Block units, including the added <p>, must live inside the wrapper so
    // they inherit text-xs instead of the review card's larger font.
    expect(container!.querySelectorAll("[data-diff-line]").length).toBeGreaterThan(0);
    expect(container!.querySelector("[data-diff-line] p")).toBeTruthy();
  });

  it("keeps list output inside the same typography wrapper", () => {
    render(<AiFieldDiff
      current="<ol><li>Outcome one</li></ol>"
      suggested="<ol><li>Outcome one</li><li>Outcome two</li></ol>"
      onAccept={() => {}} onReject={() => {}} />);

    const container = document.querySelector(".rich-text-content.text-xs") as HTMLElement | null;
    expect(container).toBeTruthy();
    expect(container!.classList.contains("text-xs")).toBe(true);
    expect(container!.querySelector("ol")).toBeTruthy();
    expect(listItems("added").map(item => item.textContent)).toEqual(["Outcome two"]);
    for (const item of listItems()) {
      expect(container!.contains(item)).toBe(true);
    }
  });

  it("shows only added learning outcomes when two are appended to a 2-item list", () => {
    render(<AiFieldDiff
      current="<ol><li>Outcome one</li><li>Outcome two</li></ol>"
      suggested="<ol><li>Outcome one</li><li>Outcome two</li><li>Outcome three</li><li>Outcome four</li></ol>"
      onAccept={() => {}} onReject={() => {}} />);

    expect(screen.getAllByText("Outcome one")).toHaveLength(1);
    expect(screen.getAllByText("Outcome two")).toHaveLength(1);
    expect(document.querySelectorAll("ol")).toHaveLength(1);
    expect(listItems()).toHaveLength(4);
    expect(listItems("added").map(item => item.textContent)).toEqual(["Outcome three", "Outcome four"]);
    expect(listItems("removed")).toHaveLength(0);
    expect(screen.queryByText("Current")).toBeNull();
    expect(screen.queryByText("Suggested")).toBeNull();
    expect(document.querySelector("[data-sdg-only-diff]")).toBeNull();
    expect(screen.getByRole("button", { name: "Accept field" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reject field" })).toBeTruthy();
  });

  it("shows a reworded item as old red then new green, leaving untouched items normal", () => {
    render(<AiFieldDiff
      current="<ol><li>Original first</li><li>Keep second</li></ol>"
      suggested="<ol><li>Revised first</li><li>Keep second</li><li>New third</li></ol>"
      onAccept={() => {}} onReject={() => {}} />);

    expect(listItems().map(item => item.textContent)).toEqual([
      "Original first", "Revised first", "Keep second", "New third",
    ]);
    expect(listItems("removed").map(item => item.textContent)).toEqual(["Original first"]);
    expect(listItems("added").map(item => item.textContent)).toEqual(["Revised first", "New third"]);
    expect(listItems()[2].getAttribute("data-diff-line")).toBeNull();
    expect(screen.getAllByText("Keep second")).toHaveLength(1);
  });

  it("shows a deleted item as red and struck through without touching the others", () => {
    render(<AiFieldDiff
      current="<ol><li>First</li><li>Removed item</li><li>Last</li></ol>"
      suggested="<ol><li>First</li><li>Last</li></ol>"
      onAccept={() => {}} onReject={() => {}} />);

    expect(listItems("removed").map(item => item.textContent)).toEqual(["Removed item"]);
    expect(listItems("added")).toHaveLength(0);
    expect(screen.getAllByText("First")).toHaveLength(1);
    expect(screen.getAllByText("Last")).toHaveLength(1);
    expect(document.querySelector(".line-through")).toBeTruthy();
  });

  it("treats an SDG footer as an ordinary added paragraph, with no spot fix", () => {
    render(<AiFieldDiff current={TOPIC}
      suggested={TOPIC + footer("(3) Good Health and Well-being")}
      onAccept={() => {}} onReject={() => {}} />);

    expect(document.querySelector("[data-sdg-only-diff]")).toBeNull();
    expect(screen.getAllByText(/Analyze scheduling algorithms/)).toHaveLength(1);
    expect(screen.getByText(/Good Health and Well-being/)).toBeTruthy();
    const added = diffLines().filter(line => line.getAttribute("data-diff-line") === "added");
    expect(added).toHaveLength(1);
    expect(added[0].querySelector("[data-sdg-focus]")).toBeTruthy();
    expect(document.querySelector(".line-through")).toBeNull();
    expect(document.querySelectorAll("p")).toHaveLength(2);
    expect(screen.queryByText("Topic text unchanged")).toBeNull();
    expect(screen.queryByText("SDG focus added")).toBeNull();
    expect(screen.getByRole("button", { name: "Accept field" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reject field" })).toBeTruthy();
  });

  it("falls back to the two-block Current/Suggested diff for a table change", () => {
    render(<AiFieldDiff
      current="<table><tr><td>Old criterion</td></tr></table>"
      suggested="<table><tr><td>New criterion</td></tr></table>"
      onAccept={() => {}} onReject={() => {}} />);

    expect(screen.getByText("Current")).toBeTruthy();
    expect(screen.getByText("Suggested")).toBeTruthy();
    expect(document.querySelector(".line-through")).toBeTruthy();
    expect(screen.getAllByText("Old criterion").length).toBeGreaterThan(0);
    expect(screen.getAllByText("New criterion").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Accept field" })).toBeTruthy();
  });

  it("diffs plain text one line at a time", () => {
    render(<AiFieldDiff current={"alpha\nbeta\ngamma"} suggested={"alpha\nBETA\ngamma"}
      onAccept={() => {}} onReject={() => {}} />);

    expect(diffLines().map(line => [line.getAttribute("data-diff-line"), line.textContent])).toEqual([
      ["unchanged", "alpha"],
      ["removed", "beta"],
      ["added", "BETA"],
      ["unchanged", "gamma"],
    ]);
    expect(screen.queryByText("Current")).toBeNull();
  });

  it("renders equal content neutrally with no diff or controls", () => {
    render(<AiFieldDiff current="<p>Same text</p>" suggested="<div><b>Same text</b></div>"
      onAccept={() => {}} onReject={() => {}} />);

    expect(diffLines()).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Accept field" })).toBeNull();
    expect(screen.getByText("Same text")).toBeTruthy();
  });

  it("counts formatting as a change only when reviewFormatting is set", () => {
    const current = "<p><strong>Anonymous</strong> feedback.</p>";
    const suggested = "<p>Anonymous feedback.</p>";
    const { unmount } = render(<AiFieldDiff current={current} suggested={suggested}
      onAccept={() => {}} onReject={() => {}} />);
    expect(diffLines()).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Accept field" })).toBeNull();
    unmount();

    render(<AiFieldDiff current={current} suggested={suggested} reviewFormatting
      onAccept={() => {}} onReject={() => {}} />);
    expect(diffLines().map(line => line.getAttribute("data-diff-line"))).toEqual(["removed", "added"]);
  });

  it("keeps reviewed accept/reject states", () => {
    const { unmount } = render(<AiFieldDiff current={TOPIC}
      suggested={TOPIC + footer("(3) Good Health and Well-being")}
      reviewed="accept" onAccept={() => {}} onReject={() => {}} />);
    expect(screen.getByText(/Selected/)).toBeTruthy();
    expect(screen.getByText(/Good Health and Well-being/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Accept field" })).toBeNull();
    unmount();

    render(<AiFieldDiff current={TOPIC}
      suggested={TOPIC + footer("(3) Good Health and Well-being")}
      reviewed="reject" onAccept={() => {}} onReject={() => {}} />);
    expect(screen.getByText(/Rejected/)).toBeTruthy();
    expect(document.querySelector("[data-sdg-focus]")).toBeNull();
    expect(screen.getByText(/Analyze scheduling algorithms/)).toBeTruthy();
  });

  it("wires accept and reject callbacks", () => {
    const accept = vi.fn();
    const reject = vi.fn();
    render(<AiFieldDiff current="<ol><li>A</li></ol>" suggested="<ol><li>A</li><li>B</li></ol>"
      onAccept={accept} onReject={reject} />);
    screen.getByRole("button", { name: "Accept field" }).click();
    screen.getByRole("button", { name: "Reject field" }).click();
    expect(accept).toHaveBeenCalledTimes(1);
    expect(reject).toHaveBeenCalledTimes(1);
  });
});
