import type { Invoice, PurchaseOrder, Supplier, WorkOrder } from "~/types"

/** Supplier words and sums shared by the suppliers page and the supplier record. */

export const supplierCategoryLabel: Record<string, string> = { services: "Services", parts: "Parts", rental: "Rental", safety_gears: "Safety gear" }
export const SUPPLIER_CATEGORIES = ["services", "parts", "rental", "safety_gears"]

/** "Parts and services", from the categories ticked. */
export function supplierWhat(s: Partial<Supplier>): string {
  const words = SUPPLIER_CATEGORIES.filter((c) => (s.categories ?? []).includes(c)).map((c) => supplierCategoryLabel[c].toLowerCase())
  if (!words.length) return ""
  const text = words.length === 1 ? words[0] : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`
}

/** Placeholder or empty contact details worth fixing. */
export const supplierFakeEmail = (e?: string) => !e?.trim() || /^(email|test|none|na)@(mail|example|test)\./i.test(e.trim())
/** A contact that's a department or blank rather than a person. */
export const supplierNoPerson = (c?: string) => !c?.trim() || /^(repairs|sales|accounts|service|admin|office)$/i.test(c.trim())

export interface SupplierTally {
  yearSpend: number; yearInvoices: number; lastInvoice?: Invoice; openPos: { po: PurchaseOrder; left: number }[]; openLeft: number; openWos: WorkOrder[]
}
/** This financial year's spend, the latest invoice, open POs and open work orders, per supplier. */
export function supplierTallies(invoices: Invoice[], pos: PurchaseOrder[], wos: WorkOrder[]): Map<number, SupplierTally> {
  const fy = finFyOf(woToday())
  const m = new Map<number, SupplierTally>()
  const get = (id: number) => {
    if (!m.has(id)) m.set(id, { yearSpend: 0, yearInvoices: 0, openPos: [], openLeft: 0, openWos: [] })
    return m.get(id)!
  }
  for (const i of invoices) {
    if (i.supplier_id == null) continue
    const t = get(i.supplier_id)
    const d = woParseDay(finInvoiceDate(i))
    if (d && finFyOf(d) === fy) { t.yearSpend += i.subtotal ?? 0; t.yearInvoices++ }
    if (!t.lastInvoice || (finInvoiceDate(i) ?? "") > (finInvoiceDate(t.lastInvoice) ?? "")) t.lastInvoice = i
  }
  for (const p of pos) {
    if (p.supplier_id == null) continue
    const tally = finPoTally(p, invoices)
    if (tally.state !== "open") continue
    const t = get(p.supplier_id)
    t.openPos.push({ po: p, left: tally.left })
    t.openLeft += tally.left
  }
  for (const w of wos) {
    if (w.supplier_id == null || WO_DONE.includes(w.status as string)) continue
    get(w.supplier_id).openWos.push(w)
  }
  return m
}

/** The short name a supplier goes by, when its name ends in one: "Maintenance and Reliability Solutions (M.A.R.S)" is M.A.R.S. */
export const supplierShortName = (name: string) => name.match(/\(([^)]{2,12})\)\s*$/)?.[1] ?? name
