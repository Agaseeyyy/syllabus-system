type QueryValue = string | number | boolean | undefined | null;

/**
 * Serialise an optional-filter object into a URL query string, dropping empty
 * values (`undefined`, `null`, empty string, `0`, `NaN`) — the same contract the
 * per-page `if (value) params.set(key, String(value))` guards enforced. Returns
 * an empty string when nothing is set.
 */
export function buildQuery(fields: Record<string, QueryValue>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(fields)) {
    if (value) params.set(key, String(value));
  }
  return params.toString();
}
