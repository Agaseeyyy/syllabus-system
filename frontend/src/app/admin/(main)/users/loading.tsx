import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";
import { UsersTable } from "@/modules/admin/components/users-table";
import type { AdminUser } from "@/modules/admin/data/get-users";
import type { AdminProgram } from "@/modules/admin/components/users-table";

// Mirrors the page's PAGE_SIZE so the skeleton table has the same row count.
const PAGE_SIZE = 10;

const placeholderUsers: AdminUser[] = Array.from({ length: PAGE_SIZE }, (_, i) => ({
  id: `loading-${i}`,
  name: "Jane Doe",
  email: "jane@cspc.edu.ph",
  role: "INSTRUCTOR",
  chairProgram: null,
}));

const placeholderPrograms: AdminProgram[] = [
  { id: "BSIT", name: "BSIT" },
  { id: "BSCS", name: "BSCS" },
];

export default function AdminUsersLoading() {
  return (
    <div className="flex flex-1 flex-col">
      <div className="@container/main flex min-h-page flex-1 flex-col gap-4 p-4 lg:p-6 bg-muted/40">
        <PhantomSkeleton>
          <UsersTable
            users={placeholderUsers}
            total={placeholderUsers.length}
            page={1}
            pageSize={PAGE_SIZE}
            programs={placeholderPrograms}
            query=""
            programFilter={null}
            needsAssignment={false}
          />
        </PhantomSkeleton>
      </div>
    </div>
  );
}
