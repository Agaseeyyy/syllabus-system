import { render, screen } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { expect, test, vi } from "vitest";
import { COURSE_SDG_IDS } from "@syllabus-system/shared";
import { ClickToEditField } from "@/modules/syllabus/components/editor/click-to-edit-field";
import { PaginatedLoopGrid } from "@/modules/syllabus/components/editor/paginated-loop-grid";
import type { EditableLoopSection } from "@/modules/syllabus/types/editor";
import type { SyllabusDraftFormValues } from "@/modules/syllabus/types/wizard";

test("field label is opt-in: present by default, suppressed when requested", () => {
  const { rerender } = render(<ClickToEditField label="Content Area" value="<p>Node.js Fundamentals</p>" onChange={vi.fn()} />);
  expect(screen.getByText("Content Area")).toBeTruthy();

  rerender(<ClickToEditField label="Content Area" hideFieldLabel value="<p>Node.js Fundamentals</p>" onChange={vi.fn()} />);
  expect(screen.queryByText("Content Area")).toBeNull();
  expect(screen.getByText("Node.js Fundamentals")).toBeTruthy();
});

test("Learning Plan grid keeps the column header but drops the duplicate in-cell label", () => {
  const section = {
    id: "learning_plan",
    label: "Learning Plan",
    kind: "loop",
    topicContentField: "content_area",
    fields: [
      { name: "content_area", label: "Content Area" },
      { name: "resources", label: "Resources" },
    ],
  } as EditableLoopSection;
  const rows = [{ content_area: "<p>Node.js Fundamentals</p>", resources: "" }];

  function Editor() {
    const form = useForm<SyllabusDraftFormValues>({
      defaultValues: { contents: { [COURSE_SDG_IDS]: "[]", learning_plan: rows } },
    });
    return <PaginatedLoopGrid section={section} control={form.control} rows={rows}
      fixed onAddRow={vi.fn()} onRemoveRow={vi.fn()} atRowCap={false} />;
  }

  render(<Editor />);
  // The column header still names the field; the per-cell card no longer repeats it.
  expect(screen.getByRole("columnheader", { name: "Content Area" })).toBeTruthy();
  expect(screen.getAllByText("Content Area")).toHaveLength(1);
  // The rest of the cell is untouched: value and Topic SDGs picker remain.
  expect(screen.getByText("Node.js Fundamentals")).toBeTruthy();
  expect(screen.getByText("Topic SDGs")).toBeTruthy();
});
