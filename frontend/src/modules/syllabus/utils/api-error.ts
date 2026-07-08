export async function readApiError(res: Response) {
  try {
    const data = await res.json();
    return data.message ?? data.error ?? `API Error: ${res.statusText}`;
  } catch {
    return `API Error: ${res.statusText}`;
  }
}
