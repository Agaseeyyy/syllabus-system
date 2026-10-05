import { Suspense } from "react";
import { AlertCircleIcon } from "lucide-react";

import { AdminCoursesView } from "@/modules/courses/components/admin-courses-view";
import { CoursesLoading } from "@/modules/courses/components/courses-loading";
import { COURSES_PAGE_SIZE, getCourses } from "@/modules/courses/data/get-courses";
import { getAssignmentRequests } from "@/modules/courses/data/get-assignment-requests";
import { getCourseOptions } from "@/modules/courses/data/get-course-options";
import { getCurricula } from "@/modules/courses/data/get-curricula";
import { getInstructors } from "@/modules/courses/data/get-instructors";
import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";

export type CoursesSearchParams = {
  q?: string;
  curriculumId?: string;
  mine?: string;
  status?: string;
  sort?: string;
  page?: string;
};

type Props = {
  searchParams: Promise<CoursesSearchParams>;
  /** Where the toolbar writes its filters, e.g. "/admin/courses". */
  basePath: string;
  /** True for roles that hold placements, so the My courses filter is useful. */
  showMineFilter?: boolean;
};

export default function AdminCoursesPage({
  searchParams,
  basePath,
  showMineFilter = false,
}: Props) {
  return (
    <AppPageShell>
      <Suspense fallback={<CoursesLoading />}>
        <CoursesCatalog
          searchParams={searchParams}
          basePath={basePath}
          showMineFilter={showMineFilter}
        />
      </Suspense>
    </AppPageShell>
  );
}

async function CoursesCatalog({
  searchParams,
  basePath,
  showMineFilter,
}: {
  searchParams: Promise<CoursesSearchParams>;
  basePath: string;
  showMineFilter: boolean;
}) {
  const { q, curriculumId, mine, status, sort, page } = await searchParams;
  const query = q?.trim() ?? "";
  const curriculumFilter = curriculumId?.trim() ?? "";
  const statusFilter = status?.trim() ?? "";
  const sortValue = sort?.trim() ?? "";
  const pageIndex = Math.max(1, Number.parseInt(page ?? "1", 10) || 1);
  const mineOn = mine === "1";

  const [
    result,
    curriculaResult,
    optionsResult,
    instructorsResult,
    pendingRequestsResult,
    myRequestsResult,
  ] = await Promise.all([
    getCourses({
      q: query || undefined,
      curriculumId: curriculumFilter || undefined,
      sort: sortValue || undefined,
      page: pageIndex,
      pageSize: COURSES_PAGE_SIZE,
      mine: mineOn ? "1" : "0",
      status: statusFilter || undefined,
    }),
    getCurricula(),
    getCourseOptions(),
    getInstructors(),
    // Both scopes fail open for a role the request endpoint does not serve
    // (e.g. dean staff on /admin/courses), so an error degrades to an empty queue.
    getAssignmentRequests("pending"),
    getAssignmentRequests("mine"),
  ]);

  const loadError = result.ok ? null : result.error;
  const instructorsLoadError = instructorsResult.ok
    ? null
    : instructorsResult.error;

  const curricula = curriculaResult.ok ? curriculaResult.data : [];
  const courseOptions = optionsResult.ok ? optionsResult.data : [];
  const instructors = instructorsResult.ok ? instructorsResult.users : [];
  const pageData = result.ok ? result.data : null;
  const pendingRequests = pendingRequestsResult.ok
    ? pendingRequestsResult.data.requests
    : [];
  const myRequests = myRequestsResult.ok ? myRequestsResult.data.requests : [];

  return (
    <div className="flex flex-col gap-4">
      {loadError ? (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>Unable to load courses</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      ) : null}

      {instructorsLoadError ? (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>Unable to load instructors</AlertTitle>
          <AlertDescription>{instructorsLoadError}</AlertDescription>
        </Alert>
      ) : null}

      <AdminCoursesView
        courses={pageData?.courses ?? []}
        total={pageData?.total ?? 0}
        page={pageIndex}
        pageSize={pageData?.pageSize ?? COURSES_PAGE_SIZE}
        unassignedCount={pageData?.stats.unassigned ?? 0}
        curricula={curricula}
        courseOptions={courseOptions}
        instructors={instructors}
        query={query}
        curriculumFilter={curriculumFilter}
        statusFilter={statusFilter}
        sort={sortValue}
        mine={mineOn}
        showMineFilter={showMineFilter}
        basePath={basePath}
        pendingRequests={pendingRequests}
        myRequests={myRequests}
      />
    </div>
  );
}
