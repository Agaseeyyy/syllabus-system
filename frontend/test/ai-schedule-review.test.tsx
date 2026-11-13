// @vitest-environment node
import "./jsdom-env";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { getScheduleReviewSections } from "@/modules/syllabus/utils/ai-schedule-review";
import { buildSectionAiBindings } from "@/modules/syllabus/components/draft/draft-section-helpers";
import { SectionAiDiff } from "@/modules/syllabus/components/editor/section-ai-diff";
import type { AiUpdateProposal } from "@/modules/syllabus/types/ai";
import type { EditableSyllabusSection } from "@/modules/syllabus/types/editor";

afterEach(cleanup);

it("renders durable selected-source decisions without claiming they were applied", () => {
  const section = { id: "schedule", kind: "loop", label: "Learning Plan", fields: [{ name: "topic" }] } as EditableSyllabusSection;
  render(<SectionAiDiff section={section} existing={[{ topic: "Old" }]} pending={[{ topic: "New" }]}
    selectionSummary={{ exclusive: true, books: [{ id: "book", title: "Selected book", eligibility: "resolved",
      finalStatus: "cited_weekly",
      uses: [{ kind: "weekly", rowIndex: 0, topic: "Network configuration", role: "credited", inBibliography: true }],
      decisions: [{ rowId: "row", topic: "Network configuration", verdict: "unsupported", reason: null }] }] }}
    onAccept={() => {}} onReject={() => {}} />);
  expect(screen.getByText("Selected source assessment")).toBeTruthy();
  expect(screen.getByText(/Network configuration: unsupported/)).toBeTruthy();
  expect(screen.getByText(/proposed results, not applied/)).toBeTruthy();
  // Final validated use is shown distinctly from the refusal decision.
  expect(screen.getByText(/cited in a weekly plan/)).toBeTruthy();
  expect(screen.getByText(/Cited in week row 1/)).toBeTruthy();
});
const bundle = [{ sectionKey: "schedule" }, { sectionKey: "requirements" }];
const proposal: AiUpdateProposal = { proposalId: "p", syllabusId: "s", actorId: "u", baseUpdatedAt: "v", contractVersion: 2,
  requiresClarification: false, groups: ["schedule", "requirements", "notes"].map(targetSection => ({
    id: targetSection, targetSection, operation: "REGENERATE", changes: [],
    metadata: { plannerVersion: 5, contextReadKeys: ["schedule", "requirements", "notes"],
      ...(targetSection === "notes" ? {} : { scheduleBundle: bundle }) },
  })) };

it("distinguishes jointly rejected schedule sections from all required acceptance dependencies", () => {
  expect(getScheduleReviewSections(proposal, "schedule", ["schedule", "requirements", "notes"]))
    .toEqual({ reject: ["schedule", "requirements"], accept: ["schedule", "requirements", "notes"] });
  expect(getScheduleReviewSections(proposal, "requirements", ["schedule", "requirements"]))
    .toEqual({ reject: ["requirements", "schedule"], accept: ["requirements", "schedule"] });
  expect(getScheduleReviewSections(proposal, "notes", ["schedule", "requirements", "notes"])).toBeUndefined();
  expect(getScheduleReviewSections(null, "schedule", ["schedule"])).toBeUndefined();
  expect(getScheduleReviewSections(proposal, "schedule", ["schedule"])).toBeUndefined();
});

it("follows overlapping bundles without including absent pending sections", () => {
  const overlapping = { ...proposal, groups: [...proposal.groups, { ...proposal.groups[0], id: "extra",
    metadata: { scheduleBundle: [{ sectionKey: "requirements" }, { sectionKey: "extra" }, null, {}] } }] };
  expect(getScheduleReviewSections(overlapping, "schedule", ["schedule", "requirements", "extra"])?.reject)
    .toEqual(["schedule", "requirements", "extra"]);
});

it.each([false, true])("explains linked decisions and hides partial table review (disabled: %s)", disabled => {
  const section = { id: "schedule", kind: "loop", label: "Learning Plan", fields: [{ name: "week" }, { name: "topic" }] } as EditableSyllabusSection;
  const sections = [section, { ...section, id: "requirements", label: "Course Requirements" }, { ...section, id: "notes", label: "Notes" }];
  const before = [{ _rowId: "r", week: "Week 18", topic: "Keep topic" }];
  const after = [{ ...before[0], week: "Week 19" }];
  const accept = vi.fn(); const reject = vi.fn();
  const bindings = buildSectionAiBindings(section, { sections, proposal, poCount: 1,
    currentContents: { schedule: before }, pendingAiByKey: { schedule: after, requirements: after, notes: "Revised" },
    onAcceptPendingKey: accept, onRejectPendingKey: reject })!;
  expect(bindings.onReviewFieldPending).toBeUndefined();
  render(<SectionAiDiff section={section} existing={before} pending={after} loopPreviewColumns={[{ name: "week", label: "Week" }, { name: "topic", label: "Topic" }]}
    linkedReview={bindings.linkedReview} onAccept={bindings.onAcceptSectionPending} onReject={bindings.onRejectSectionPending} disabled={disabled} />);
  expect(screen.getByRole("note").textContent).toContain("Learning Plan and Course Requirements");
  expect(screen.getByRole("note").textContent).toContain("same draft: Notes");
  expect(screen.queryByRole("button", { name: "Accept field" })).toBeNull();
  const acceptButton = screen.getByRole("button", { name: "Accept linked sections (3)" });
  const rejectButton = screen.getByRole("button", { name: "Reject linked sections (2)" });
  fireEvent.click(acceptButton); fireEvent.click(rejectButton);
  expect(accept).toHaveBeenCalledTimes(disabled ? 0 : 1);
  expect(reject).toHaveBeenCalledTimes(disabled ? 0 : 1);
});
