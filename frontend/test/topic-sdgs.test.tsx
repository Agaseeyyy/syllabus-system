import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { vi, test, expect, beforeEach } from "vitest";
import { COURSE_SDG_IDS, COURSE_SDG_SELECTION, TOPIC_SDG_IDS } from "@syllabus-system/shared";
import { TopicSdgField } from "@/modules/syllabus/components/editor/topic-sdg-field";
import { DraftStandardsSelections } from "@/modules/syllabus/components/draft/draft-standards-selections";
import type { SyllabusDraftFormValues } from "@/modules/syllabus/types/wizard";
import type { SyllabusChoiceCatalog, SyllabusDraft } from "@/modules/syllabus/types/syllabus";

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/modules/syllabus/actions/sdg-suggestions.action", () => ({ requestSdgSuggestions: request }));
vi.mock("@/modules/syllabus/actions/update-syllabus.action", () => ({ updateSyllabusSelections: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/modules/syllabus/components/editor/click-to-edit-field", () => ({
  ClickToEditField: ({ value, extraFooter }: { value: string; extraFooter: React.ReactNode }) => <div>{value}{extraFooter}</div>,
}));
const catalog = { key: "sdg", label: "SDGs", selectionMode: "multiple", fieldNames: [COURSE_SDG_SELECTION], requiredFields: [],
  options: [{ id: "SDG4", label: "Quality Education" }, { id: "SDG17", label: "Partnerships" }],
} as SyllabusChoiceCatalog;
beforeEach(() => { vi.clearAllMocks(); request.mockResolvedValue({ ok: true, suggestions: [{ id: "SDG4", reason: "Accessible education." }] }); });

test("topic picker offers only assigned course SDGs and stores IDs", async () => {
  const capture = vi.fn<(form: ReturnType<typeof useForm<SyllabusDraftFormValues>>) => void>();
  function Editor() {
    const form = useForm<SyllabusDraftFormValues>({ defaultValues: { contents: { [COURSE_SDG_IDS]: '["SDG4"]', rows: [{ topic: "Research", [TOPIC_SDG_IDS]: "[]" }] } } });
    useEffect(() => { capture(form); }, [form]);
    return <TopicSdgField value="Research" onChange={vi.fn()} label="Content" sectionId="rows" rowIndex={0}
      control={form.control} catalog={catalog} disabled={false} />;
  }
  render(<Editor />);
  fireEvent.click(screen.getByRole("button", { name: "Content topic SDGs choices" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Quality Education" })).toBeTruthy());
  expect(screen.queryByRole("button", { name: "Partnerships" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Quality Education" }));
  expect(capture.mock.calls[0][0].getValues("contents").rows).toEqual([{ topic: "Research", [TOPIC_SDG_IDS]: '["SDG4"]' }]);
});

test("a topic with no course scope cannot choose catalog goals", () => {
  function Editor() {
    const form = useForm<SyllabusDraftFormValues>({ defaultValues: { contents: { rows: [{ topic: "Research" }] } } });
    return <TopicSdgField value="Research" onChange={vi.fn()} label="Content" sectionId="rows" rowIndex={0}
      control={form.control} catalog={catalog} disabled={false} />;
  }
  render(<Editor />);
  expect(screen.getByText("Choose course SDGs in Selections first.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Content topic SDGs choices" })).toBeNull();
});

for (const assigned of [false, true]) test(`automatic recommendations ${assigned ? "skip assigned courses" : "start before Selections opens"}`, async () => {
  function Editor() {
    const contents = { [COURSE_SDG_IDS]: assigned ? '["SDG4"]' : "[]", description: "Accessible learning." };
    const form = useForm<SyllabusDraftFormValues>({ defaultValues: { contents } });
    const syllabi = { id: "draft", contents, choiceSelections: { [COURSE_SDG_SELECTION]: assigned ? ["SDG4"] : [] },
      standardsContext: { templateId: "template", choiceCatalogs: [catalog], outcomes: [] },
    } as unknown as SyllabusDraft;
    return <DraftStandardsSelections syllabi={syllabi} form={form} disabled={false} />;
  }
  render(<Editor />);
  if (assigned) expect(request).not.toHaveBeenCalled();
  else {
    await waitFor(() => expect(request).toHaveBeenCalledOnce());
    expect(screen.queryByText("Suggested course SDGs")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Selections" }));
    await waitFor(() => expect(screen.getByText("Accessible education.")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Use suggested SDGs" }));
    await waitFor(() => expect(screen.queryByText("Suggested course SDGs")).toBeNull());
    expect(request).toHaveBeenCalledOnce();
  }
});
