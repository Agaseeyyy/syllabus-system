export function isTemplatePlaceholder(value: string) {
  const trimmed = value.trim();
  return /^\{[#/]?[\w]+\}$/.test(trimmed);
}

export function cloneLockedValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => cloneLockedValue(item));
  }

  if (isPlainObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, cloneLockedValue(item)]),
    );
  }

  return value;
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

export function extractReadableValue(
  value: unknown,
  labels: Array<string | undefined> = [],
) {
  const text = String(value ?? "").replace(/\r\n/g, "\n").trim();
  if (!text) return "";

  const colonIndex = text.indexOf(":");
  if (colonIndex === -1) return text;

  const left = text.slice(0, colonIndex).trim();
  const right = text.slice(colonIndex + 1).trim();

  if (left && right) {
    const normalizedLeft = normalizeTextKey(left);
    const normalizedCandidates = labels
      .filter(Boolean)
      .map((label) => normalizeTextKey(label as string));

    if (
      normalizedCandidates.some(
        (candidate) =>
          normalizedLeft === candidate ||
          normalizedLeft.endsWith(candidate) ||
          normalizedLeft.includes(candidate),
      )
    ) {
      return right;
    }
  }

  return text;
}

export function normalizeTextKey(value: string) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}
