// @vitest-environment node
// Runs under the node environment with a manual jsdom global (see jsdom-env.ts).
import "./jsdom-env";

import { cleanup, render, screen } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LoopSectionEditor } from "@/modules/syllabus/components/editor/loop-section-editor";
import type {
  EditableLoopSection,
  LoopRowFocusRequest,
} from "@/modules/syllabus/types/editor";
import type { SyllabusDraftFormValues } from "@/modules/syllabus/types/wizard";
import type { SyllabusLoopRow } from "@/shared/types/syllabus";

// The live View week flow runs while the Learning Plan proposal is still open,
// so the review diff (not PaginatedLoopFields) is what must consume the request.
const section: EditableLoopSection = {
  id: "learning_plan",
  label: "Learning Plan",
  kind: "loop",
  fields: [
    { name: "time_frame", semantic: { id: "week", role: "week_range", confirmed: true } },
    { name: "content_area" },
  ],
};

const rows: SyllabusLoopRow[] = [
  { time_frame: "Week 1", content_area: "Orientation" },
  { time_frame: "Weeks 2-3", content_area: "Data" },
  { time_frame: "Weeks 4-5", content_area: "Networks" },
  { time_frame: "Weeks 6-7", content_area: "Security" },
];

const pendingRows: SyllabusLoopRow[] = rows.map((row, index) => ({
  ...row,
  content_area: index === 2 ? "Networks and protocols" : row.content_area,
}));

function Harness({
  request,
  onHandled,
}: {
  request: LoopRowFocusRequest;
  onHandled: (nonce: number) => void;
}) {
  const form = useForm<SyllabusDraftFormValues>({
    defaultValues: { contents: { learning_plan: rows } },
  });
  return (
    <LoopSectionEditor
      section={section}
      control={form.control}
      setValue={form.setValue}
      sectionAi={{
        pendingForSection: pendingRows,
        existingForSection: rows,
        isGeneratingThisSection: false,
        sectionAiDisabled: false,
        onAcceptSectionPending: vi.fn(),
        onRejectSectionPending: vi.fn(),
      }}
      focusRequest={request}
      onFocusRequestHandled={onHandled}
    />
  );
}

let scrollIntoView: ReturnType<typeof vi.fn>;

beforeEach(() => {
  scrollIntoView = vi.fn();
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    writable: true,
    value: scrollIntoView,
  });
});

afterEach(cleanup);

describe("LoopSectionEditor pending-proposal focus", () => {
  it("routes View week into the review diff instead of dropping it", () => {
    const onHandled = vi.fn();
    render(
      <Harness
        request={{ sectionId: "learning_plan", week: "Weeks 4-5", rowIndex: 2, nonce: 1 }}
        onHandled={onHandled}
      />,
    );

    expect(screen.getByText("Networks and protocols")).toBeTruthy();
    expect(document.querySelector('[data-loop-focus-highlight="true"]')).toBeTruthy();
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(onHandled).toHaveBeenCalledWith(1);
  });
});
