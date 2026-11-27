import { beforeEach, expect, it, vi } from "vitest";

vi.mock("@/modules/syllabus/data/get-syllabus-list-page", () => ({
  SYLLABI_LIST_PAGE_SIZE: 8,
  getSyllabusListPage: vi.fn(),
}));
vi.mock("@/modules/settings/data/get-settings", () => ({ getSettings: vi.fn() }));
vi.mock("@/modules/courses/data/get-program-plans", () => ({
  getProgramPlans: vi.fn().mockResolvedValue({ ok: true, data: [] }),
}));
vi.mock("@/modules/templates/data/get-templates", () => ({
  getTemplates: vi.fn().mockResolvedValue({ ok: true, data: { templates: [] } }),
}));
vi.mock("@/shared/lib/auth/require-user", () => ({
  requireUser: vi.fn().mockResolvedValue({ user: { id: "owner-1" } }),
}));
vi.mock(
  "@/modules/syllabus/components/instructor-syllabus-list/syllabi-data-table",
  () => ({ SyllabiDataTable: () => null }),
);

import { SyllabiListContent } from "@/app/_components/syllabi-list-page";
import { getSyllabusListPage } from "@/modules/syllabus/data/get-syllabus-list-page";
import { getSettings } from "@/modules/settings/data/get-settings";
import type { SyllabiListPageData } from "@/modules/syllabus/types/syllabi-list";

const emptyPage: SyllabiListPageData = {
  syllabi: [],
  total: 0,
  page: 1,
  pageSize: 8,
  counts: { mine: 0, all: 0 },
  academicYears: [],
  semesters: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getSettings).mockResolvedValue({
    ok: true,
    data: { academicYear: "2026-2027", semester: "1st Semester" } as never,
  });
  vi.mocked(getSyllabusListPage).mockResolvedValue({ ok: true, data: emptyPage });
});

it("defaults My Syllabi to the configured academic term", async () => {
  const element = await SyllabiListContent({ searchParams: Promise.resolve({}) });

  expect(getSyllabusListPage).toHaveBeenCalledExactlyOnceWith({
    scope: "mine",
    q: undefined,
    status: undefined,
    academicYear: "2026-2027",
    semester: "1st Semester",
    sort: "lastModified:desc",
    page: 1,
    pageSize: 8,
  });
  expect(element.props.query).toMatchObject({
    scope: "mine",
    academicYear: "2026-2027",
    semester: "1st Semester",
  });
});

it("keeps the explicit all-terms and all-scope choices", async () => {
  await SyllabiListContent({
    searchParams: Promise.resolve({
      scope: "all",
      ay: "all",
      semester: "all",
      status: "APPROVED",
      page: "3",
    }),
  });

  expect(getSyllabusListPage).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      scope: "all",
      status: "APPROVED",
      academicYear: undefined,
      semester: undefined,
      page: 3,
    }),
  );
});
