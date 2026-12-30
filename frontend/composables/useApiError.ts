/** The reason the server gave for refusing a change, or `fallback` when it gave none. */
export function apiErrorText(e: unknown, fallback: string): string {
  const detail = (e as { data?: { detail?: unknown } }).data?.detail
  return typeof detail === "string" ? detail : fallback
}
