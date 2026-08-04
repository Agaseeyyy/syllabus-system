export function getInitials(name: string): string {
  const parts = name
    .replace(/\./g, "")
    .split(/\s+/)
    .filter((p) => p.length > 0);
  const titles = new Set(["dr", "prof", "mr", "ms", "mrs", "engr", "arch"]);
  const significant = parts.filter((p) => !titles.has(p.toLowerCase()));
  const pick = significant.length ? significant : parts;
  const first = pick[0]?.[0] ?? "";
  const last = pick.length > 1 ? (pick[pick.length - 1][0] ?? "") : "";
  return (first + last).toUpperCase();
}
