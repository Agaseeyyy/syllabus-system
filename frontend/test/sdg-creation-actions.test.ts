import { afterEach, expect, it, vi } from "vitest";
import { createSyllabus } from "@/modules/syllabus/actions/create-syllabus.action";
import { requestCreationSdgSuggestions } from "@/modules/syllabus/actions/sdg-suggestions.action";
import { updateSyllabusSelections } from "@/modules/syllabus/actions/update-syllabus.action";

vi.mock("@/shared/lib/auth/require-user", () => ({ requireUser: vi.fn().mockResolvedValue({ user: { id: "faculty" } }) }));
vi.mock("@/shared/lib/auth-headers", () => ({ authHeaders: vi.fn().mockResolvedValue({ "Content-Type": "application/json" }) }));
vi.mock("next/cache", () => ({ updateTag: vi.fn(), revalidatePath: vi.fn() }));
afterEach(() => vi.unstubAllGlobals());

it("sends legacy creation SDGs and a description override without requiring a managed PO catalog", async () => {
  const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ resources: { id: "draft" } }) });
  vi.stubGlobal("fetch", fetch);
  const form = new FormData();
  form.set("templateId", "template");
  form.set("courseId", "course");
  form.set("curriculumId", "curriculum");
  form.set("selectedProgramOutcomes", "[]");
  form.set("choiceSelections", '{"_courseSdgs":["SDG9"]}');
  form.set("courseDescription", "Edited syllabus description");
  await createSyllabus(undefined, form);
  const body = JSON.parse(fetch.mock.calls[0][1].body);
  expect(body.choiceSelections).toEqual({ _courseSdgs: ["SDG9"] });
  expect(body.courseDescription).toBe("Edited syllabus description");
  expect(body.selectedProgramOutcomeIds).toBeUndefined();
});

it("validates recommendation evidence size before calling the API", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  expect((await requestCreationSdgSuggestions("course", "curriculum", "x".repeat(20001))).ok).toBe(false);
  expect(fetch).not.toHaveBeenCalled();
});

it("requires SDGs when completing imported review but still allows incomplete draft saves", async () => {
  const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ resources: { contents: {} } }) });
  vi.stubGlobal("fetch", fetch);
  expect((await updateSyllabusSelections("draft", {}, [], {}, undefined, undefined, true)).ok).toBe(false);
  expect(fetch).not.toHaveBeenCalled();
  expect((await updateSyllabusSelections("draft", {}, [], {})).ok).toBe(true);
});
