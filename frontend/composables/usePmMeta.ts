import type { Asset, AssetPM, PmPlans, WorkOrder } from "~/types"

/** Words, due states and date rules shared by the PM schedule page and the PM record. */

export const pmFrequencyLabel: Record<string, string> = {
  daily: "every day",
  weekly: "every week",
  fortnightly: "every 2 weeks",
  monthly: "every month",
  every_other_month: "every 2 months",
  quarterly: "every 3 months",
  every_four_month: "every 4 months",
  biannually: "every 6 months",
  annually: "every year",
}

export const pmOwnerLabel: Record<string, string> = {
  operator: "operators",
  maintenance_team: "your team",
  contractor: "a contractor",
}

export const pmTriggerLabel: Record<string, string> = {
  calendar_based: "by the calendar",
  operating_hours: "by operating hours",
}

/**
 * A plan's name. Most descriptions open with a name; some are only a numbered task
 * list, so those are named from their type and frequency instead ("Baler service, every week").
 */
export function pmPlanTitle(p?: PmPlans | null): string {
  if (!p) return "Unknown plan"
  const first = (p.description ?? "").split("\n")[0].trim()
  if (first && !/^\d+\s*[.)]/.test(first)) {
    // "Quarterly Preventative Maintenance - Large Balers (Every 3 Months)" reads as "Large Balers PM"
    let t = first.replace(/\s*\((every|each)[^)]*\)\s*$/i, "")
    const pm = t.match(/^(?:\w+\s+)?preventa?tive maintenance\s*[-–:]\s*(.+)$/i)
    if (pm) t = `${pm[1]} PM`
    return t.length > 48 ? `${t.slice(0, 48).replace(/\s+\S*$/, "")}…` : t
  }
  const often: Record<string, string> = {
    daily: "Daily", weekly: "Weekly", fortnightly: "Fortnightly", monthly: "Monthly", every_other_month: "Two-monthly",
    quarterly: "Quarterly", every_four_month: "Four-monthly", biannually: "Six-monthly", annually: "Annual",
  }
  const type = (p.asset_type ?? "").toString()
  return `${often[p.frequency] ?? ""} ${type} service`.trim().replace(/^./, (c) => c.toUpperCase())
}

/** "Every 4 months, done by a contractor" */
export function pmPlanCadence(p?: PmPlans | null): string {
  if (!p) return ""
  const f = pmFrequencyLabel[p.frequency] ?? p.frequency
  const who = pmOwnerLabel[p.owner] ?? p.owner
  return `${f.charAt(0).toUpperCase()}${f.slice(1)}${who ? `, done by ${who}` : ""}`
}

/** The server's rule (utils/pm_schedule.py): next service is the last one plus the plan's frequency. */
export function pmNextFrom(last: string, frequency?: string): string | null {
  const d = woParseDay(last)
  if (!d || !frequency) return null
  const addMonths = (n: number) => {
    const day = d.getDate()
    const t = new Date(d.getFullYear(), d.getMonth() + n, 1)
    const lastDay = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate()
    return new Date(t.getFullYear(), t.getMonth(), Math.min(day, lastDay))
  }
  const addDays = (n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
  const next = ({
    daily: () => addDays(1), weekly: () => addDays(7), fortnightly: () => addDays(14),
    monthly: () => addMonths(1), every_other_month: () => addMonths(2), quarterly: () => addMonths(3),
    every_four_month: () => addMonths(4), biannually: () => addMonths(6), annually: () => addMonths(12),
  } as Record<string, () => Date>)[frequency]?.()
  if (!next) return null
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-${String(next.getDate()).padStart(2, "0")}`
}

export type PmDue = "overdue" | "soon" | "later" | "undated" | "paused"

export const PM_SOON_DAYS = 14

/** A schedule is paused when it's switched off or its machine is retired or disposed. */
export function pmDueState(pm: AssetPM, asset?: Asset): PmDue {
  if (!pm.active || (asset && ["retired", "disposed"].includes(asset.status as string))) return "paused"
  const due = woParseDay(pm.next_service)
  if (!due) return "undated"
  const days = woDaysBetween(woToday(), due)
  if (days < 0) return "overdue"
  if (days <= PM_SOON_DAYS) return "soon"
  return "later"
}

/** "17 days late", "due today", "Sat, Dec 26", "in 5 weeks" */
export function pmDueText(pm: AssetPM): string {
  const due = woParseDay(pm.next_service)
  if (!due) return "No date set"
  const days = woDaysBetween(woToday(), due)
  if (days < 0) return -days < 60 ? `${-days} ${days === -1 ? "day" : "days"} late` : `${woSpan(days)} late`
  if (days === 0) return "Due today"
  if (days === 1) return "Due tomorrow"
  if (days <= PM_SOON_DAYS) return due.toLocaleDateString("default", { weekday: "short", month: "short", day: "numeric" })
  return `${woShortDate(pm.next_service)}, in ${woSpan(days)}`
}

export const pmTile: Record<PmDue, string> = {
  overdue: "bg-down outline-2 outline-offset-2 outline-down",
  soon: "bg-attn",
  later: "bg-transparent ring-1 ring-inset ring-ink-2",
  undated: "bg-transparent border border-dashed border-ink-2",
  paused: "bg-transparent ring-1 ring-inset ring-rule",
}

/** The open (not done) work order raised for a schedule, newest first. */
export function pmOpenWorkOrder(pmId: number | undefined, wos: WorkOrder[]): WorkOrder | undefined {
  if (pmId == null) return undefined
  return wos.filter((w) => w.asset_pm_id === pmId && !WO_DONE.includes(w.status))
    .sort((a, b) => (b.work_order_id ?? 0) - (a.work_order_id ?? 0))[0]
}
