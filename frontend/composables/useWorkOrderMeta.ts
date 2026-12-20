import type { WorkOrder } from "~/types"

/** Words, groups and date helpers shared by the work orders page and the work order record. */

export const woStatusLabel: Record<string, string> = {
  requested: "Requested",
  scheduled: "Scheduled",
  in_progress: "In progress",
  awaiting_parts: "Waiting on parts",
  awaiting_po: "Waiting on PO",
  on_hold: "On hold",
  cancelled: "Cancelled",
  completed: "Completed",
  closed: "Closed",
}

export const WO_DONE = ["completed", "closed", "cancelled"]
export const WO_WAITING = ["awaiting_parts", "awaiting_po", "on_hold"]
export const WO_NOT_STARTED = ["requested", "scheduled"]

export const woTypeLabel: Record<string, string> = {
  corrective: "Corrective",
  preventative: "Preventative",
  predictive: "Predictive",
  inspection: "Inspection",
  project: "Project",
}

const DAY_MS = 86_400_000

export function woParseDay(v?: string | null): Date | null {
  if (!v) return null
  const [y, m, d] = v.slice(0, 10).split("-").map(Number)
  return y && m && d ? new Date(y, m - 1, d) : null
}

export function woToday(): Date {
  return new Date(new Date().setHours(0, 0, 0, 0))
}

export function woTodayIso(): string {
  const t = woToday()
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`
}

/** Whole days from a to b (positive when b is later). */
export function woDaysBetween(a: Date, b: Date): number {
  return Math.round((b.getTime() - a.getTime()) / DAY_MS)
}

export function woShortDate(v?: string | null, withYear = false): string {
  const d = woParseDay(v)
  if (!d) return ""
  const sameYear = d.getFullYear() === woToday().getFullYear()
  return d.toLocaleDateString("default", { day: "numeric", month: "short", ...(withYear || !sameYear ? { year: "numeric" } : {}) })
}

/** "3 days", "5 weeks", "7 months". */
export function woSpan(days: number): string {
  const n = Math.abs(days)
  if (n < 14) return `${n} ${n === 1 ? "day" : "days"}`
  if (n < 60) return `${Math.round(n / 7)} weeks`
  const months = Math.round(n / 30.4)
  if (months < 24) return `${months} months`
  return `${Math.round(n / 365)} years`
}

export function woIsLate(wo: WorkOrder): boolean {
  const due = woParseDay(wo.expected_date)
  return !!due && !WO_DONE.includes(wo.status) && due < woToday()
}

/** Corrective work is unplanned; scheduled kinds are planned. Projects are left to the user. */
export function woPlannedForType(typ: string): boolean | undefined {
  if (typ === "corrective") return false
  if (["preventative", "predictive", "inspection"].includes(typ)) return true
  return undefined
}
