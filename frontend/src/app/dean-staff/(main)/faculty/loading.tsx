import { FacultyLoading } from "@/modules/dashboard/components/faculty-loading";

export default function PageLoading() {
  return <FacultyLoading queuePath="/dean-staff/print-queue" canManage />;
}
