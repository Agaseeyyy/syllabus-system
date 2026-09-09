"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import { CardTitle } from "@/shared/components/ui/card";
import { Input } from "@/shared/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { Copy, Mail, Shield } from "lucide-react";
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from "@/shared/components/ui/context-menu";
import { toast } from "sonner";
import { updateUserRole } from "@/modules/admin/actions/update-user-role.action";
import type { AdminUser } from "@/modules/admin/data/get-users";
import { ROLE_LABELS, ROLES, type Role } from "@/shared/constants/roles";
import { PersonAvatar } from "@/shared/components/branding/person-avatar";
import { getInitials } from "@/shared/utils/initials";
import type { ColumnDef } from "@tanstack/react-table";

function RoleSelect({ user }: { user: AdminUser }) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleRoleChange(role: string) {
    if (role === user.role) return;
    startTransition(async () => {
      const result = await updateUserRole(user.id, role);
      if (result.ok) {
        toast.success(`Updated role for ${user.name} to ${ROLE_LABELS[role as Role] ?? role}.`);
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
      <div className="flex items-center gap-2.5">
        <PersonAvatar
          initials={getInitials(row.original.name)}
          title={row.original.name}
          src={row.original.image}
          name={row.original.name}
          className="size-8 shrink-0"
          fallbackClassName="bg-muted text-xs font-semibold text-muted-foreground"
        />
        <span className="font-medium text-sm text-foreground">
          {row.getValue("name")}
        </span>
      </div>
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
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name or email…"
              className="max-w-xs"
            />
          }
          onRowClick={async (row) => {
            await navigator.clipboard.writeText(row.original.email);
            toast.success(`Copied email for ${row.original.name}.`);
          }}
          renderRowContextMenu={(row) => {
            const user = row.original;
            return (
              <ContextMenuContent className="w-48">
                <ContextMenuItem
                  onClick={async () => {
                    await navigator.clipboard.writeText(user.email);
                    toast.success("Copied email to clipboard.");
                  }}
                >
                  <Copy className="size-3.5" />
                  <span>Copy Email</span>
                </ContextMenuItem>
                <ContextMenuItem
                  onClick={async () => {
                    await navigator.clipboard.writeText(user.name);
                    toast.success("Copied name to clipboard.");
                  }}
                >
                  <Copy className="size-3.5" />
                  <span>Copy Name</span>
                </ContextMenuItem>
                <ContextMenuSeparator />
                <ContextMenuItem
                  onClick={() => {
                    window.location.href = `mailto:${user.email}`;
                  }}
                >
                  <Mail className="size-3.5" />
                  <span>Send Email</span>
                </ContextMenuItem>
              </ContextMenuContent>
            );
          }}
        />
      )}
    </DataTableCard>
  );
}
