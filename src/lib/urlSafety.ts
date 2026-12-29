/**
 * Validates that an external reference URL uses only http: or https: schemes,
 * preventing unsafe schemes (e.g. javascript:, data:) from being rendered or saved.
 */
export function getSafeHttpUrl(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function isValidOptionalHttpUrl(raw?: string | null): boolean {
  if (!raw || !raw.trim()) return true;
  return getSafeHttpUrl(raw) !== undefined;
}
