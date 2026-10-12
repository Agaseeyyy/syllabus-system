import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@/shared/components/ui/tooltip";

const { fetchRepositoryItems, routerPush } = vi.hoisted(() => ({
  fetchRepositoryItems: vi.fn(),
  routerPush: vi.fn(),
}));

vi.mock("@/modules/repository/actions/fetch-repository-items.action", () => ({
  fetchRepositoryItemsAction: (...args: unknown[]) => fetchRepositoryItems(...args),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerPush }),
}));

vi.mock("nextjs-toploader", () => ({
  useTopLoader: () => ({ start: vi.fn() }),
}));

import { RepositoryCompareDialog } from "@/modules/repository/components/repository-compare-dialog";

afterEach(() => {
  cleanup();
  fetchRepositoryItems.mockReset();
  routerPush.mockReset();
});

describe("RepositoryCompareDialog", () => {
  it("routes a current syllabus selection with its source", async () => {
    fetchRepositoryItems.mockResolvedValue({
      ok: true,
      data: { items: [], page: 1, total: 0, hasMore: false },
    });

    render(
      <TooltipProvider>
        <RepositoryCompareDialog
          basePrefix=""
          currentId="source-id"
          currentCourseCode="CS 101"
          currentCandidates={[
            {
              id: "source-id",
              courseCode: "CS 101",
              title: "Current syllabus",
              academicYear: "2026-2027",
              semester: "1st Semester",
            },
            {
              id: "target-id",
              courseCode: "CS 101",
              title: "Other current syllabus",
              academicYear: "2025-2026",
              semester: "2nd Semester",
            },
          ]}
          open
          onOpenChange={() => {}}
        />
      </TooltipProvider>,
    );

    await screen.findByText("No comparable records found");
    fireEvent.click(screen.getByText("Current syllabi"));
    fireEvent.click(screen.getByText("Other current syllabus"));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(routerPush).toHaveBeenCalledWith(
      "/source-id/?compare=target-id&compareSource=current",
    );
  });
});
