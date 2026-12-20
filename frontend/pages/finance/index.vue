<script setup lang="ts">
import type { Invoice, PurchaseOrder, WorkOrder } from "~/types"

const route = useRoute()
const router = useRouter()
const { getPOs, getInvoices, getBudgets, getCostCentres } = useFinance()
const { getAll: getAssets } = useAssets()
const { getAll: getSuppliers } = useSuppliers()
const { getAll: getLocations } = useLocations()

const [{ data: pos, refresh: refreshPos }, { data: invoices, refresh: refreshInvoices }, { data: budgets, refresh: refreshBudgets }, { data: costCentres }, { data: assets }, { data: suppliers }, { data: locations }] = await Promise.all([
  useAsyncData("pos", () => getPOs()),
  useAsyncData("invoices", () => getInvoices()),
  useAsyncData("budgets", () => getBudgets()),
  useAsyncData("cost-centres", () => getCostCentres()),
  useAsyncData("assets", () => getAssets()),
  useAsyncData("suppliers-select", () => getSuppliers()),
  useAsyncData("locations-select", () => getLocations()),
])

// ── Lookups ────────────────────────────────────────────────────
const supplierName = computed(() => new Map((suppliers.value ?? []).map((s) => [s.supplier_id, s.name])))
const siteName = computed(() => new Map((locations.value ?? []).map((l) => [l.location_id, l.name])))
const assetById = computed(() => new Map((assets.value ?? []).map((a) => [a.asset_id, a])))
const poGl = computed(() => new Map((pos.value ?? []).map((p) => [p.po_no, p.cost_centre_id])))
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)
const firstLine = (s?: string) => (s ?? "").split("\n")[0].trim()
const supplier = (id?: number) => (id != null ? supplierName.value.get(id) : undefined)
const siteOf = (r: { location_id?: number; asset_id?: string }) => {
  const loc = r.location_id ?? assetById.value.get(r.asset_id ?? "")?.location_id
  return loc != null ? siteName.value.get(loc) : undefined
}
const today = woToday()
const ageDays = (iso?: string) => { const d = woParseDay(iso); return d ? woDaysBetween(d, today) : 0 }

// ── View and filters (the view is kept in the address: ?view=invoices or ?view=budget) ──
type View = "pos" | "invoices" | "budget"
const views: { v: View; l: string }[] = [
  { v: "pos", l: "Purchase orders" },
  { v: "invoices", l: "Invoices" },
  { v: "budget", l: "Budget" },
]
const view = ref<View>(views.some((t) => t.v === route.query.view) ? (route.query.view as View) : "pos")
watch(view, (v) => router.replace({ query: { ...route.query, view: v === "pos" ? undefined : v } }))
const tabBase = "cursor-pointer border-b-2 px-0.5 pb-2 pt-1 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plan"

const search = ref("")
const siteFilter = ref<number | null>(null)
const siteOptions = computed(() => [
  { label: "All sites", value: null as number | null },
  ...(locations.value ?? []).map((l) => ({ label: l.name, value: l.location_id ?? null })),
])
const siteMatches = (r: { location_id?: number; asset_id?: string }) =>
  siteFilter.value == null || (r.location_id ?? assetById.value.get(r.asset_id ?? "")?.location_id) === siteFilter.value
const textMatches = (fields: (string | undefined | null)[]) => {
  const q = search.value.trim().toLowerCase()
  return !q || fields.some((s) => (s ?? "").toLowerCase().includes(q))
}
const filtering = computed(() => !!search.value.trim() || siteFilter.value != null)
function clearFilters() { search.value = ""; siteFilter.value = null }

// ── Purchase orders ────────────────────────────────────────────
const tallies = computed(() => new Map((pos.value ?? []).map((p) => [p.po_no, finPoTally(p, invoices.value ?? [])])))
const tally = (p: PurchaseOrder) => tallies.value.get(p.po_no)!
const poMatches = (p: PurchaseOrder) => siteMatches(p) && textMatches([p.po_no, p.description, supplier(p.supplier_id), siteOf(p), p.cost_centre_id, assetById.value.get(p.asset_id ?? "")?.alias])
const oldestFirst = (a: PurchaseOrder, b: PurchaseOrder) => (a.po_date ?? "").localeCompare(b.po_date ?? "")
const newestFirst = (a: PurchaseOrder, b: PurchaseOrder) => (b.po_date ?? "").localeCompare(a.po_date ?? "")

const overAll = computed(() => (pos.value ?? []).filter((p) => tally(p).state === "over").sort((a, b) => tally(a).left - tally(b).left))
const openAll = computed(() => (pos.value ?? []).filter((p) => tally(p).state === "open").sort(oldestFirst))
const overPos = computed(() => overAll.value.filter(poMatches))
const openPos = computed(() => openAll.value.filter(poMatches))
const donePos = computed(() => (pos.value ?? []).filter((p) => tally(p).state === "done" && poMatches(p)).sort(newestFirst))
const openLeft = computed(() => openPos.value.reduce((s, p) => s + tally(p).left, 0))
const showDone = ref(false)

/** Raised over a month ago with nothing invoiced: worth chasing. */
const STALE_PO_DAYS = 30
const isStale = (p: PurchaseOrder) => tally(p).count === 0 && ageDays(p.po_date) > STALE_PO_DAYS
function poTile(p: PurchaseOrder) {
  const t = tally(p)
  if (t.state === "over") return "bg-down"
  if (t.state === "open") return isStale(p) ? "bg-attn" : "ring-1 ring-inset ring-ink-2"
  return "bg-rule"
}
function poLine(p: PurchaseOrder) {
  const a = assetById.value.get(p.asset_id ?? "")
  return finSentences([supplier(p.supplier_id) ?? "No supplier", a ? a.alias || a.asset_id : siteOf(p), p.po_date ? woShortDate(p.po_date, true) : null])
}
function poNote(p: PurchaseOrder) {
  const t = tally(p)
  if (t.state === "over") return { text: `${finMoney(-t.left)} over`, tone: "text-down" }
  if (t.state === "done") return { text: `${t.count} ${plural(t.count, "invoice", "invoices")}`, tone: "text-ink-2" }
  if (!t.count) return { text: "all of it left", tone: "text-ink-2" }
  return { text: `${finMoney(t.left)} left`, tone: "text-ink-2" }
}
const poPct = (p: PurchaseOrder) => (p.subtotal ? Math.min(100, (tally(p).invoiced / p.subtotal) * 100) : 0)

// ── Invoices, by month ─────────────────────────────────────────
const invMatches = (i: Invoice) => siteMatches(i) && textMatches([i.invoice_no, i.description, supplier(i.supplier_id), i.po_no, siteOf(i), finInvoiceGl(i, poGl.value).gl, i.work_order_id ? `wo ${i.work_order_id}` : ""])
const invoiceMonths = computed(() => {
  const groups = new Map<string, Invoice[]>()
  for (const i of invoices.value ?? []) {
    if (!invMatches(i)) continue
    const ym = (finInvoiceDate(i) ?? "").slice(0, 7) || "undated"
    if (!groups.has(ym)) groups.set(ym, [])
    groups.get(ym)!.push(i)
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a === "undated" ? 1 : b === "undated" ? -1 : b.localeCompare(a)))
    .map(([ym, list]) => ({
      ym,
      label: ym === "undated" ? "No date" : finMonthLong(ym),
      list: list.sort((a, b) => (finInvoiceDate(b) ?? "").localeCompare(finInvoiceDate(a) ?? "")),
      total: list.reduce((s, i) => s + (i.subtotal ?? 0), 0),
      unbudgeted: list.filter((i) => !finInvoiceGl(i, poGl.value).gl).length,
    }))
})
const MONTHS_SHOWN = 4
const showAllMonths = ref(false)
const shownMonths = computed(() => (showAllMonths.value || filtering.value ? invoiceMonths.value : invoiceMonths.value.slice(0, MONTHS_SHOWN)))
function invLine(i: Invoice) {
  return finSentences([supplier(i.supplier_id) ?? "No supplier", woShortDate(finInvoiceDate(i), true), i.po_no ? `PO ${i.po_no}` : "No PO", invoiceTypeLabel[i.invoice_type]])
}

// ── Budget grid ────────────────────────────────────────────────
const currentFy = finFyOf(today)
const fyChoices = computed(() => {
  const set = new Set<number>([currentFy])
  for (const b of budgets.value ?? []) { const n = Number(String(b.financial_year).replace(/\D/g, "")); if (n) set.add(2000 + n) }
  return [...set].sort((a, b) => b - a).map((y) => ({ label: finFyName(y), value: y }))
})
const fy = ref<number>(currentFy)
const fyMonths = computed(() => finFyMonths(fy.value))
const nowYm = woTodayIso().slice(0, 7)
const monthsGone = computed(() => fyMonths.value.filter((m) => m <= nowYm))

const grid = computed(() => {
  const months = fyMonths.value
  const rows = new Map<string, { gl: string; name: string; budget: Record<string, number>; spent: Record<string, number> }>()
  const row = (gl: string) => {
    if (!rows.has(gl)) {
      const cc = (costCentres.value ?? []).find((c) => c.gl_code === gl)
      rows.set(gl, { gl, name: finCcName(cc, cc?.location_id != null ? siteName.value.get(cc.location_id) : undefined), budget: {}, spent: {} })
    }
    return rows.get(gl)!
  }
  for (const c of costCentres.value ?? []) row(c.gl_code)
  for (const b of budgets.value ?? []) {
    const ym = String(b.month).slice(0, 7)
    if (b.gl_code && months.includes(ym)) { const r = row(b.gl_code); r.budget[ym] = (r.budget[ym] ?? 0) + b.amount }
  }
  let unbudgetedSpend = 0
  for (const i of invoices.value ?? []) {
    const ym = (finInvoiceDate(i) ?? "").slice(0, 7)
    if (!months.includes(ym)) continue
    const gl = finInvoiceGl(i, poGl.value).gl
    if (!gl) { unbudgetedSpend += i.subtotal ?? 0; continue }
    const r = row(gl); r.spent[ym] = (r.spent[ym] ?? 0) + (i.subtotal ?? 0)
  }
  const sum = (o: Record<string, number>, keys = months) => keys.reduce((s, k) => s + (o[k] ?? 0), 0)
  const list = [...rows.values()].map((r) => {
    const year = sum(r.budget)
    const toDate = sum(r.budget, monthsGone.value)
    const spent = sum(r.spent)
    const state = year && spent > year ? "over" : toDate && spent > toDate ? "ahead" : "ok"
    return { ...r, year, toDate, spentTotal: spent, state, pct: year ? Math.round((spent / year) * 100) : null }
  }).filter((r) => r.year || r.spentTotal || (costCentres.value ?? []).some((c) => c.gl_code === r.gl))
    .sort((a, b) => a.name.localeCompare(b.name) || a.gl.localeCompare(b.gl))
  return { list, unbudgetedSpend }
})
const gridTotals = computed(() => {
  const months: Record<string, number> = {}
  for (const m of fyMonths.value) months[m] = grid.value.list.reduce((s, r) => s + (r.budget[m] ?? 0), 0)
  const year = grid.value.list.reduce((s, r) => s + r.year, 0)
  const spent = grid.value.list.reduce((s, r) => s + r.spentTotal, 0)
  const toDate = grid.value.list.reduce((s, r) => s + r.toDate, 0)
  return { months, year, spent, toDate }
})
/** Grid cells: "350k", "1.2M", "920". */
const cell = (n?: number) => {
  if (!n) return ""
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`
  return String(Math.round(n))
}
const budgetSentence = computed(() => {
  const t = gridTotals.value
  const name = finFyName(fy.value)
  const n = grid.value.list.filter((r) => r.year).length
  if (!t.year) return `No budget is set for ${name} yet. Select a cost centre to set its year.`
  const over = grid.value.list.filter((r) => r.state === "over")
  const ahead = grid.value.list.filter((r) => r.state === "ahead")
  const lead = `${name} budget is ${finShort(t.year)} across ${n} cost ${plural(n, "centre", "centres")}, ${finShort(t.spent)} spent so far.`
  if (over.length) return `${lead} ${over.length} ${plural(over.length, "has", "have")} spent past ${plural(over.length, "its", "their")} whole year.`
  if (ahead.length) return `${lead} ${ahead.length} ${plural(ahead.length, "is", "are")} spending ahead of budget.`
  return lead
})

// ── Headline ───────────────────────────────────────────────────
const thisMonth = computed(() => {
  const ym = nowYm
  const list = (invoices.value ?? []).filter((i) => (finInvoiceDate(i) ?? "").startsWith(ym))
  return { count: list.length, total: list.reduce((s, i) => s + (i.subtotal ?? 0), 0), label: today.toLocaleDateString("default", { month: "long" }) }
})
const headline = computed(() => {
  const over = overAll.value
  if (over.length === 1) return `PO ${over[0].po_no} is invoiced ${finMoney(-tally(over[0]).left)} past its value.`
  if (over.length > 1) return `${over.length} purchase orders are invoiced past their value. ${over[0].po_no} is ${finMoney(-tally(over[0]).left)} over.`
  const n = openAll.value.length
  if (n) return `${n} purchase ${plural(n, "order has", "orders have")} ${finShort(openAll.value.reduce((s, p) => s + tally(p).left, 0))} still to invoice.`
  return "Every purchase order is fully invoiced."
})
const subline = computed(() => {
  const parts: string[] = []
  const n = openAll.value.length
  const stale = openAll.value.filter(isStale).length
  if (overAll.value.length && n) parts.push(`${n} open ${plural(n, "PO has", "POs have")} ${finShort(openAll.value.reduce((s, p) => s + tally(p).left, 0))} still to invoice.`)
  if (stale) parts.push(`${stale} ${plural(stale, "has", "have")} had nothing invoiced in over a month.`)
  const m = thisMonth.value
  parts.push(m.count ? `${m.label} so far: ${finShort(m.total)} invoiced.` : `Nothing invoiced in ${m.label} yet.`)
  return parts.join(" ")
})

// ── Records ────────────────────────────────────────────────────
const showPo = ref(false)
const poNo = ref<string | null>(null)
function openPo(no: string | null) { poNo.value = no; showPo.value = true }

const showInvoice = ref(false)
const invoiceMounted = ref(false)
const invoiceId = ref<number | null>(null)
const invoicePrefill = ref<Partial<Invoice> | undefined>()
function openInvoice(id: number | null, prefill?: Partial<Invoice>) { invoiceId.value = id; invoicePrefill.value = prefill; invoiceMounted.value = true; showInvoice.value = true }

const showBudget = ref(false)
const budgetGl = ref<string | null>(null)
function openBudget(gl: string) { budgetGl.value = gl; showBudget.value = true }

const showWo = ref(false)
const woId = ref<number | null>(null)
function openWo(id: number) { woId.value = id; showWo.value = true }

// Records hand off to each other; wait for the closing one to finish before opening the next
const handOff = (fn: () => void) => setTimeout(fn, 150)
async function onFinanceSaved() { await Promise.all([refreshPos(), refreshInvoices()]) }

// /finance?po=R123 and ?invoice=12 open a record; ?new=po or ?new=invoice start one.
onMounted(() => {
  const q = route.query
  if (q.po) openPo(String(q.po))
  else if (q.invoice) openInvoice(Number(q.invoice))
  else if (q.new === "po") openPo(null)
  else if (q.new === "invoice") openInvoice(null)
  if (q.po || q.invoice || q.new) router.replace({ query: { ...q, po: undefined, invoice: undefined, new: undefined } })
})
</script>

<template>
  <div class="mx-auto w-full max-w-5xl text-ink">

    <!-- Headline -->
    <div class="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div class="max-w-3xl">
        <h1 class="font-display text-2xl font-semibold leading-tight sm:text-[1.75rem]">{{ headline }}</h1>
        <p class="mt-0.5 text-sm text-ink-2">
          {{ subline }}
          <NuxtLink to="/reports?tab=budget" class="text-plan hover:underline">How the budget year is going</NuxtLink>
        </p>
      </div>
      <UButton v-if="view === 'pos'" icon="i-heroicons-plus" @click="openPo(null)">Add a PO</UButton>
      <UButton v-else-if="view === 'invoices'" icon="i-heroicons-plus" @click="openInvoice(null)">Add an invoice</UButton>
    </div>

    <div class="mb-3 flex gap-5 border-b border-rule" role="tablist" aria-label="View">
      <button
        v-for="t in views" :key="t.v"
        type="button" role="tab" :aria-selected="view === t.v"
        :class="[tabBase, view === t.v ? 'border-ink text-ink' : 'border-transparent text-ink-2 hover:text-ink']"
        @click="view = t.v"
      >{{ t.l }}</button>
    </div>

    <div v-if="view !== 'budget'" class="mb-3 grid grid-cols-1 gap-2 sm:flex">
      <UInput
        v-model="search"
        :placeholder="view === 'pos' ? 'Search PO number, supplier, machine or what it was for' : 'Search invoice or PO number, supplier or budget line'"
        leading-icon="i-heroicons-magnifying-glass" aria-label="Search" class="sm:min-w-64 sm:flex-1"
      />
      <USelect v-model="siteFilter" :items="siteOptions" aria-label="Site" class="sm:w-44" />
    </div>

    <!-- Purchase orders -->
    <div v-if="view === 'pos'" class="rounded-md bg-panel">
      <section v-if="overPos.length" aria-labelledby="po-over">
        <h2 id="po-over" class="px-3 pb-1.5 pt-2.5 text-[13px] text-ink-2">Invoiced past their value, {{ overPos.length }}</h2>
        <ul>
          <li v-for="p in overPos" :key="p.po_no" class="border-t border-rule">
            <PoRow :po="p" :tile="poTile(p)" :line="poLine(p)" :note="poNote(p)" :pct="poPct(p)" :over="true" @open="openPo(p.po_no)" />
          </li>
        </ul>
      </section>

      <section :class="overPos.length ? 'border-t border-rule' : ''" aria-labelledby="po-open">
        <h2 id="po-open" class="px-3 pb-1.5 pt-2.5 text-[13px] text-ink-2">Waiting on invoices<template v-if="openPos.length">, {{ openPos.length }}, {{ finShort(openLeft) }} left</template></h2>
        <ul v-if="openPos.length">
          <li v-for="p in openPos" :key="p.po_no" class="border-t border-rule">
            <PoRow :po="p" :tile="poTile(p)" :line="poLine(p)" :note="poNote(p)" :pct="poPct(p)" :stale="isStale(p) ? `Nothing invoiced in ${woSpan(ageDays(p.po_date))}` : ''" @open="openPo(p.po_no)" />
          </li>
        </ul>
        <div v-else class="border-t border-rule px-4 py-8 text-center text-sm text-ink-2">
          <template v-if="filtering">
            No open purchase orders match these filters.
            <button type="button" class="ml-1 cursor-pointer text-plan hover:underline" @click="clearFilters">Clear filters</button>
          </template>
          <template v-else>No purchase orders are waiting on invoices.</template>
        </div>
      </section>

      <section class="border-t border-rule" aria-labelledby="po-done">
        <h2 id="po-done">
          <button
            type="button" :aria-expanded="showDone"
            class="flex w-full cursor-pointer items-center justify-between px-3 py-2.5 text-left text-[13px] text-ink-2 hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan"
            @click="showDone = !showDone"
          >
            <span>Fully invoiced, {{ donePos.length }}</span>
            <UIcon :name="showDone ? 'i-heroicons-chevron-up' : 'i-heroicons-chevron-down'" class="h-4 w-4" aria-hidden="true" />
          </button>
        </h2>
        <ul v-if="showDone">
          <li v-for="p in donePos" :key="p.po_no" class="border-t border-rule">
            <button type="button" class="grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] gap-3 px-3 py-1.5 text-left text-[13px] hover:bg-ground/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan" @click="openPo(p.po_no)">
              <span class="min-w-0 truncate"><span class="font-medium">{{ p.po_no }}</span> <span class="text-ink-2">{{ firstLine(p.description) }}, {{ supplier(p.supplier_id) ?? "no supplier" }}, {{ woShortDate(p.po_date, true) }}</span></span>
              <span class="tabular-nums">{{ finMoney(p.subtotal) }}</span>
            </button>
          </li>
        </ul>
      </section>
    </div>

    <!-- Invoices -->
    <div v-else-if="view === 'invoices'" class="rounded-md bg-panel">
      <section v-for="(m, idx) in shownMonths" :key="m.ym" :class="idx ? 'border-t border-rule' : ''" :aria-labelledby="`inv-${m.ym}`">
        <h2 :id="`inv-${m.ym}`" class="flex flex-wrap items-baseline justify-between gap-x-3 px-3 pb-1.5 pt-2.5 text-[13px] text-ink-2">
          <span><span class="font-display text-[15px] font-semibold text-ink">{{ m.label }}</span>, {{ m.list.length }} {{ plural(m.list.length, "invoice", "invoices") }}<template v-if="m.unbudgeted">, <span class="text-attn-ink">{{ m.unbudgeted }} on no budget</span></template></span>
          <span class="tabular-nums text-ink">{{ finMoney(m.total) }}</span>
        </h2>
        <ul>
          <li v-for="i in m.list" :key="i.id" class="border-t border-rule">
            <button
              type="button"
              class="grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-start gap-3 px-3 py-2 text-left hover:bg-ground/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan"
              @click="openInvoice(i.id!)"
            >
              <span class="min-w-0">
                <span class="block truncate text-[14px]"><span class="font-medium">{{ i.invoice_no }}</span> <span class="text-ink-2">{{ firstLine(i.description) }}</span></span>
                <span class="block text-[13px] text-ink-2">
                  {{ invLine(i) }}.
                  <span v-if="!finInvoiceGl(i, poGl).gl" class="text-attn-ink">Counts against no budget.</span>
                  <template v-else>{{ finInvoiceGl(i, poGl).gl }}.</template>
                </span>
              </span>
              <span class="pt-px text-[14px] tabular-nums">{{ finMoney(i.subtotal) }}</span>
            </button>
          </li>
        </ul>
      </section>
      <div v-if="!shownMonths.length" class="px-4 py-8 text-center text-sm text-ink-2">
        <template v-if="filtering">
          No invoices match these filters.
          <button type="button" class="ml-1 cursor-pointer text-plan hover:underline" @click="clearFilters">Clear filters</button>
        </template>
        <template v-else>No invoices yet. Add one as it arrives from a supplier.</template>
      </div>
      <button
        v-if="!filtering && invoiceMonths.length > MONTHS_SHOWN"
        type="button" :aria-expanded="showAllMonths"
        class="flex w-full cursor-pointer items-center justify-between border-t border-rule px-3 py-2.5 text-left text-[13px] text-ink-2 hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan"
        @click="showAllMonths = !showAllMonths"
      >
        <span>{{ showAllMonths ? "Show only the last few months" : `Earlier months, ${invoiceMonths.length - MONTHS_SHOWN}` }}</span>
        <UIcon :name="showAllMonths ? 'i-heroicons-chevron-up' : 'i-heroicons-chevron-down'" class="h-4 w-4" aria-hidden="true" />
      </button>
    </div>

    <!-- Budget -->
    <div v-else>
      <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p class="max-w-3xl text-sm">{{ budgetSentence }} <span class="text-ink-2">Select a cost centre to set its year.</span></p>
        <USelect v-model="fy" :items="fyChoices" aria-label="Financial year" class="w-28" />
      </div>
      <div class="overflow-x-auto rounded-md bg-panel">
        <table class="w-full text-[13px] tabular-nums">
          <caption class="sr-only">Budget by cost centre and month, with spend for the year</caption>
          <thead>
            <tr class="text-ink-2">
              <th scope="col" class="px-3 pb-1.5 pt-2.5 text-left font-normal">Cost centre</th>
              <th v-for="m in fyMonths" :key="m" scope="col" class="hidden px-1.5 pb-1.5 pt-2.5 text-right font-normal lg:table-cell" :class="m === nowYm ? 'text-ink' : ''">{{ finMonthShort(m) }}</th>
              <th scope="col" class="px-2 pb-1.5 pt-2.5 text-right font-normal">Year</th>
              <th scope="col" class="px-3 pb-1.5 pt-2.5 text-right font-normal">Spent</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="r in grid.list" :key="r.gl"
              class="cursor-pointer border-t border-rule hover:bg-ground/60"
              @click="openBudget(r.gl)"
            >
              <th scope="row" class="px-3 py-2 text-left font-normal">
                <button type="button" class="cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plan" @click.stop="openBudget(r.gl)">
                  <span class="block font-medium text-ink">{{ r.gl }}</span>
                  <span class="block text-ink-2">{{ r.name }}</span>
                </button>
              </th>
              <td
                v-for="m in fyMonths" :key="m"
                class="hidden px-1.5 py-2 text-right lg:table-cell"
                :class="r.budget[m] != null && (r.spent[m] ?? 0) > r.budget[m] ? 'text-down' : m > nowYm ? 'text-ink-2' : ''"
                :title="`${finMonthLong(m)}: ${finMoney(r.spent[m] ?? 0)} spent of ${r.budget[m] != null ? finMoney(r.budget[m]) : 'no budget'}`"
              >{{ cell(r.budget[m]) }}</td>
              <td class="px-2 py-2 text-right">{{ r.year ? cell(r.year) : "" }}<span v-if="!r.year" class="text-attn-ink">Not set</span></td>
              <td class="px-3 py-2 text-right" :class="r.state === 'over' ? 'text-down' : r.state === 'ahead' ? 'text-attn-ink' : ''">
                <template v-if="r.pct != null">{{ r.pct }}%</template>
                <template v-else-if="r.spentTotal">{{ cell(r.spentTotal) }}</template>
                <template v-else><span class="text-ink-2">0%</span></template>
              </td>
            </tr>
            <tr class="border-t-2 border-ink font-semibold">
              <th scope="row" class="px-3 py-2 text-left">All cost centres</th>
              <td v-for="m in fyMonths" :key="m" class="hidden px-1.5 py-2 text-right lg:table-cell">{{ cell(gridTotals.months[m]) }}</td>
              <td class="px-2 py-2 text-right">{{ cell(gridTotals.year) }}</td>
              <td class="px-3 py-2 text-right" :class="gridTotals.year && gridTotals.spent > gridTotals.toDate ? 'text-attn-ink' : ''">{{ gridTotals.year ? `${Math.round((gridTotals.spent / gridTotals.year) * 100)}%` : cell(gridTotals.spent) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="mt-2 text-[13px] text-ink-2">
        Spent is invoices dated in {{ finFyName(fy) }}, against their own budget line or their PO's.
        Amber means spending is ahead of the budget for the months gone; red means past the whole year.
        <template v-if="grid.unbudgetedSpend"> <span class="text-attn-ink">{{ finMoney(grid.unbudgetedSpend) }} of invoices count against no budget.</span></template>
      </p>
    </div>

    <BudgetModal v-model:open="showBudget" :gl-code="budgetGl" :fy-end="fy" @saved="refreshBudgets()" />
    <WorkOrderModal v-model:open="showWo" :work-order-id="woId" />
    <PoModal
      v-model:open="showPo" :po-no="poNo"
      @saved="onFinanceSaved" @deleted="onFinanceSaved"
      @open-invoice="(id) => handOff(() => openInvoice(id))"
      @new-invoice="(pre) => handOff(() => openInvoice(null, pre))"
    />
    <InvoiceModal
      v-if="invoiceMounted"
      v-model:open="showInvoice" :invoice-id="invoiceId" :prefill="invoicePrefill"
      @saved="onFinanceSaved" @deleted="onFinanceSaved"
      @open-po="(no) => handOff(() => openPo(no))"
      @open-work-order="(id) => handOff(() => openWo(id))"
    />
  </div>
</template>
