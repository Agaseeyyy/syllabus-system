export function isHtml(value: unknown) {
  return typeof value === "string" && /<[a-z][\s\S]*>/i.test(value);
}

export function plainTextToHtml(text: string): string {
  if (!text) return text;
  if (isHtml(text)) return text;
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .split(/\n/)
    .filter((line) => line.trim().length > 0)
    .map((line) => `<p>${line}</p>`)
    .join("");
}
