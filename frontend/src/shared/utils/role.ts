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

/** The role tree a URL belongs to — its first path segment. */
export function routeTree(pathname: string | null): string {
  return pathname?.split("/")[1] ?? "";
}

/**
 * Which route opens a syllabus in full inside each role tree. Detail pages live
 * outside the `(main)` group, so the base cannot be derived from the page's own
 * path — the first URL segment selects the tree.
 */
const SYLLABUS_DETAIL_BASE: Record<string, string> = {
  instructors: "/instructors/syllabi-list",
  "program-chair": "/program-chair/syllabi-list",
  "dean-staff": "/dean-staff/syllabus-view",
  admin: "/admin/syllabus-view",
};

export function syllabusDetailBase(pathname: string | null): string {
  const tree = routeTree(pathname);
  return SYLLABUS_DETAIL_BASE[tree] ?? SYLLABUS_DETAIL_BASE.instructors;
}

/** The repository list of the role tree a URL belongs to. */
export function repositoryListBase(pathname: string | null): string {
  return `/${routeTree(pathname) || "instructors"}/repository`;
}

/**
 * Development-only bypass for role-based redirects.
 * Set `ALLOW_CROSS_ROLE_TESTING=true` to let a single account access any role route.
 */
export function isRoleGuardDisabled(): boolean {
  return process.env.ALLOW_CROSS_ROLE_TESTING === "true";
}
