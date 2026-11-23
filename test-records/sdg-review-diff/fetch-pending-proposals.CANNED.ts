"use server";

import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";
import { requireUser } from "@/shared/lib/auth/require-user";
import { readApiError } from "@/modules/syllabus/utils/api-error";
import type { AiUpdateProposal } from "@/modules/syllabus/types/ai";

const OPS = [
  { id: "op_6327805d-1596-4d80-b794-b8cc5cfb643d", rowId: "ca98ea90-a397-4124-8181-2503110bbbcc", text: "Course Orientation Capstone Project 2 Guidelines and Deliverables" },
  { id: "op_04cebde3-e90e-4d17-96c1-2389282adacd", rowId: "35036bfa-435d-446a-9ed3-7a9ec854250e", text: "Chapter 4 Content and Formatting 80% System/Software Prototype with Data Process Model (Logical Diagram)" },
  { id: "op_c6f99c87-02b4-4161-8d70-0f570d6cd2b0", rowId: "71526433-5aba-4964-beec-3370d6914d3d", text: "Chapter 5 Content and Formatting 100% System/ Software Prototype with Data Process Model (Logical Diagram)" },
  { id: "op_f1404f1f-cc8c-4d6c-aaf1-567e42317ae3", rowId: "fd07cda7-fce3-49c3-987f-2da4eb59cc52", text: "Finalizing Chapter 1 – 5 and System Output Pre-Oral Defense Preparation" },
  { id: "op_e9bd1c39-2eec-45df-8226-586827bc5e05", rowId: "3e4f810b-13e2-43f7-9fb2-06cf431a918b", text: "Pre-Oral Defense" },
  { id: "op_5a0dcdbe-378a-429d-a1ea-623f1975b97f", rowId: "cfb55521-09bd-42c3-abee-7b746572dc8a", text: "Content and Formatting of the Preliminary Pages, Bibliography and Appendices 100% Final System Prototype with Data Process Model Intellectual Property Rights Final Oral Defense Preparation" },
  { id: "op_99402f5e-baff-4f88-8fd6-fbb0d21dd8c4", rowId: "05adb7ac-a7cf-46fd-98ac-4def3d6e6dca", text: "Final Oral Defense" },
  { id: "op_9e9dc888-2a7b-4e27-987f-fb4b28a0ea44", rowId: "7e05b5c0-1f6a-4bd9-b11b-22ef4dd4aa94", text: "Paper Publication Preparation (ACM Format of the Manuscript) Bluebook Preparation" },
];

/** TEMP LIVE-VERIFY ONLY. Client-side canned proposal: no server/draft writes. */
function cannedProposal(): AiUpdateProposal {
  return {
    id: "prop_b842aa7077e018278a6ec674",
    syllabusId: "cmwryejfv000190sew6arcwh3",
    status: "PROPOSED",
    contractVersion: 3,
    groups: [{
      id: "group_1", operation: "REFINE", targetSection: "learning_plan",
      changes: { values: OPS.map(op => ({ operationId: op.id, value: { text: op.text, marks: [], sdgIds: ["SDG3", "SDG4"] } })) },
      metadata: { operations: OPS.map(op => ({ id: op.id, kind: "replace_text", location: {
        before: { rowId: op.rowId, field: "content_area", path: [] },
        after: { rowId: op.rowId, field: "content_area", path: [] },
      } })) },
    }],
  } as unknown as AiUpdateProposal;
}

export async function fetchPendingProposals(
  syllabusId: string,
): Promise<{ ok: true; proposals: AiUpdateProposal[] } | { ok: false; error: string }> {
  await requireUser();
  return { ok: true, proposals: [cannedProposal()] };
}
