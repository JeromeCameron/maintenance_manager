import type { Task } from "~/types"

/** Task words and timing shared by the tasks page and the task record. */

export const taskStatusLabel: Record<string, string> = {
  not_started: "Not started", in_progress: "In progress", on_hold: "On hold", completed: "Done", archived: "Archived",
}
export const taskPriorityLabel: Record<string, string> = { low: "Low", medium: "Medium", high: "High", urgent: "Urgent" }
export const TASK_DONE = ["completed", "archived"]
export const taskIsOpen = (t: Task) => !TASK_DONE.includes(t.status)

/** Whole days until it's due: negative when late, null without a date. */
export function taskDaysLeft(t: Task): number | null {
  const d = woParseDay(t.due_date)
  return d ? woDaysBetween(woToday(), d) : null
}

export type TaskWhen = "overdue" | "week" | "later" | "none"
export function taskWhen(t: Task): TaskWhen {
  const n = taskDaysLeft(t)
  if (n == null) return "none"
  if (n < 0) return "overdue"
  if (n <= 7) return "week"
  return "later"
}

/** "Due today", "Due tomorrow", "Due Fri", "Due Jan 14", "Due Aug 13, 4 months ago". */
export function taskDueText(t: Task): string {
  const n = taskDaysLeft(t)
  if (n == null) return ""
  const d = woParseDay(t.due_date)!
  const date = woShortDate(t.due_date, d.getFullYear() !== woToday().getFullYear())
  if (n === 0) return "Due today"
  if (n === 1) return "Due tomorrow"
  if (n === -1) return `Due yesterday`
  if (n < 0) return `Due ${date}, ${woSpan(-n)} ago`
  if (n < 7) return `Due ${d.toLocaleDateString("default", { weekday: "long" })}`
  return `Due ${date}`
}
