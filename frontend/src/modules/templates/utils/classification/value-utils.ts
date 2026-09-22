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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}
