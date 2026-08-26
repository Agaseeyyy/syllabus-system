import { ROLES, type Role } from "../constants/roles";

export function hasRole(userRole: string | null | undefined, ...allowed: Role[]): boolean {
  return !!userRole && allowed.includes(userRole as Role);
}

export function redirectByRole(role: string | null | undefined): string {
  switch (role) {
    case ROLES.ADMIN:
      return "/admin/dashboard";
    case ROLES.STAFF:
      return "/dean-staff/dashboard";
    case ROLES.PC:
      return "/program-chair/dashboard";
    case ROLES.INSTRUCTOR:
    default:
      return "/instructors/dashboard";
  }
}

/**
 * Development-only bypass for role-based redirects.
 * Set `ALLOW_CROSS_ROLE_TESTING=true` to let a single account access any role route.
 */
export function isRoleGuardDisabled(): boolean {
  return process.env.ALLOW_CROSS_ROLE_TESTING === "true";
}
