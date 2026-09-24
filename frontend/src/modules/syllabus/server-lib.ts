// Server-only helpers published by the syllabus module. Deliberately a
// separate entry from server-actions.ts: consumers that import this file are
// "use server" actions only — a plain re-export here would still join the
// client bundle graph if any client component ever imported this barrel,
// because these helpers transitively depend on next/cache and next/headers.

export { postSyllabusTransition } from "./lib/post-syllabus-transition";
