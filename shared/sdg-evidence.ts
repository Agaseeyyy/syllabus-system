import { getTopicContentField } from "./template-semantics.js";

export const COURSE_DESCRIPTION_EVIDENCE = "_courseDescription";

export function hasSdgEvidenceText(value: unknown) {
  return typeof value === "string" && value.replace(/<[^>]*>/g, " ").replace(/&nbsp;|&#160;|&#xA0;/gi, " ").trim().length > 0;
}

export function getSdgRecommendationEvidence(
  structure: { variables?: { name: string; binding?: string }[]; loops?: (Parameters<typeof getTopicContentField>[0] & { name: string; fields?: { name: string; semantic?: { role?: string; id?: string; confirmed?: boolean } }[] })[] },
  contents: Record<string, unknown> = {},
  fallbackDescription = "",
) {
  const field = structure.variables?.find(field => field.binding === "course_description");
  const value = field ? contents[field.name] : contents[COURSE_DESCRIPTION_EVIDENCE];
  const description = typeof value === "string" ? value : fallbackDescription;
  const topics = (structure.loops ?? []).flatMap(loop => {
    const topic = getTopicContentField(loop);
    const rows = contents[loop.name];
    return topic && Array.isArray(rows) ? rows.flatMap(row => {
      const text = row && typeof row === "object" ? row[topic.name] : undefined;
      return hasSdgEvidenceText(text) ? [String(text).slice(0, 3000)] : [];
    }) : [];
  });
  return { description, topics, hasEvidence: hasSdgEvidenceText(description) || topics.length > 0 };
}
