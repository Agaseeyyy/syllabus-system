import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SectionAiDiff } from "@/modules/syllabus/components/editor/section-ai-diff";
import { toReviewChanges } from "@/modules/syllabus/utils/mappers/ai-proposal-review";
import type { EditableSyllabusSection } from "@/modules/syllabus/types/editor";
import type { AiUpdateProposal } from "@/modules/syllabus/types/ai";

afterEach(cleanup);

function diffLines() {
  return [...document.querySelectorAll("[data-diff-line]")] as HTMLElement[];
}

it("renders a review card with before/after cells from an ops-shaped proposal (§64)", () => {
  const before = "<table><tbody><tr><td>Old criterion</td></tr></tbody></table>";
  const path = [0, 0, 0, 0];
  const proposal = {
    proposalId: "prop_ops", syllabusId: "s", actorId: "u",
    baseUpdatedAt: "x", contractVersion: 3, requiresClarification: false,
    groups: [{
      id: "group_1", operation: "REFINE", targetSection: "opaque",
      changes: { values: [{ operationId: "op-a", value: "New criterion" }] },
      metadata: { operations: [{ id: "op-a", kind: "replace_text", instruction: "Rewrite criterion", dependsOn: [],
        location: { before: { rowId: null, field: null, path }, after: { rowId: null, field: null, path } } }] },
    }],
  } as unknown as AiUpdateProposal;
  const pending = toReviewChanges(proposal, { opaque: before }).opaque as string;
  expect(pending).toContain("New criterion");
  const review = vi.fn();
  const section = { id: "opaque", kind: "variable", label: "Any section" } as EditableSyllabusSection;
  render(<SectionAiDiff section={section} existing={before} pending={pending}
    operations={proposal.groups[0].metadata?.operations as never}
    onReviewField={review} onAccept={vi.fn()} onReject={vi.fn()} />);
  expect(diffLines().length).toBeGreaterThan(0);
  expect(diffLines().map(line => line.getAttribute("data-diff-line"))).toEqual(["removed", "added"]);
  expect(screen.getAllByText("Old criterion").length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole("button", { name: "Accept edit" }));
  expect(review).toHaveBeenCalledWith(0, "op-a", "accept");
});

it("reviews explicit operations separately and leaves unchanged rich-text content neutral", () => {
  const review = vi.fn();
  const section = { id: "opaque", kind: "variable", label: "Any section" } as EditableSyllabusSection;
  render(<SectionAiDiff section={section} existing="<p>Keep this</p><p>Old</p>" pending="<p>Keep this</p><p>New</p>"
    operations={[{ id: "op-a", kind: "replace_text", instruction: "Revise the final statement", dependsOn: [],
      location: { before: { rowId: null, field: null, path: [1] }, after: { rowId: null, field: null, path: [1] } } }]}
    onReviewField={review} onAccept={vi.fn()} onReject={vi.fn()} />);
  expect(screen.getAllByText("Keep this")).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "Accept edit" }));
  expect(review).toHaveBeenCalledWith(0, "op-a", "accept");
  fireEvent.click(screen.getByRole("button", { name: "Reject edit" }));
  expect(review).toHaveBeenCalledWith(0, "op-a", "reject");
});

it("shows dependency guidance and disables reviewed operation controls", () => {
  const section = { id: "opaque", kind: "variable", label: "Any section" } as EditableSyllabusSection;
  render(<SectionAiDiff section={section} existing="Original" pending="Changed"
    operations={[{ id: "op-a", kind: "merge_cells", instruction: "Merge the selected cells", dependsOn: ["earlier"],
      location: { before: { rowId: null, field: null, path: [] }, after: { rowId: null, field: null, path: [] } } }]}
    reviewedFields={{ '[0,"op-a"]': "reject" }} onAccept={vi.fn()} onReject={vi.fn()} />);
  expect(screen.getByText("Rejected")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Accept edit" })).toBeNull();
  expect(screen.queryByText(/Linked edits apply together/)).toBeNull();
});

it("keeps moved regular rows neutral by their saved identity", () => {
  const section = { id: "rows", kind: "loop", label: "Any table", fields: [{ name: "topic", label: "Topic" }] } as EditableSyllabusSection;
  const a = { _rowId: "a", topic: "First content" };
  const b = { _rowId: "b", topic: "Second content" };
  render(<SectionAiDiff section={section} existing={[a, b]} pending={[b, a]} loopPreviewColumns={[{ name: "topic", label: "Topic" }]}
    operations={[{ id: "op-a", kind: "move_rows", instruction: "Move the first row to the end", dependsOn: [],
      location: { before: { rowId: "a", field: null, path: null }, after: { rowId: "a", field: null, path: null } } }]}
    viewMode="grid" onAccept={vi.fn()} onReject={vi.fn()} />);
  expect(screen.queryByText("Current")).toBeNull();
  expect(screen.queryByText("Suggested")).toBeNull();
  expect(screen.getByRole("button", { name: "Accept edit" }).closest("tr")?.textContent).toContain("First content");
});

it("places moved-row review at its destination and deleted-row review at its original cell", () => {
  const section = { id: "opaque", kind: "variable", label: "Any section" } as EditableSyllabusSection;
  const before = '<table><tr><td>Move me</td><td>Descriptor</td></tr><tr><td>Keep me</td><td>Retained</td></tr></table>';
  const after = '<table><tr><td>Keep me</td><td>Retained</td></tr><tr><td>Timeliness</td><td>Descriptor</td></tr></table>';
  const review = vi.fn();
  const { unmount } = render(<SectionAiDiff section={section} existing={before} pending={after}
    operations={[{ id: "move", kind: "move_rows", instruction: "Move the first row", dependsOn: [],
      location: { before: { rowId: null, field: null, path: [0, 0, 0, 0] }, after: { rowId: null, field: null, path: [0, 0, 1, 0] } } }]}
    onReviewField={review} onAccept={vi.fn()} onReject={vi.fn()} />);
  const button = screen.getByRole("button", { name: "Accept edit" });
  expect(button.closest("td")?.textContent).toContain("Timeliness");
  expect(screen.getAllByText("Keep me")).toHaveLength(1);
  fireEvent.click(button);
  expect(review).toHaveBeenCalledWith(0, "move", "accept");
  unmount();
  render(<SectionAiDiff section={section} existing={before} pending='<table><tr><td>Keep me</td><td>Retained</td></tr></table>'
    operations={[{ id: "delete", kind: "delete_rows", instruction: "Remove the first row", dependsOn: [],
      location: { before: { rowId: null, field: null, path: [0, 0, 0, 0] }, after: null } }]}
    onReviewField={review} onAccept={vi.fn()} onReject={vi.fn()} />);
  expect(screen.getByRole("button", { name: "Reject edit" }).closest("td")?.textContent).toContain("Move me");
  expect(document.querySelector("table > div")).toBeNull();
});

it("groups linked operations at the same affected cell into one review action", () => {
  const section = { id: "opaque", kind: "variable", label: "Any section" } as EditableSyllabusSection;
  const location = { before: { rowId: null, field: null, path: [0, 0, 0, 0] }, after: { rowId: null, field: null, path: [0, 0, 0, 0] } };
  const review = vi.fn();
  render(<SectionAiDiff section={section} existing='<table><tr><td>Old</td></tr></table>' pending='<table><tr><td>New</td></tr></table>'
    operations={[{ id: "move", kind: "move_rows", instruction: "Move row", dependsOn: [], location },
      { id: "rename", kind: "replace_text", instruction: "Rename criterion", dependsOn: ["move"], location }]}
    onReviewField={review} onAccept={vi.fn()} onReject={vi.fn()} />);
  expect(document.querySelectorAll("[data-operation-review]")).toHaveLength(1);
  const button = screen.getByRole("button", { name: "Accept edits" });
  expect(button.closest("td")?.textContent).toContain("New");
  fireEvent.click(button);
  expect(review).toHaveBeenCalledWith(0, "move", "accept", undefined, ["move", "rename"]);
});

it.each(["format_text", "replace_text"] as const)("shows requested formatting as a diff while untouched paragraphs stay neutral (%s)", kind => {
  const section = { id: "opaque", kind: "variable", label: "Any section" } as EditableSyllabusSection;
  const review = vi.fn();
  render(<SectionAiDiff section={section} existing='<p>Keep this.</p><p>Anonymous feedback.</p>' pending='<p>Keep this.</p><p><strong>Anonymous</strong> feedback.</p>'
    operations={[{ id: "bold", kind, instruction: "Bold Anonymous", dependsOn: [],
      location: { before: { rowId: null, field: null, path: [1] }, after: { rowId: null, field: null, path: [1] } } }]}
    onReviewField={review} onAccept={vi.fn()} onReject={vi.fn()} />);
  expect(diffLines().map(line => line.getAttribute("data-diff-line"))).toEqual(["removed", "added"]);
  expect(screen.queryByText("Current")).toBeNull();
  expect(screen.queryByText("Suggested")).toBeNull();
  expect(screen.getAllByText("Keep this.")).toHaveLength(1);
  expect(document.querySelector("strong")?.textContent).toBe("Anonymous");
  fireEvent.click(screen.getByRole("button", { name: "Accept edit" }));
  expect(review).toHaveBeenCalledWith(0, "bold", "accept");
});

it.each(["grid", "stepper"] as const)("regular cell block targets have individual controls in %s view", viewMode => {
  const section = { id: "rows", kind: "loop", label: "Any table", fields: [{ name: "topic", label: "Topic" }, { name: "week", label: "Week" }] } as EditableSyllabusSection;
  const before = [{ _rowId: "a", topic: "<p>Original.</p>", week: "Week 1" }, { _rowId: "b", topic: "Keep.", week: "Week 2" }];
  const after = [{ ...before[0], topic: "<p><em>Original.</em></p>" }, before[1]];
  const review = vi.fn();
  render(<SectionAiDiff section={section} existing={before} pending={after} viewMode={viewMode}
    loopPreviewColumns={[{ name: "topic", label: "Topic" }, { name: "week", label: "Week" }]}
    operations={[{ id: "italic", kind: "format_text", instruction: "Italicize first topic", dependsOn: [],
      location: { before: { rowId: "a", field: "topic", path: [0] }, after: { rowId: "a", field: "topic", path: [0] } } }]}
    onReviewField={review} onAccept={vi.fn()} onReject={vi.fn()} />);
  expect(diffLines().map(line => line.getAttribute("data-diff-line"))).toEqual(["removed", "added"]);
  expect(screen.getAllByRole("button", { name: "Accept edit" })).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "Reject edit" }));
  expect(review).toHaveBeenCalledWith(0, "italic", "reject");
});

it("keeps independent paragraph review controls separate", () => {
  const section = { id: "opaque", kind: "variable", label: "Any section" } as EditableSyllabusSection;
  const review = vi.fn();
  render(<SectionAiDiff section={section} existing='<p>Old A.</p><p>Keep.</p><p>Old B.</p>' pending='<p>New A.</p><p>Keep.</p><p>New B.</p>'
    operations={[0, 2].map((index, i) => ({ id: `op-${i}`, kind: "replace_text", instruction: "Edit one paragraph", dependsOn: [],
      location: { before: { rowId: null, field: null, path: [index] }, after: { rowId: null, field: null, path: [index] } } }))}
    onReviewField={review} onAccept={vi.fn()} onReject={vi.fn()} />);
  expect(screen.getAllByText("Keep.")).toHaveLength(1);
  expect(screen.getAllByRole("button", { name: "Accept edit" })).toHaveLength(2);
  fireEvent.click(screen.getAllByRole("button", { name: "Accept edit" })[1]);
  expect(review).toHaveBeenCalledWith(0, "op-1", "accept");
});

it("reviews changed list entries independently with native list structure", () => {
  const section = { id: "opaque", kind: "variable", label: "Any section" } as EditableSyllabusSection;
  const review = vi.fn();
  render(<SectionAiDiff section={section} existing='<h4>References</h4><ul><li>Old A</li><li>Keep B</li><li>Old C</li></ul>'
    pending='<h4>References</h4><ul><li><em>New A</em></li><li>Keep B</li><li>New C</li></ul>'
    operations={[{ id: "rewrite", kind: "replace_text", instruction: "Rewrite first entry", dependsOn: [], location: { before: { rowId: null, field: null, path: [1, 0] }, after: { rowId: null, field: null, path: [1, 0] } } },
      { id: "italic", kind: "format_text", instruction: "Italicize new title", dependsOn: ["rewrite"], location: { before: { rowId: null, field: null, path: [1, 0] }, after: { rowId: null, field: null, path: [1, 0] } } },
      { id: "other", kind: "replace_text", instruction: "Rewrite third entry", dependsOn: [], location: { before: { rowId: null, field: null, path: [1, 2] }, after: { rowId: null, field: null, path: [1, 2] } } }]}
    onReviewField={review} onAccept={vi.fn()} onReject={vi.fn()} />);
  expect(document.querySelectorAll("ul > li")).toHaveLength(3);
  expect(document.querySelector("ul > div")).toBeNull();
  expect(diffLines().length).toBeGreaterThanOrEqual(2);
  expect(screen.getAllByText("Keep B")).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "Accept edits" }));
  expect(review).toHaveBeenCalledWith(0, "rewrite", "accept", undefined, ["rewrite", "italic"]);
  fireEvent.click(screen.getByRole("button", { name: "Reject edit" }));
  expect(review).toHaveBeenCalledWith(0, "other", "reject");
});

it("marks a deleted table row as removed instead of an unchanged row with an edit to accept", () => {
  const section = { id: "rows", kind: "loop", label: "Any table", fields: [{ name: "topic", label: "Topic" }, { name: "week", label: "Week" }] } as EditableSyllabusSection;
  const kept = { _rowId: "a", topic: "Hardware", week: "Weeks 2-3" };
  const doomed = { _rowId: "b", topic: "Operating systems", week: "Weeks 4-5" };
  const review = vi.fn();
  render(<SectionAiDiff section={section} existing={[kept, doomed]} pending={[kept]} viewMode="grid"
    loopPreviewColumns={[{ name: "topic", label: "Topic" }, { name: "week", label: "Week" }]}
    operations={[{ id: "del", kind: "delete_rows", instruction: "Delete Weeks 4-5", dependsOn: [],
      location: { before: { rowId: "b", field: null, path: null }, after: null } }]}
    onReviewField={review} onAccept={vi.fn()} onReject={vi.fn()} />);
  const button = screen.getByRole("button", { name: "Delete row" });
  expect(button.closest("tr")?.textContent).toContain("Operating systems");
  expect(diffLines().filter(line => line.getAttribute("data-diff-line") === "removed")).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "Keep row" }));
  expect(review).toHaveBeenCalledWith(0, "del", "reject");
});
