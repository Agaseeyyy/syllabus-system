import { FacultyLoading } from "@/modules/dashboard/components/faculty-loading";

export default function PageLoading() {
  return (
    <FacultyLoading queuePath="/program-chair/review-queue" canManage={false} />
  );
}
