import { describe, expect, it } from "vitest";
import { applyOpsToSectionHtml, toReviewChanges } from "@/modules/syllabus/utils/mappers/ai-proposal-review";
import type { AiUpdateProposal } from "@/modules/syllabus/types/ai";

const section = "course_assessment_measures";
const currentHtml = "<p>Header</p><table><thead><tr><th>Criterion</th></tr></thead><tbody><tr><td>Old A</td></tr><tr><td>Old B</td></tr></tbody></table>";
// root[1]=table, [1]=tbody, [row][0]=td — the path shape the backend records.
const pathA = [1, 1, 0, 0];
const pathB = [1, 1, 1, 0];

function opsProposal(values: unknown[], operations: unknown[]): AiUpdateProposal {
  return {
    proposalId: "prop_test",
    syllabusId: "syl_test",
    actorId: "usr_test",
    baseUpdatedAt: "2026-01-01T00:00:00.000Z",
    contractVersion: 3,
    requiresClarification: false,
    groups: [{
      id: "group_1",
      operation: "REFINE",
      targetSection: section,
      changes: { values },
      authorization: { mode: "document_operations" },
      metadata: { operations },
    }],
  } as unknown as AiUpdateProposal;
}

const operation = (id: string, path: number[]) => ({
  id, kind: "replace_text", instruction: "Rewrite", dependsOn: [],
  location: { before: { rowId: null, field: null, path }, after: { rowId: null, field: null, path } },
});

describe("ops proposal review adapter (§64)", () => {
  it("reconstructs the suggested section HTML from cell values at their saved paths", () => {
    const proposal = opsProposal(
      [
        { operationId: "op-a", value: "New A" },
        { operationId: "op-b", value: "New B" },
      ],
      [operation("op-a", pathA), operation("op-b", pathB)],
    );
    const preview = toReviewChanges(proposal, { [section]: currentHtml });
    expect(preview[section]).toBe("<p>Header</p><table><thead><tr><th>Criterion</th></tr></thead><tbody><tr><td>New A</td></tr><tr><td>New B</td></tr></tbody></table>");
    // Stored proposal is never mutated: apply still reads the original row.
    expect((proposal.groups[0].changes as { values: unknown[] }).values[0]).toEqual({ operationId: "op-a", value: "New A" });
  });

  it("handles a 72-cell REFINE group without truncation or row blowups", () => {
    const cells = Array.from({ length: 72 }, (_, i) => `<td>old ${i}</td>`).join("");
    const html = `<table><tbody><tr>${cells}</tr></tbody></table>`;
    const values = Array.from({ length: 72 }, (_, i) => ({ operationId: `op-${i}`, value: `new ${i}` }));
    const operations = Array.from({ length: 72 }, (_, i) => operation(`op-${i}`, [0, 0, 0, i]));
    const preview = toReviewChanges(opsProposal(values, operations), { [section]: html });
    const out = preview[section] as string;
    expect((out.match(/<td>/g) ?? []).length).toBe(72);
    expect(out).toContain("<td>new 0</td>");
    expect(out).toContain("<td>new 71</td>");
    expect(out).not.toContain("old 0");
  });

  it("uses a whole-cell { text } value verbatim (canonical references cell)", () => {
    const canonical = "<p><strong>Books</strong></p><ul data-list-style=\"disc\"><li>One</li></ul>";
    const proposal = opsProposal(
      [{ operationId: "op-whole", value: { text: canonical, marks: [] } }],
      [{ id: "op-whole", kind: "insert_text", location: { before: { path: [4, 12] }, after: null } }],
    );
    expect(toReviewChanges(proposal, { [section]: currentHtml })[section]).toBe(canonical);
  });

  it("applies ops from multiple groups targeting the same section in order", () => {
    const first = opsProposal(
      [{ operationId: "op-a", value: "New A" }],
      [operation("op-a", pathA)],
    );
    const second = opsProposal(
      [{ operationId: "op-b", value: "New B" }],
      [operation("op-b", pathB)],
    );
    first.groups.push(...second.groups);
    const out = toReviewChanges(first, { [section]: currentHtml })[section] as string;
    expect(out).toContain("<td>New A</td>");
    expect(out).toContain("<td>New B</td>");
  });

  it("skips unresolvable values instead of rendering a broken object", () => {
    const proposal = opsProposal(
      [{ operationId: "op-missing", value: "Ghost" }],
      [operation("op-missing", [99, 99])],
    );
    expect(toReviewChanges(proposal, { [section]: currentHtml })[section]).toBe(currentHtml);
  });

  it("passes standard and legacy shapes through byte-identically", () => {
    const standard = {
      proposalId: "prop_std", syllabusId: "s", actorId: "u",
      baseUpdatedAt: "x", contractVersion: 2, requiresClarification: false,
      groups: [
        { id: "g1", operation: "REGENERATE", targetSection: "a", changes: "<p>HTML</p>" },
        { id: "g2", operation: "REFINE", targetSection: "b", changes: [{ topic: "Row" }] },
        { id: "g3", operation: "APPEND", targetSection: "c", changes: { newRows: [{ week: "1" }] } },
        { id: "g4", operation: "APPEND", targetSection: "d", changes: [{ week: "2" }] },
        { id: "g5", operation: "REFINE", targetSection: "e", changes: { legacy: true } },
      ],
    } as unknown as AiUpdateProposal;
    const preview = toReviewChanges(standard, {});
    expect(preview).toEqual({
      a: "<p>HTML</p>",
      b: [{ topic: "Row" }],
      c: [{ week: "1" }],
      d: [{ week: "2" }],
      e: { legacy: true },
    });
  });

  it("returns an empty preview for a missing proposal and ignores groups without a target", () => {
    expect(toReviewChanges(null, {})).toEqual({});
    const proposal = {
      groups: [{ id: "g", operation: "REFINE", changes: { values: [] } }],
    } as unknown as AiUpdateProposal;
    expect(toReviewChanges(proposal, {})).toEqual({});
  });

  it("exposes a reusable pure applier (identity when there are no values)", () => {
    expect(applyOpsToSectionHtml(currentHtml, [], [])).toBe(currentHtml);
  });
});
