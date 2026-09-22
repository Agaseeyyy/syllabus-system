import type { Metadata } from "next";

import { getPrograms } from "@/modules/admin/data/get-programs";
import { getUsers } from "@/modules/admin/data/get-users";
import { UsersTable } from "@/modules/admin/components/users-table";

// @next-codemod-ignore Cache Components adoption: this segment temporarily allows blocking.
// Remove this opt-out after verifying the segment passes validation without it.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export const metadata: Metadata = {
  title: "Users | Admin",
  description: "Manage user accounts and role assignments",
};

const PAGE_SIZE = 10;

// Sort fields the admin table supports. The default (no sort param) is the
// server's: users with no program first, then name.
const SORT_FIELDS = ["name", "email", "role", "program"] as const;
const SORT_DIRECTIONS = ["asc", "desc"] as const;

type AdminUsersSearchParams = {
  q?: string;
  program?: string;
  needs?: string;
  sort?: string;
  page?: string;
};

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<AdminUsersSearchParams>;
}) {
  const sp = await searchParams;

  const [field, direction] = String(sp.sort ?? "").split(":");
  const sort =
    (SORT_FIELDS as readonly string[]).includes(field) &&
    (SORT_DIRECTIONS as readonly string[]).includes(direction)
      ? `${field}:${direction}`
      : undefined;
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);

  const [usersResult, programsResult] = await Promise.all([
    getUsers({
      page,
      pageSize: PAGE_SIZE,
      query: sp.q ?? "",
      programId: sp.program || null,
      needsAssignment: sp.needs === "true",
      sort,
    }),
    getPrograms(),
  ]);

  return (
    <div className="flex flex-1 flex-col">
      <div className="@container/main flex min-h-[calc(100vh-var(--header-height))] flex-1 flex-col gap-4 p-4 lg:p-6 bg-muted/40">
        <UsersTable
          users={usersResult.ok ? usersResult.users : []}
          total={usersResult.ok ? usersResult.total : 0}
          page={usersResult.ok ? usersResult.page : 1}
          pageSize={usersResult.ok ? usersResult.pageSize : PAGE_SIZE}
          error={usersResult.ok ? undefined : usersResult.error}
          programs={programsResult.ok ? programsResult.programs : []}
          query={sp.q ?? ""}
          programFilter={sp.program ?? null}
          needsAssignment={sp.needs === "true"}
          sort={sort}
        />
      </div>
    </div>
  );
}
