type ApiErrorBody = { errors?: unknown; message?: unknown };

/**
 * Shared error envelope for template server actions: reads a failed API
 * response body and falls back to the action's own message when the backend
 * returned no structured errors.
 */
export async function parseApiErrors(
  response: Response,
  fallbackMessage: string,
): Promise<Record<string, string[]>> {
  const errorData: ApiErrorBody = await response.json().catch(() => ({}));
  console.error("API error:", errorData);
  return (errorData.errors ||
    errorData.message || { api: [fallbackMessage] }) as Record<
    string,
    string[]
  >;
}
