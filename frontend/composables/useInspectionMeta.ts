import type { Inspection, InspectionResult, InspectionTemplate, InspectionTemplateItem } from "~/types"

/** Words and rules shared by the inspections page and the inspection record. */

export const inspResultLabel: Record<string, string> = { pass: "Pass", fail: "Fail", na: "N/A" }

/** "Daily Baler Check" reads as "daily baler check" inside a sentence. */
export const inspTemplateName = (t?: InspectionTemplate) => (t?.name ?? "Inspection").replace(/\s+/g, " ").trim()
export const inspTemplateLower = (t?: InspectionTemplate) => {
  const n = inspTemplateName(t)
  return n.charAt(0).toLowerCase() + n.slice(1).toLowerCase()
}

/** Question text tidied for a sentence: no trailing "?" or spaces, first letter kept. */
export const inspQuestion = (q?: string) => (q ?? "").trim().replace(/[?.\s]+$/, "")
/** Short form for lists: "Are there any signs of oil leaks?" becomes "Signs of oil leaks". */
export function inspShortQuestion(q?: string): string {
  let s = inspQuestion(q)
  s = s.replace(/^(are there any|is there any|is there|are there|is the|are the|is|are|check for|check)\s+/i, "")
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** Days allowed between checks before a machine counts as overdue. */
export const INSP_GRACE_DAYS: Record<string, number> = { daily: 3, weekly: 8, monthly: 33 }
/** A failure is "again and again" when an item fails this often within the window. */
export const INSP_REPEAT_MIN = 3
export const INSP_REPEAT_WINDOW_DAYS = 30

export type InspOutcome = "fail" | "pass_with_fails" | "pass" | "na" | "empty"

/**
 * The overall result follows from the answers: any critical failure fails the inspection;
 * other failures pass it with items to fix.
 */
export function inspOutcome(results: { result?: string | null; critical: boolean }[]): InspOutcome {
  const answered = results.filter((r) => r.result)
  if (!answered.length) return "empty"
  if (answered.some((r) => r.result === "fail" && r.critical)) return "fail"
  if (answered.some((r) => r.result === "fail")) return "pass_with_fails"
  if (answered.every((r) => r.result === "na")) return "na"
  return "pass"
}
export const inspOutcomeToOverall = (o: InspOutcome): Inspection["overall_result"] =>
  o === "fail" ? "fail" : o === "na" || o === "empty" ? "na" : "pass"

/** Status tile for an inspection: red failed, green passed, outline for N/A or draft. */
export function inspTile(i: Inspection, failCount = 0): string {
  if (!i.submitted) return "ring-1 ring-inset ring-ink-2 border-dashed"
  if (i.overall_result === "fail") return "bg-down"
  if (failCount) return "bg-attn"
  if (i.overall_result === "pass") return "bg-run"
  return "ring-1 ring-inset ring-ink-2"
}

/** "11:00" from "11:00:00". */
export const inspTime = (t?: string | null) => (t ? t.slice(0, 5) : "")

export interface InspIndex {
  itemById: Map<number, InspectionTemplateItem>
  resultsByInspection: Map<number, InspectionResult[]>
}
export function inspBuildIndex(items: InspectionTemplateItem[], results: InspectionResult[]): InspIndex {
  const itemById = new Map(items.filter((i) => i.id != null).map((i) => [i.id!, i]))
  const resultsByInspection = new Map<number, InspectionResult[]>()
  for (const r of results) {
    if (r.inspection_id == null) continue
    if (!resultsByInspection.has(r.inspection_id)) resultsByInspection.set(r.inspection_id, [])
    resultsByInspection.get(r.inspection_id)!.push(r)
  }
  return { itemById, resultsByInspection }
}

/** The items an inspection failed, critical first. */
export function inspFailedItems(inspectionId: number | undefined, idx: InspIndex): InspectionTemplateItem[] {
  if (inspectionId == null) return []
  return (idx.resultsByInspection.get(inspectionId) ?? [])
    .filter((r) => r.result === "fail" && r.template_item_id != null && idx.itemById.has(r.template_item_id))
    .map((r) => idx.itemById.get(r.template_item_id!)!)
    .sort((a, b) => Number(b.is_critical) - Number(a.is_critical) || (a.order ?? 0) - (b.order ?? 0))
}
