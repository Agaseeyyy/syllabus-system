import type { Metadata } from "next";

import AdminCurriculaPage, {
  type CurriculaSearchParams,
} from "@/modules/courses/components/admin-curricula-page";
import { requireUser } from "@/shared/lib/auth/require-user";
import { ROLES } from "@/shared/constants/roles";

export const metadata: Metadata = {
  title: "Curricula | Instructor",
  description: "Manage curricula and course placements",
};

export default async function InstructorCurriculaPage({
  searchParams,
}: {
  searchParams: Promise<CurriculaSearchParams>;
}) {
  // The shared page accepts any signed-in role and the proxy fails open on a
  // cold cookie cache, so this is the only gate that keeps dean staff out here.
  await requireUser([ROLES.INSTRUCTOR]);

  return (
    <AdminCurriculaPage
      searchParams={searchParams}
      basePath="/instructors/curricula"
    />
  );
}
