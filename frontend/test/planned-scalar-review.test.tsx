// @vitest-environment node
import "./jsdom-env";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { buildSectionAiBindings } from "@/modules/syllabus/components/draft/draft-section-helpers";
import { SectionAiDiff } from "@/modules/syllabus/components/editor/section-ai-diff";
import type { EditableSyllabusSection } from "@/modules/syllabus/types/editor";
import type { AiUpdateProposal } from "@/modules/syllabus/types/ai";

afterEach(cleanup);

it.each([false, true])("uses whole-field controls for a planned scalar (table: %s)", table => {
  const section = { id: "notes", kind: "variable", label: "Notes", field: { name: "notes" } } as EditableSyllabusSection;
  const before = table ? "<table><tr><td>Original</td><td>Keep</td></tr></table>" : "<p>Original</p><p>Keep</p>";
  const after = before.replace("Original", "Revised");
  const accept = vi.fn();
  const reject = vi.fn();
  const proposal: AiUpdateProposal = { proposalId: "proposal", syllabusId: "syllabus", actorId: "user",
    baseUpdatedAt: "2026-10-22T00:00:00.000Z", contractVersion: 2, requiresClarification: false, groups: [{ id: "group", targetSection: "notes", operation: "REPLACE", changes: after,
    authorization: { mode: "section_text", plannedWrites: [{ fieldKey: "notes", rowId: null }] } }] };
  const bindings = buildSectionAiBindings(section, { currentContents: { notes: before }, pendingAiByKey: { notes: after },
    poCount: 1, proposal, onAcceptPendingKey: accept, onRejectPendingKey: reject })!;
  expect(bindings.onReviewFieldPending).toBeUndefined();
  render(<SectionAiDiff section={section} existing={before} pending={after} reviewWholeField={bindings.reviewWholeField}
    onAccept={bindings.onAcceptSectionPending} onReject={bindings.onRejectSectionPending} onReviewField={bindings.onReviewFieldPending} />);
  expect(screen.queryByRole("button", { name: "Accept field" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Reject field" })).toBeNull();
  expect(screen.getAllByText("Keep")).toHaveLength(1);
  bindings.onAcceptSectionPending();
  bindings.onRejectSectionPending();
  expect(accept).toHaveBeenCalledExactlyOnceWith("notes");
  expect(reject).toHaveBeenCalledExactlyOnceWith("notes");
  const legacy = buildSectionAiBindings(section, { currentContents: { notes: before }, pendingAiByKey: { notes: after }, poCount: 1,
    proposal: { ...proposal, groups: [{ ...proposal.groups[0], authorization: { mode: "section_text" } }] } })!;
  expect(legacy.onReviewFieldPending).toBeTypeOf("function");
});
