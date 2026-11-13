// @vitest-environment node
import "./jsdom-env";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { SectionAiDiff } from "@/modules/syllabus/components/editor/section-ai-diff";
import type { ReferenceMapping } from "@/modules/syllabus/types/syllabus-section";
import type { EditableSyllabusSection } from "@/modules/syllabus/types/editor";

afterEach(cleanup);

// A reviewed-but-refused source that was kept as a recommended reading must be
// visible to the instructor. It is never rendered into the citation cell.
const mapping = {
  rowId: "row_1", rowIndex: 0, topicField: "topic", topicHash: "h".repeat(8), topicText: "Data structures",
  classification: "instructional", topics: [], sources: [], evidence: [], assignments: [], gaps: [],
  status: "partial", citationCellHash: "c".repeat(8), renderedCitations: [],
  policyVersion: "1", courseContextHash: null, retrievalStatus: { pathsCompleted: 1, truncated: false, unavailable: false },
  suitableReadings: [{ sourceId: "src1", title: "Algorithms in Depth", identityFingerprint: "fp",
    componentId: "comp1", phrase: "dynamic programming", verdict: "partial",
    reason: "Covers the general topic but not the specific algorithm requested." }],
} as unknown as ReferenceMapping;

it("renders suggested readings separately from credited coverage", () => {
  const section = { id: "plan", kind: "loop", label: "Learning Plan", fields: [{ name: "topic" }] } as EditableSyllabusSection;
  render(<SectionAiDiff section={section} existing={[{ topic: "Old" }]} pending={[{ topic: "New" }]}
    referenceMapping={[mapping]} onAccept={() => {}} onReject={() => {}} />);
  expect(screen.getByText("Suggested readings")).toBeTruthy();
  expect(screen.getByText("Algorithms in Depth")).toBeTruthy();
  expect(screen.getByText(/not credited with covering its topic/)).toBeTruthy();
});
