import type { Metadata } from "next";

import { getPrograms } from "@/modules/admin/data/get-programs";
import { getUsers } from "@/modules/admin/data/get-users";
import { UsersTable } from "@/modules/admin/components/users-table";

export const metadata: Metadata = {
  title: "Users | Admin",
  description: "Manage user accounts and role assignments",
};

export default async function AdminUsersPage() {
  const [usersResult, programsResult] = await Promise.all([
    getUsers(),
    getPrograms(),
  ]);

  return (
    <div className="flex flex-1 flex-col">
      <div className="@container/main flex min-h-[calc(100vh-var(--header-height))] flex-1 flex-col gap-4 p-4 lg:p-6 bg-muted/40">
        <UsersTable
          users={usersResult.ok ? usersResult.users : []}
          error={usersResult.ok ? undefined : usersResult.error}
          programs={programsResult.ok ? programsResult.programs : []}
        />
      </div>
    </div>
  );
}
