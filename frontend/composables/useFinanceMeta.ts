import type { Invoice, PurchaseOrder } from "~/types"

/** Words, money formats and PO/budget rules shared by the finance page and its records. */

export const poTypeLabel: Record<string, string> = {
  corrective: "Corrective",
  preventative: "Preventative",
  predictive: "Predictive",
  consumables: "Consumables",
  rental: "Rental",
  purchase: "Purchase",
}

export const invoiceTypeLabel: Record<string, string> = {
  parts: "Parts",
  parts_and_labour: "Parts and labour",
  labour: "Labour",
  consumables: "Consumables",
  services: "Services",
}

export const invoiceStatusLabel: Record<string, string> = {
  processing: "Processing",
  submitted: "Submitted",
  on_hold: "On hold",
}

/** "$1,234.50" exactly, for records and rows. */
export function finMoney(n?: number | null): string {
  if (n == null) return ""
  const neg = n < 0
  const s = Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return `${neg ? "-" : ""}$${s.replace(/\.00$/, "")}`
}

/** "$1.63M", "$350.8k", "$920", for headlines and the budget grid. */
export function finShort(n: number): string {
  const a = Math.abs(n)
  const sign = n < 0 ? "-" : ""
  if (a >= 1_000_000) return `${sign}$${(a / 1_000_000).toFixed(2)}M`
  if (a >= 1_000) return `${sign}$${(a / 1_000).toFixed(a >= 100_000 ? 0 : 1)}k`
  return `${sign}$${Math.round(a)}`
}

/** Leftovers under a dollar are rounding, not money still to invoice. */
export const FIN_ROUNDING = 1

/** Older invoices predate the invoice date field, so fall back to received, then job date. */
export const finInvoiceDate = (i: Invoice) => i.invoice_date ?? i.rec_date ?? i.job_date

/** The budget line an invoice counts against: its own, or its PO's. */
export function finInvoiceGl(i: Invoice, poGl: Map<string, string | undefined>): { gl?: string; fromPo: boolean } {
  if (i.cost_centre_id) return { gl: i.cost_centre_id, fromPo: false }
  const gl = i.po_no ? poGl.get(i.po_no) : undefined
  return { gl, fromPo: !!gl }
}

export type PoState = "over" | "open" | "done"

export interface PoTally { invoiced: number; left: number; count: number; state: PoState }

/** How much of a PO has been invoiced and what's left. */
export function finPoTally(po: PurchaseOrder, invoices: Invoice[]): PoTally {
  const mine = invoices.filter((i) => i.po_no === po.po_no)
  const invoiced = mine.reduce((s, i) => s + (i.subtotal ?? 0), 0)
  const left = (po.subtotal ?? 0) - invoiced
  const state: PoState = left < -FIN_ROUNDING ? "over" : left > FIN_ROUNDING ? "open" : "done"
  return { invoiced, left, count: mine.length, state }
}

/** Financial years run April to March and are named by the year they end: Apr 2026 to Mar 2027 is FY27. */
export function finFyOf(d: Date): number {
  return d.getMonth() >= 3 ? d.getFullYear() + 1 : d.getFullYear()
}
export const finFyName = (endYear: number) => `FY${String(endYear).slice(-2)}`
/** The twelve months of a financial year as "YYYY-MM", April first. */
export function finFyMonths(endYear: number): string[] {
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(endYear - 1, 3 + i, 1)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
  })
}
export const finMonthShort = (ym: string) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleDateString("default", { month: "short" })
export const finMonthLong = (ym: string) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleDateString("default", { month: "long", year: "numeric" })

/** What a cost centre is for, read from its description: the equipment type or purpose. */
export function finCcKind(cc: { gl_code: string; description?: string }): string {
  const d = (cc.description ?? "").toLowerCase()
  return d.includes("forklift") ? "Forklifts"
    : d.includes("rental") ? "Truck and equipment rental"
    : d.includes("operational equipment") ? "Equipment repairs"
    : d.includes("baler") ? "Balers"
    : cc.description ?? ""
}

/**
 * A short plain name for a cost centre: "Balers, Naggo Head" rather than its long boilerplate description.
 * Falls back to the description when the kind can't be told.
 */
export function finCcName(cc: { gl_code: string; description?: string; location_id?: number } | undefined, site?: string): string {
  if (!cc) return ""
  const kind = finCcKind(cc)
  const where = site ?? (cc.gl_code.endsWith("-OPS") ? "Operations" : "")
  return [kind, where].filter(Boolean).join(", ")
}

/** Join bits into short sentences, without doubling a full stop a name already ends with ("Imca Jamaica Ltd."). */
export function finSentences(parts: (string | null | undefined | false)[]): string {
  return parts.filter(Boolean).map((p) => String(p).trim().replace(/\.+$/, "")).filter(Boolean).join(". ")
}
