import type { AiUpdateProposal } from "../types/ai";

export function getScheduleReviewSections(proposal: AiUpdateProposal | null | undefined, sectionId: string, pendingKeys: readonly string[]) {
  const available = new Set(pendingKeys);
  const reject = new Set([sectionId]);
  const groups = proposal?.groups ?? [];
  let changed = true;
  while (changed) {
    changed = false;
    for (const group of groups) {
      const bundle = group.metadata?.scheduleBundle;
      if (!Array.isArray(bundle)) continue;
      const keys = bundle.flatMap(entry => entry && typeof entry === "object" && typeof entry.sectionKey === "string" && available.has(entry.sectionKey) ? [entry.sectionKey] : []);
      if (!keys.some(key => reject.has(key))) continue;
      for (const key of keys) if (!reject.has(key)) { reject.add(key); changed = true; }
    }
  }
  if (reject.size < 2) return undefined;
  const accept = new Set(reject);
  changed = true;
  while (changed) {
    changed = false;
    for (const group of groups) {
      if (!available.has(group.targetSection) || !group.metadata?.plannerVersion) continue;
      const reads = group.metadata.contextReadKeys;
      if (!Array.isArray(reads)) continue;
      // The server requires pending groups that read each other's target to
      // apply together. Rejected sections are absent from the pending keys.
      for (const key of reads) {
        if (typeof key !== "string" || !available.has(key)) continue;
        if (accept.has(group.targetSection) || accept.has(key)) {
          for (const related of [key, group.targetSection]) if (!accept.has(related)) { accept.add(related); changed = true; }
        }
      }
    }
  }
  return { accept: [...accept], reject: [...reject] };
}
