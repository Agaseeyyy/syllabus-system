import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ROLES } from "@/shared/constants/roles";
import { requireUser } from "@/shared/lib/auth/require-user";
import { redirectByRole } from "@/shared/utils/role";
import { SiasSyncPanel } from "@/modules/courses/components/sias-sync-panel";

export const metadata: Metadata = {
  title: "SIAS Sync | Program Chair",
  description: "Import SIAS instructor loads and courses for your program",
};

export default async function ProgramChairSiasSyncPage() {
  const user = await requireUser([ROLES.PC]);
  // requireUser lets ADMIN through by design; this import is PC-owned.
  if (user.user.role !== ROLES.PC) {
    redirect(redirectByRole(user.user.role));
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="@container/main flex min-h-page flex-1 flex-col gap-4 p-4 lg:p-6 bg-muted/40">
        <SiasSyncPanel />
      </div>
    </div>
  );
}
