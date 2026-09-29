/**
 * Serializes non-empty filter values onto a base path. Shared by every table
 * that keeps its filters in the URL, so they all link with identical
 * query-string semantics.
 */
export function buildQueueHref(
  basePath: string,
  values: Record<string, string | undefined>,
): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value) params.set(key, value);
  }
  const qs = params.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}
