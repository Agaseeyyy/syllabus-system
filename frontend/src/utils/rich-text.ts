export function isHtml(value: unknown) {
  return typeof value === "string" && /<[a-z][\s\S]*>/i.test(value);
}
