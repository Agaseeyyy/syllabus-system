// Server actions published by the syllabus module. Kept out of index.ts on
// purpose: that barrel is the client-safe surface, and forwarding a "use
// server" module through it drags the directive across the boundary for every
// consumer that only wants a component.

export { requestRevision } from "./actions/request-revision.action";
export { setSyllabusPublicShare } from "./actions/set-public-share.action";
export { applyAiUpdateProposal } from "./actions/apply-ai-update.action";
