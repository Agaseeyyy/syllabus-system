import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CreateSyllabusWizard } from "@/modules/syllabus/components/create-syllabus/create-syllabus-wizard";
import type { SyllabusDraft } from "@/modules/syllabus/types/syllabus";
import { TooltipProvider } from "@/shared/components/ui/tooltip";

const mocks = vi.hoisted(() => ({ path: "/admin/syllabi-list/create-syllabus", context: vi.fn(), suggest: vi.fn(), createSuggest: vi.fn(), save: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push, back: vi.fn() }), usePathname: () => mocks.path }));
vi.mock("@/shared/hooks/use-syllabus-detail-href", () => ({ useSyllabusDetailHref: () => (id: string) => `/draft/${id}` }));
vi.mock("@/shared/hooks/use-action-feedback", () => ({ useActionFeedback: vi.fn() }));
vi.mock("@/modules/syllabus/actions/get-creation-context.action", () => ({ getCreationContext: mocks.context }));
vi.mock("@/modules/syllabus/actions/sdg-suggestions.action", () => ({ requestSdgSuggestions: mocks.suggest, requestCreationSdgSuggestions: mocks.createSuggest }));
vi.mock("@/modules/syllabus/actions/update-syllabus.action", () => ({ updateSyllabusSelections: mocks.save, updateSyllabusProgramOutcomes: mocks.save }));
vi.mock("@/modules/syllabus/actions/create-syllabus.action", () => ({ createSyllabus: vi.fn() }));
vi.mock("@/modules/syllabus/components/import-syllabus-dialog", () => ({ ImportSyllabusDialog: () => null }));
vi.mock("@/modules/syllabus/components/revise-from-repository-dialog", () => ({ ReviseFromRepositoryDialog: () => null }));
vi.mock("@/modules/syllabus/components/create-syllabus/draft-summary", () => ({ DraftSummary: () => null }));
vi.mock("@/modules/syllabus/components/create-syllabus/draft-creation-loading", () => ({ DraftCreationLoadingOverlay: () => null }));
vi.mock("@/modules/syllabus/components/create-syllabus/course-step", () => ({ CourseStep: () => <p>Course selection</p> }));
vi.mock("@/modules/syllabus/components/create-syllabus/program-outcomes-step", () => ({ ProgramOutcomesStep: ({ onSelectedOutcomeIdsChange }: { onSelectedOutcomeIdsChange: (ids: string[]) => void }) => <button onClick={() => onSelectedOutcomeIdsChange(["po"])}>Choose outcome</button> }));
vi.mock("@/modules/syllabus/components/editor/click-to-edit-field", () => ({ ClickToEditField: ({ value, onChange }: { value: string; onChange: (value: string) => void }) => <textarea aria-label="Course description" value={value} onChange={event => onChange(event.target.value)} /> }));

const context = { templateId: "template", courseDescription: "Database description", outcomes: [{ id: "po", text: "Develop systems", code: "PO1", indicators: [] }], readiness: [], revision: "revision", grading: {}, signatories: {}, choiceCatalogs: [{ key: "sdg", label: "SDGs", selectionMode: "multiple", fieldNames: ["_courseSdgs"], requiredFields: ["_courseSdgs"], options: [{ id: "SDG9", label: "Industry and infrastructure" }] }] };
const draft = { id: "draft", courseId: "course", programId: "programPlan", updatedAt: "2026-10-27T00:00:00Z", selectedProgramOutcomes: [], selectedProgramOutcomeIds: ["po"], choiceSelections: {}, contents: { overview: "Imported web systems description" }, standardsContext: context, template: { id: "template", structure: { variables: [{ name: "overview", binding: "course_description" }], loops: [] } } } as unknown as SyllabusDraft;
afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  mocks.context.mockResolvedValue({ ok: true, data: context });
  mocks.suggest.mockResolvedValue({ ok: true, suggestions: [{ id: "SDG9", reason: "Develops digital infrastructure." }] });
  mocks.createSuggest.mockResolvedValue({ ok: true, suggestions: [{ id: "SDG9", reason: "Develops digital infrastructure." }] });
  mocks.save.mockResolvedValue({ ok: true });
});

for (const role of ["admin", "dean-staff", "program-chair", "instructors"]) it(`${role}: imported review requires SDGs and saves edited evidence with accepted selections`, async () => {
  mocks.path = `/${role}/syllabi-list/create-syllabus`;
  render(<CreateSyllabusWizard courses={[]} templates={[]} programPlans={[]} importedDraft={draft} />);
  await screen.findByText("Develops digital infrastructure.");
  const button = screen.getByRole("button", { name: "Continue to Syllabus" }) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  expect(mocks.suggest).toHaveBeenCalledWith("draft", expect.objectContaining({ overview: "Imported web systems description" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Course description" }), { target: { value: "Updated description" } });
  fireEvent.mouseDown(screen.getByRole("tab", { name: "Select manually" }), { button: 0, ctrlKey: false });
  fireEvent.click(screen.getByRole("checkbox"));
  expect(button.disabled).toBe(false);
  fireEvent.click(button);
  await waitFor(() => expect(mocks.save).toHaveBeenCalledWith("draft", expect.objectContaining({ overview: "Updated description" }), ["po"], { _courseSdgs: ["SDG9"] }, "revision", draft.updatedAt, true));
});

it("switches between manual choices and suggestions without losing selections, description or results", async () => {
  render(<CreateSyllabusWizard courses={[]} templates={[]} programPlans={[]} importedDraft={draft} />);
  await screen.findByText("Develops digital infrastructure.");
  expect(screen.queryByRole("checkbox")).toBeNull();
  fireEvent.mouseDown(screen.getByRole("tab", { name: "Select manually" }), { button: 0, ctrlKey: false });
  expect(screen.queryByRole("textbox", { name: "Course description" })).toBeNull();
  expect(screen.queryByRole("region", { name: "Suggested course SDGs" })).toBeNull();
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.mouseDown(screen.getByRole("tab", { name: "Suggest SDGs" }), { button: 0, ctrlKey: false });
  expect(screen.getByRole("textbox", { name: "Course description" })).toBeTruthy();
  expect(screen.getByText("Develops digital infrastructure.")).toBeTruthy();
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(mocks.suggest).toHaveBeenCalledOnce();
  fireEvent.mouseDown(screen.getByRole("tab", { name: "Select manually" }), { button: 0, ctrlKey: false });
  expect(screen.getByRole("checkbox").getAttribute("aria-checked")).toBe("true");
  expect(document.querySelectorAll('[data-slot="scroll-area-viewport"]').length).toBeGreaterThanOrEqual(2);
});

it("opens existing selections in manual mode without automatically requesting recommendations", () => {
  render(<CreateSyllabusWizard courses={[]} templates={[]} programPlans={[]} importedDraft={{ ...draft, choiceSelections: { _courseSdgs: ["SDG9"] } }} />);
  expect(screen.getByRole("checkbox").getAttribute("aria-checked")).toBe("true");
  expect(screen.queryByRole("textbox", { name: "Course description" })).toBeNull();
  expect(mocks.suggest).not.toHaveBeenCalled();
});

it("manual creation recommends before creating a draft and keeps description edits in the submit form", async () => {
  render(<TooltipProvider><CreateSyllabusWizard courses={[{ id: "course", title: "Web", programId: "programPlan" } as never]} templates={[]} programPlans={[]} /></TooltipProvider>);
  await waitFor(() => expect((screen.getByRole("button", { name: "Next: Program Outcomes" }) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByRole("button", { name: "Next: Program Outcomes" }));
  await screen.findByText("Develops digital infrastructure.");
  expect(mocks.createSuggest).toHaveBeenCalledWith("course", "programPlan", "Database description");
  fireEvent.click(screen.getByRole("button", { name: "Choose outcome" }));
  expect((screen.getByRole("button", { name: "Create Draft" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Add this SDG" }));
  expect((screen.getByRole("button", { name: "Create Draft" }) as HTMLButtonElement).disabled).toBe(false);
  fireEvent.change(screen.getByRole("textbox", { name: "Course description" }), { target: { value: "Syllabus-only description" } });
  expect((document.querySelector('input[name="courseDescription"]') as HTMLInputElement).value).toBe("Syllabus-only description");
  expect((document.querySelector('input[name="choiceSelections"]') as HTMLInputElement).value).toBe('{"_courseSdgs":["SDG9"]}');
});
