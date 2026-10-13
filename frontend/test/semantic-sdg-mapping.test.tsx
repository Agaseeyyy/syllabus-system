import { act, cleanup, render } from "@testing-library/react";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { TOPIC_ROW_ID, TOPIC_SDG_IDS, TOPIC_SDG_MAPPING } from "@syllabus-system/shared";
import { useSemanticSdgMapping } from "@/modules/syllabus/hooks/use-semantic-sdg-mapping";
import type { SyllabusDraftFormValues } from "@/modules/syllabus/types/wizard";
import type { TemplateStructure } from "@/modules/syllabus/types/syllabus";

const { map } = vi.hoisted(() => ({ map: vi.fn() }));
vi.mock("@/modules/syllabus/actions/map-sdg-content.action", () => ({ mapSdgContent: map }));
const structure = { variables: [], loops: [{ name: "renamed_rows", semantic: { id: "loop-id", role: "learning_plan", confirmed: true },
  fields: [{ name: "renamed_content", semantic: { id: "field-id", role: "learning_content", confirmed: true } }] }] } as TemplateStructure;
const content = '<p>Research</p><p data-sdg-focus="true">(4) Quality Education</p>';
const metadata = JSON.stringify({ version: 1, status: "mapped", content, ids: ["SDG4"] });
beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

test("legacy mappings update field content and stored selections once without remapping the result", async () => {
  let form!: ReturnType<typeof useForm<SyllabusDraftFormValues>>;
  map.mockResolvedValue({ ok: true, issues: [], mappings: [{ section: "renamed_rows", rowIndex: 0,
    field: "renamed_content", sourceText: "An unfamiliar goal annotation", content, ids: ["SDG4"], metadata }] });
  function Editor() {
    const editorForm = useForm<SyllabusDraftFormValues>({ defaultValues: { contents: { renamed_rows: [{ renamed_content: "An unfamiliar goal annotation", [TOPIC_ROW_ID]: "stable-row" }] } } });
    useEffect(() => { form = editorForm; }, [editorForm]);
    useSemanticSdgMapping("draft", structure, editorForm, false);
    return null;
  }
  render(<Editor />);
  await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
  const rows = form.getValues("contents").renamed_rows;
  expect(Array.isArray(rows) && rows[0].renamed_content).toBe(content);
  expect(Array.isArray(rows) && rows[0][TOPIC_SDG_IDS]).toBe('["SDG4"]');
  expect(Array.isArray(rows) && rows[0][TOPIC_SDG_MAPPING]).toBe(metadata);
  await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  expect(map).toHaveBeenCalledOnce();
});

test("a late mapping response cannot overwrite newly edited content", async () => {
  let form!: ReturnType<typeof useForm<SyllabusDraftFormValues>>;
  let finish!: (result: unknown) => void;
  map.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  function Editor() {
    const editorForm = useForm<SyllabusDraftFormValues>({ defaultValues: { contents: { renamed_rows: [{ renamed_content: "Old goal annotation", [TOPIC_ROW_ID]: "stable-row" }] } } });
    useEffect(() => { form = editorForm; }, [editorForm]);
    useSemanticSdgMapping("draft", structure, editorForm, false);
    return null;
  }
  render(<Editor />);
  await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
  act(() => form.setValue("contents.renamed_rows.0.renamed_content", "New authored topic"));
  await act(async () => { finish({ ok: true, issues: [], mappings: [{ section: "renamed_rows", rowIndex: 0,
    field: "renamed_content", sourceText: "Old goal annotation", content, ids: ["SDG4"], metadata }] }); });
  const rows = form.getValues("contents").renamed_rows;
  expect(Array.isArray(rows) && rows[0].renamed_content).toBe("New authored topic");
});

test("read-only views never invoke semantic mapping", async () => {
  function Editor() {
    const form = useForm<SyllabusDraftFormValues>({ defaultValues: { contents: { renamed_rows: [{ renamed_content: "Unmapped" }] } } });
    useSemanticSdgMapping("draft", structure, form, true);
    return null;
  }
  render(<Editor />);
  await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  expect(map).not.toHaveBeenCalled();
});
