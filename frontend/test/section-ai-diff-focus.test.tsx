// @vitest-environment node
// Runs under the node environment with a manual jsdom global (see jsdom-env.ts).
import "./jsdom-env";

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SectionAiDiff } from "@/modules/syllabus/components/editor/section-ai-diff";
import type { EditableLoopSection, LoopRowFocusRequest } from "@/modules/syllabus/types/editor";
import type { SyllabusLoopRow } from "@/shared/types/syllabus";

const section: EditableLoopSection = {
  id: "learning_plan",
  label: "Learning Plan",
  kind: "loop",
  fields: [
    { name: "time_frame", semantic: { id: "week", role: "week_range", confirmed: true } },
    { name: "content_area" },
  ],
};

const existingRows: SyllabusLoopRow[] = [
  { time_frame: "Week 1", content_area: "Orientation" },
  { time_frame: "Weeks 2-3", content_area: "Data" },
  { time_frame: "Weeks 4-5", content_area: "Networks" },
  { time_frame: "Weeks 6-7", content_area: "Security" },
];

const pendingRows: SyllabusLoopRow[] = existingRows.map((row, index) => ({
  ...row,
  content_area: index === 2 ? "Networks and protocols" : row.content_area,
}));

const loopPreviewColumns = [
  { name: "time_frame", label: "Time Frame" },
  { name: "content_area", label: "Content Area" },
];

function focusRequest(nonce: number, week: string, rowIndex = 0): LoopRowFocusRequest {
  return { sectionId: "learning_plan", week, rowIndex, nonce };
}

function Harness({
  request,
  onHandled,
  viewMode,
}: {
  request: LoopRowFocusRequest;
  onHandled?: (nonce: number) => void;
  viewMode?: "stepper" | "grid";
}) {
  return (
    <SectionAiDiff
      section={section}
      existing={existingRows}
      pending={pendingRows}
      loopPreviewColumns={loopPreviewColumns}
      onAccept={vi.fn()}
      onReject={vi.fn()}
      viewMode={viewMode}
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

describe("SectionAiDiff View week focus", () => {
  it("pages the pending diff to the flagged week and highlights it", () => {
    const onHandled = vi.fn();
    render(<Harness request={focusRequest(1, "Weeks 4-5")} onHandled={onHandled} />);

    expect(screen.getByText("Networks and protocols")).toBeTruthy();

    const highlighted = document.querySelector('[data-loop-focus-highlight="true"]');
    expect(highlighted).toBeTruthy();
    expect(highlighted?.textContent).toContain("Networks and protocols");
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.instances[0]).toBe(highlighted);
    expect(onHandled).toHaveBeenCalledWith(1);
  });

  it("falls back to the target row index when the week label has no draft match", () => {
    render(<Harness request={focusRequest(2, "Row 4", 2)} onHandled={vi.fn()} />);

    expect(screen.getByText("Networks and protocols")).toBeTruthy();
  });

  it("re-applies a repeat click with a new nonce", () => {
    const onHandled = vi.fn();
    const { rerender } = render(
      <Harness request={focusRequest(3, "Weeks 4-5")} onHandled={onHandled} />,
    );
    expect(scrollIntoView).toHaveBeenCalledTimes(1);

    rerender(<Harness request={focusRequest(4, "Weeks 4-5")} onHandled={onHandled} />);
    expect(scrollIntoView).toHaveBeenCalledTimes(2);
    expect(onHandled).toHaveBeenLastCalledWith(4);
  });

  it("scrolls the exact row in the pending-diff grid view", () => {
    const onHandled = vi.fn();
    render(
      <Harness
        request={focusRequest(5, "Weeks 6-7")}
        onHandled={onHandled}
        viewMode="grid"
      />,
    );

    const highlighted = document.querySelector('tr[data-loop-focus-highlight="true"]');
    expect(highlighted).toBeTruthy();
    expect(highlighted?.textContent).toContain("Weeks 6-7");
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.instances[0]).toBe(highlighted);
    expect(onHandled).toHaveBeenCalledWith(5);
  });
});
