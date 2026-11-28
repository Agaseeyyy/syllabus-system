import type { Metadata } from "next";

import CourseLoadHistoryPage, {
  type CourseLoadHistorySearchParams,
} from "@/modules/courses/components/course-load-history-page";

export const metadata: Metadata = {
  title: "Course Load History | Admin",
  description: "Review course loads captured for past school years and semesters",
};

export default function AdminCourseLoadHistoryRoute({
  searchParams,
}: {
  searchParams: Promise<CourseLoadHistorySearchParams>;
}) {
  return <CourseLoadHistoryPage searchParams={searchParams} />;
}
