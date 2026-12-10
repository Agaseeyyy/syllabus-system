import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { vi, test, expect, beforeEach } from "vitest";
import { COURSE_SDG_IDS, COURSE_SDG_SELECTION, TOPIC_SDG_IDS, TOPIC_SDG_MAPPING, COURSE_SDG_MAPPING, removeTopicSdgAnnotation, renderTopicSdgAnnotation, formatSdgLabel } from "@syllabus-system/shared";
import { TopicSdgField } from "@/modules/syllabus/components/editor/topic-sdg-field";
import { CourseSdgSuggestions } from "@/modules/syllabus/components/draft/course-sdg-suggestions";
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

test("picker changes remove only marked annotations, independent of their text", () => {
  const body = '<p><strong>Research</strong></p>';
  const original = body + '<section data-sdg-focus="true"><em>Unfamiliar translated annotation</em></section><p>Keep this note.</p>';
  expect(removeTopicSdgAnnotation(original)).toBe(body + '<p>Keep this note.</p>');
});

test("re-mapping keeps the GAD highlight and rebuilds the SDG label", () => {
  const cell = '<p><span data-annotation="gad">gender-responsive design</span> and <span data-annotation="sdg">Quality Education</span> projects</p>';
  const remapped = removeTopicSdgAnnotation(cell) + renderTopicSdgAnnotation([formatSdgLabel("SDG4", "Quality Education")]);
  expect(remapped).toContain('data-annotation="gad"');
  expect(remapped).not.toContain('data-annotation="sdg"');
  expect(remapped).toContain("SDG Focus:");
});

for (const topic of ["Research (a differently phrased SDG annotation)", "<p>Research</p><p data-sdg-focus=\"true\"><b>Metas mundiales:</b> educación de calidad</p>"]) {
  test(`topic picker reads semantic IDs without matching the label: ${topic}`, async () => {
    function Editor() {
      const metadata = JSON.stringify({ version: 1, status: "mapped", content: topic, ids: ["SDG4"] });
      const form = useForm<SyllabusDraftFormValues>({ defaultValues: { contents: { [COURSE_SDG_IDS]: '["SDG4"]', rows: [{ topic, [TOPIC_SDG_IDS]: '["SDG4"]', [TOPIC_SDG_MAPPING]: metadata }] } } });
      return <TopicSdgField value={topic} onChange={vi.fn()} label="Content" sectionId="rows" rowIndex={0}
        control={form.control} catalog={catalog} disabled={false} />;
    }
    render(<Editor />);
    fireEvent.click(screen.getByRole("button", { name: "Content topic SDGs choices" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Quality Education" }).getAttribute("aria-pressed")).toBe("true"));
  });
}

test("unmapped imported text cannot append another footer", () => {
  function Editor() {
    const form = useForm<SyllabusDraftFormValues>({ defaultValues: { contents: { [COURSE_SDG_IDS]: '["SDG4"]', rows: [{ topic: 'Legacy goals text' }] } } });
    return <TopicSdgField value="Legacy goals text" onChange={vi.fn()} label="Content" sectionId="rows" rowIndex={0}
      control={form.control} catalog={catalog} disabled={false} />;
  }
  render(<Editor />);
  expect((screen.getByRole("button", { name: "Content topic SDGs choices" }) as HTMLButtonElement).disabled).toBe(true);
});

test("Selections preselects SDGs from the current mapped course header despite empty stored choices", async () => {
  function Editor() {
    const form = useForm<SyllabusDraftFormValues>({ defaultValues: { contents: { renamed_header: '<p>Unfamiliar heading and translated goal</p>', [COURSE_SDG_MAPPING]: JSON.stringify({ version: 1, status: 'mapped', content: '<p>Unfamiliar heading and translated goal</p>', ids: ['SDG4'] }) } } });
    const syllabi = { id: "draft", choiceSelections: { [COURSE_SDG_SELECTION]: [] }, selectedProgramOutcomeIds: [],
      standardsContext: { templateId: "template", choiceCatalogs: [catalog], outcomes: [] },
      template: { structure: { variables: [{ name: "renamed_header", binding: "sdg_focus" }], loops: [] } },
    } as unknown as SyllabusDraft;
    return <DraftStandardsSelections syllabi={syllabi} form={form} disabled={false} open onOpenChange={vi.fn()} />;
  }
  render(<Editor />);
  await waitFor(() => expect(screen.getByRole("checkbox", { name: "Quality Education" }).getAttribute("aria-checked")).toBe("true"));
});

test("topic picker offers only assigned course SDGs and stores IDs", async () => {
  const capture = vi.fn<(form: ReturnType<typeof useForm<SyllabusDraftFormValues>>) => void>();
  function Editor() {
    const form = useForm<SyllabusDraftFormValues>({ defaultValues: { contents: { [COURSE_SDG_IDS]: '["SDG4"]', rows: [{ topic: "Research", [TOPIC_SDG_IDS]: "[]", [TOPIC_SDG_MAPPING]: JSON.stringify({ version: 1, status: "none", content: "Research", ids: [] }) }] } } });
    useEffect(() => { capture(form); }, [form]);
    return <TopicSdgField value="Research" onChange={vi.fn()} label="Content" sectionId="rows" rowIndex={0}
      control={form.control} catalog={catalog} disabled={false} />;
  }
  render(<Editor />);
  fireEvent.click(screen.getByRole("button", { name: "Content topic SDGs choices" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Quality Education" })).toBeTruthy());
  expect(screen.queryByRole("button", { name: "Partnerships" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Quality Education" }));
  const rows = capture.mock.calls[0][0].getValues("contents").rows;
  expect(Array.isArray(rows) && rows[0][TOPIC_SDG_IDS]).toBe('["SDG4"]');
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

for (const assigned of [false, true]) test(`SAM recommendations ${assigned ? "skip assigned courses" : "start automatically"}`, async () => {
  const review = vi.fn();
  function Editor() {
    const contents = { [COURSE_SDG_IDS]: assigned ? '["SDG4"]' : "[]", description: "Accessible learning." };
    const form = useForm<SyllabusDraftFormValues>({ defaultValues: { contents } });
    const syllabi = { id: "draft", contents, choiceSelections: { [COURSE_SDG_SELECTION]: assigned ? ["SDG4"] : [] },
      standardsContext: { templateId: "template", choiceCatalogs: [catalog], outcomes: [] },
      template: { structure: { variables: [{ name: "description", binding: "course_description" }], loops: [] } },
    } as unknown as SyllabusDraft;
    return <CourseSdgSuggestions syllabi={syllabi} form={form} disabled={false} onReview={review} />;
  }
  render(<Editor />);
  if (assigned) expect(request).not.toHaveBeenCalled();
  else {
    await waitFor(() => expect(request).toHaveBeenCalledOnce());
    await waitFor(() => expect(screen.getByText("Accessible education.")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Review suggested SDGs" }));
    expect(review).toHaveBeenCalledWith(["SDG4"]);
    expect(request).toHaveBeenCalledOnce();
  }
});
