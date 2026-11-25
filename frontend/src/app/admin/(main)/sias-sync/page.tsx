import type { Metadata } from "next";

import { ROLES } from "@/shared/constants/roles";
import { requireUser } from "@/shared/lib/auth/require-user";
import { SiasSyncPanel } from "@/modules/admin/components/sias-sync-panel";

export const metadata: Metadata = {
  title: "SIAS Sync | Admin",
  description: "Import SIAS instructor loads and courses",
};

export default async function AdminSiasSyncPage() {
  await requireUser([ROLES.ADMIN]);

  return (
    <div className="flex flex-1 flex-col">
      <div className="@container/main flex min-h-page flex-1 flex-col gap-4 p-4 lg:p-6 bg-muted/40">
        <SiasSyncPanel />
      </div>
    </div>
  );
}
