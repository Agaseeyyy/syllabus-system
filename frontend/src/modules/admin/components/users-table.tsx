"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import { CardTitle } from "@/shared/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { toast } from "sonner";
import { updateUserRole } from "@/modules/admin/actions/update-user-role.action";
import type { AdminUser } from "@/modules/admin/data/get-users";
import { ROLE_LABELS, ROLES, type Role } from "@/shared/constants/roles";
import type { ColumnDef } from "@tanstack/react-table";

function RoleSelect({ user }: { user: AdminUser }) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleRoleChange(role: string) {
    if (role === user.role) return;
    startTransition(async () => {
      const result = await updateUserRole(user.id, role);
      if (result.ok) {
        toast.success(`${user.name} is now ${ROLE_LABELS[role as Role] ?? role}`);
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  }

  return (
    <Select
      value={user.role}
      onValueChange={handleRoleChange}
      disabled={isPending}
    >
      <SelectTrigger size="sm" className="w-36">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {Object.values(ROLES).map((role) => (
          <SelectItem key={role} value={role}>
            {ROLE_LABELS[role]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const columns: ColumnDef<AdminUser>[] = [
  {
    accessorKey: "name",
    header: "Name",
    cell: ({ row }) => (
      <span className="font-medium text-sm text-foreground">
        {row.getValue("name")}
      </span>
    ),
  },
  {
    accessorKey: "email",
    header: "Email",
    cell: ({ row }) => (
      <span className="text-sm text-muted-foreground">
        {row.getValue("email")}
      </span>
    ),
  },
  {
    id: "role",
    header: () => <span>Role</span>,
    cell: ({ row }) => <RoleSelect user={row.original} />,
  },
];

export function UsersTable({
  users,
  error,
}: {
  users: AdminUser[];
  error?: string;
}) {
  const [query, setQuery] = useState("");

  const filtered = users.filter(
    (u) =>
      u.name.toLowerCase().includes(query.toLowerCase()) ||
      u.email.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <DataTableCard
      headerContent={
        <CardTitle className="text-base font-semibold text-foreground">
          User Management
        </CardTitle>
      }
    >
      {error ? (
        <p className="p-4 text-sm text-muted-foreground">{error}</p>
      ) : (
        <DataTable
          columns={columns}
          data={filtered}
          emptyLabel="No users found."
          pageSize={10}
          paginationLabel={(s, e, t) => `Showing ${s}–${e} of ${t} users`}
          toolbar={
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name or email..."
              className="h-9 w-full max-w-xs rounded-md border border-input bg-transparent px-3 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            />
          }
        />
      )}
    </DataTableCard>
  );
}
