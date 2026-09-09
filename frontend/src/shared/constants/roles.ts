export const ROLES = {
  ADMIN: "ADMIN",
  INSTRUCTOR: "INSTRUCTOR",
  PC: "PC",
  STAFF: "STAFF",
} as const;

export type Role = (typeof ROLES)[keyof typeof ROLES];

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "Admin",
  INSTRUCTOR: "Instructor",
  PC: "Program Chair",
  STAFF: "Dean Staff",
};

// Higher number = more authority. Mirrors backend ROLE_RANK.
export const ROLE_RANK: Record<Role, number> = {
  INSTRUCTOR: 1,
  STAFF: 2,
  PC: 3,
  ADMIN: 4,
};
