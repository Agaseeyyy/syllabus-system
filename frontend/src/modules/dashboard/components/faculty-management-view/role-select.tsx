"use client";

import { useState, useTransition } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { ROLES, ROLE_LABELS, ROLE_RANK, type Role } from "@/shared/constants/roles";
import { updateUserRole } from "@/modules/dashboard/actions/update-user-role.action";

export function RoleSelect({
  userId,
  currentRole,
  viewerRole,
}: {
  userId: string;
  currentRole: string;
  viewerRole: string;
}) {
  const [role, setRole] = useState(currentRole);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const viewerRank = ROLE_RANK[viewerRole as Role];
  // Only offer roles strictly below the viewer's own level.
  const assignable = Object.values(ROLES).filter(
    (r) => ROLE_RANK[r] < viewerRank && r !== ROLES.ADMIN,
  );

  function handleChange(next: string) {
    setRole(next);
    setError(null);
    startTransition(async () => {
      const result = await updateUserRole(userId, next);
      if (!result.ok) {
        setRole(currentRole);
        setError(result.error);
      }
    });
  }

  return (
    <div className="flex flex-col gap-1">
      <Select value={role} onValueChange={handleChange} disabled={isPending}>
        <SelectTrigger className="h-8 w-36">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {assignable.map((option) => (
            <SelectItem key={option} value={option}>
              {ROLE_LABELS[option]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {error ? (
        <p className="text-xs text-destructive">{error}</p>
      ) : null}
    </div>
  );
}
