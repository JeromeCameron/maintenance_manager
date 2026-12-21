import type { Part, StockLevel, StockTransaction } from "~/types"

/** Stock rules and words shared by the parts page and the part record. */

export type StockState = "out" | "low" | "ok"

/** Out at nothing or less; time to reorder at or under the reorder level. */
export function stockState(p: Part, qty: number): StockState {
  if (qty <= 0) return "out"
  if (qty <= (p.reorder_level ?? 0)) return "low"
  return "ok"
}
export const stockTile: Record<StockState, string> = {
  out: "bg-down",
  low: "bg-attn",
  ok: "ring-1 ring-inset ring-ink-2",
}

/** How many to order to get back up to the most it should hold, never less than its reorder quantity. */
export function stockOrderQty(p: Part, qty: number): number {
  const toMax = Math.max(0, (p.max_level ?? 0) - Math.max(qty, 0))
  return Math.max(toMax, p.reorder_qty ?? 0, 1)
}

/** Usage is counted over this many months. */
export const STOCK_USAGE_MONTHS = 6
export function stockUsageSince(): string {
  const d = woToday()
  d.setMonth(d.getMonth() - STOCK_USAGE_MONTHS)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}
/** "June" — the month usage is counted from, for sentences like "used 4 since June". */
export function stockUsageFromMonth(): string {
  const d = woParseDay(stockUsageSince())!
  return d.toLocaleDateString("default", { month: "long" })
}

export interface StockIndex {
  qty: Map<string, number>
  bySite: Map<string, StockLevel[]>
  used: Map<string, number>
  lastUse: Map<string, StockTransaction>
  movements: Map<string, StockTransaction[]>
}
export function stockBuildIndex(levels: StockLevel[], txs: StockTransaction[]): StockIndex {
  const qty = new Map<string, number>()
  const bySite = new Map<string, StockLevel[]>()
  for (const l of levels) {
    if (!l.part_no) continue
    qty.set(l.part_no, (qty.get(l.part_no) ?? 0) + l.quantity)
    if (!bySite.has(l.part_no)) bySite.set(l.part_no, [])
    bySite.get(l.part_no)!.push(l)
  }
  const since = stockUsageSince()
  const used = new Map<string, number>()
  const lastUse = new Map<string, StockTransaction>()
  const movements = new Map<string, StockTransaction[]>()
  const sorted = [...txs].sort((a, b) => (b.transaction_date ?? "").localeCompare(a.transaction_date ?? ""))
  for (const t of sorted) {
    if (!t.part_no) continue
    if (!movements.has(t.part_no)) movements.set(t.part_no, [])
    movements.get(t.part_no)!.push(t)
    if (t.transaction_type !== "issue") continue
    if (!lastUse.has(t.part_no)) lastUse.set(t.part_no, t)
    if ((t.transaction_date ?? "").slice(0, 10) >= since) used.set(t.part_no, (used.get(t.part_no) ?? 0) + t.quantity)
  }
  return { qty, bySite, used, lastUse, movements }
}

/**
 * Levels worked out from usage: reorder when a month's use is left (at least one for a critical part),
 * order enough for about three months, and hold no more than that plus the reorder point.
 */
export function stockSuggestLevels(p: Part, usedInWindow: number) {
  const perMonth = usedInWindow / STOCK_USAGE_MONTHS
  const reorder = Math.max(p.is_critical ? 1 : 0, Math.ceil(perMonth))
  const orderQty = Math.max(1, Math.ceil(perMonth * 3))
  return { min_level: reorder, reorder_level: reorder, reorder_qty: orderQty, max_level: reorder + orderQty }
}

/** A movement in words, from the shelf's point of view. */
export function stockMovementWords(t: StockTransaction): { what: string; signed: number } {
  if (t.transaction_type === "issue") return { what: t.work_order_id ? `Used on WO ${t.work_order_id}` : "Used", signed: -t.quantity }
  if (t.transaction_type === "adjust") return { what: "Counted and corrected", signed: t.quantity }
  return { what: t.po_no ? `Received on PO ${t.po_no}` : "Received", signed: t.quantity }
}
export const stockSigned = (n: number) => (n > 0 ? `+${n}` : String(n))

/** "unit" stays unspoken; other measures read "3 drums". */
export function stockQtyText(n: number, uom?: string): string {
  if (!uom || uom === "unit" || uom === "pieces") return String(n)
  const plural: Record<string, string> = { gallons: "gallons", drums: "drums", boxes: "boxes", pairs: "pairs", quart: "quarts", liter: "litres", meter: "metres", bag: "bags" }
  const one: Record<string, string> = { gallons: "gallon", drums: "drum", boxes: "box", pairs: "pair", quart: "quart", liter: "litre", meter: "metre", bag: "bag" }
  return `${n} ${Math.abs(n) === 1 ? one[uom] ?? uom : plural[uom] ?? uom}`
}
