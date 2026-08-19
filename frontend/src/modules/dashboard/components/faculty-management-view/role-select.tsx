"use client";

import { useState, useTransition } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { ROLES, ROLE_LABELS } from "@/shared/constants/roles";
import { updateUserRole } from "@/modules/dashboard/actions/update-user-role.action";

const ROLE_OPTIONS = [ROLES.ADMIN, ROLES.PC, ROLES.STAFF, ROLES.INSTRUCTOR];

export function RoleSelect({
  userId,
  currentRole,
}: {
  userId: string;
  currentRole: string;
}) {
  const [role, setRole] = useState(currentRole);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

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
          {ROLE_OPTIONS.map((option) => (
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
