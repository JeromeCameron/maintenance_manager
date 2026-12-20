import type { Issue } from "~/types"

/** Words and marks shared by the issues page and the issue record. */

export const issueSeverityLabel: Record<string, string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
}

/** Severity marks use the status colours: red for high and up (ringed when critical), amber for medium, an outline for low. */
export const issueSeverityTile: Record<string, string> = {
  critical: "bg-down outline-2 outline-offset-2 outline-down",
  high: "bg-down",
  medium: "bg-attn",
  low: "bg-transparent ring-1 ring-inset ring-ink-2",
}

export const issueStatusLabel: Record<string, string> = {
  open: "Open",
  in_review: "In review",
  converted: "Work order made",
  dismissed: "Dismissed",
}

export const ISSUE_SEVERITY_RANK: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 }

/** Open and in-review issues are waiting on someone to decide what to do. */
export const issueNeedsDecision = (i: Issue) => i.status === "open" || i.status === "in_review"

/** Days since an issue was reported (0 when the date is missing). */
export function issueAgeDays(i: Issue): number {
  const d = woParseDay(i.reported_at)
  return d ? Math.max(0, woDaysBetween(d, woToday())) : 0
}

export function issueAgeText(i: Issue): string {
  const n = issueAgeDays(i)
  return n === 0 ? "today" : n === 1 ? "yesterday" : `${woSpan(n)} ago`
}

/** An issue counts as long-waiting once it has sat undecided for a month. */
export const ISSUE_STALE_DAYS = 30
