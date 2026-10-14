import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SectionAiDiff } from "@/modules/syllabus/components/editor/section-ai-diff";
import type { EditableSyllabusSection } from "@/modules/syllabus/types/editor";

afterEach(cleanup);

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
