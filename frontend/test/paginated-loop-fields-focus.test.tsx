// @vitest-environment node
// Runs under the node environment with a manual jsdom global (see jsdom-env.ts):
// this sandbox cannot boot a jsdom Vitest worker inside the hardcoded 60s start window.
import "./jsdom-env";

import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/modules/syllabus/components/editor/loop-row-fields", () => ({
  LoopRowFields: ({ rowIndex }: { rowIndex: number }) =>
    React.createElement("div", { "data-testid": `row-${rowIndex}` }),
}));

import { PaginatedLoopFields } from "@/modules/syllabus/components/editor/paginated-loop-fields";
import type { EditableLoopSection, LoopRowFocusRequest } from "@/modules/syllabus/types/editor";
import type { SyllabusDraftFormValues } from "@/modules/syllabus/types/wizard";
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

const rows: SyllabusLoopRow[] = [
  { time_frame: "Week 1", content_area: "Orientation" },
  { time_frame: "Weeks 2-3 (10 hrs)", content_area: "Data" },
  { time_frame: "Weeks 4-5 (10 hrs)", content_area: "Networks" },
];

function focusRequest(
  nonce: number,
  week: string,
  rowIndex = 0,
): LoopRowFocusRequest {
  return { sectionId: "learning_plan", week, rowIndex, nonce };
}

function Harness({
  request,
  onHandled,
  viewMode,
}: {
  request?: LoopRowFocusRequest;
  onHandled?: (nonce: number) => void;
  viewMode?: "stepper" | "grid";
}) {
  const { control } = useForm<SyllabusDraftFormValues>();
  return (
    <PaginatedLoopFields
      section={section}
      control={control}
      rows={rows}
      fixed={false}
      onAddRow={vi.fn()}
      onRemoveRow={vi.fn()}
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

describe("PaginatedLoopFields focus scrolling", () => {
  it("scrolls the loop panel for a first-mount focus request even when the target is row 0", () => {
    const onHandled = vi.fn();
    render(<Harness request={focusRequest(1, "Week 1")} onHandled={onHandled} />);

    const row = screen.getByTestId("row-0");
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.instances[0]).toBe(row.parentElement);
    expect(onHandled).toHaveBeenCalledWith(1);
  });

  it("scrolls to the matched row on first mount", () => {
    render(<Harness request={focusRequest(1, "Weeks 4-5")} />);

    const row = screen.getByTestId("row-2");
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.instances[0]).toBe(row.parentElement);
  });

  it("does not force a scroll on ordinary first entry without a focus request", () => {
    render(<Harness />);

    expect(screen.getByTestId("row-0")).toBeTruthy();
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("keeps scrolling on ordinary page changes after mount", () => {
    render(<Harness />);
    expect(scrollIntoView).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "2" }));

    expect(screen.getByTestId("row-1")).toBeTruthy();
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it("re-scrolls for each new focus nonce and ignores a repeated nonce", () => {
    const onHandled = vi.fn();
    const { rerender } = render(<Harness />);

    rerender(<Harness request={focusRequest(3, "Weeks 2-3")} onHandled={onHandled} />);
    expect(screen.getByTestId("row-1")).toBeTruthy();
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(onHandled).toHaveBeenLastCalledWith(3);

    rerender(<Harness request={focusRequest(3, "Weeks 2-3")} onHandled={onHandled} />);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);

    rerender(<Harness request={focusRequest(4, "Week 1")} onHandled={onHandled} />);
    expect(screen.getByTestId("row-0")).toBeTruthy();
    expect(scrollIntoView).toHaveBeenCalledTimes(2);
    expect(onHandled).toHaveBeenLastCalledWith(4);

    // The owner consumes the request after handling; clearing it must not scroll again.
    rerender(<Harness onHandled={onHandled} />);
    expect(scrollIntoView).toHaveBeenCalledTimes(2);
  });

  it("scrolls the exact target row in grid view and highlights it", () => {
    const onHandled = vi.fn();
    render(
      <Harness
        request={focusRequest(5, "Weeks 4-5")}
        onHandled={onHandled}
        viewMode="grid"
      />,
    );

    const highlighted = document.querySelector('tr[data-loop-focus-highlight="true"]');
    const bodyRows = Array.from(document.querySelectorAll("tbody tr"));
    expect(highlighted).toBeTruthy();
    expect(highlighted).toBe(bodyRows[2]);
    expect(highlighted?.getAttribute("aria-current")).toBe("true");
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.instances[0]).toBe(highlighted);
    expect(onHandled).toHaveBeenCalledWith(5);
  });
});
