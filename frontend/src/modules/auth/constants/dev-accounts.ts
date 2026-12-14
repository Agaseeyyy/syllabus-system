/**
 * Local-development quick-login accounts (seeded by backend/prisma/seed.js).
 * Labels/emails only — the shared password lives server-side in
 * DEV_LOGIN_PASSWORD and is never shipped to the browser.
 */
export const DEV_TEST_ACCOUNTS = [
  { role: "INSTRUCTOR", label: "Instructor", email: "qa-instructor@cspc.edu.ph" },
  { role: "PC", label: "Program Chair", email: "qa-pc@cspc.edu.ph" },
  { role: "STAFF", label: "Dean Staff", email: "qa-staff@cspc.edu.ph" },
  { role: "ADMIN", label: "Admin", email: "qa-admin@cspc.edu.ph" },
] as const;
