import { beforeEach, expect, it, vi } from "vitest";

vi.mock("@/modules/syllabus/data/get-syllabus-list", () => ({ getSyllabusList: vi.fn() }));
vi.mock("@/modules/courses/data/get-curricula", () => ({ getCurricula: vi.fn().mockResolvedValue({ ok: true, data: [] }) }));
vi.mock("@/modules/templates/data/get-templates", () => ({ getTemplates: vi.fn().mockResolvedValue({ ok: true, data: { templates: [] } }) }));
vi.mock("@/shared/lib/auth/require-user", () => ({ requireUser: vi.fn().mockResolvedValue({ user: { id: "owner-1" } }) }));
vi.mock("@/modules/syllabus/components/instructor-syllabus-list/syllabi-data-table", () => ({ SyllabiDataTable: () => null }));
vi.mock("@/shared/components/layouts/app-page-shell", () => ({ AppPageShell: () => null }));

import { SyllabiListPage } from "@/app/_components/syllabi-list-page";
import { getSyllabusList } from "@/modules/syllabus/data/get-syllabus-list";

beforeEach(() => { vi.clearAllMocks(); });

it("My Syllabi uses the default non-archived listing", async () => {
  const syllabi = [{ id: "active-syllabus", archived: false }];
  vi.mocked(getSyllabusList).mockResolvedValue({ ok: true, data: syllabi as never });
  const page = await SyllabiListPage();
  expect(getSyllabusList).toHaveBeenCalledExactlyOnceWith();
  expect(page.props.children.props.data).toEqual(syllabi);
});
