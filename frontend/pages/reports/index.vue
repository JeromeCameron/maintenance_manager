<script setup lang="ts">
import type { WorkOrder, Downtime, DowntimeFactor, Issue, AssetPM, Asset, AssetModel, Budget, Invoice, Location, ReportFieldMeta, ReportFilter, ReportFilterOp, CustomReportResponse } from "~/types"
import type { CommodityRate } from "~/composables/useCommodityRates"

interface MonthlyMetrics {
  month: string
  scheduled_hours: number
  downtime_hours: number
  num_failures: number
  mttr: number | null
  mtbf: number | null
  availability: number
  planned_hours?: number
}

// Mirrors utils/prod_metrics.availability: planned downtime comes out of scheduled
// hours (it's neither a failure nor available time); dt is unplanned hours only.
function availabilityPct(scheduled: number, dt: number, planned = 0): number {
  if (!scheduled) return 100
  const net = scheduled - planned
  if (net <= 0) return 100
  return Math.max(0, ((net - dt) / net) * 100)
}

const route = useRoute()
const router = useRouter()
const { get } = useApi()
const colorMode = useColorMode()
const isDark = computed(() => colorMode.value === "dark")
const chartTheme = computed(() => ({ mode: isDark.value ? "dark" as const : "light" as const }))
const ink = computed(() => (isDark.value ? "#E4E8E2" : "#1E2A2F"))
const ink2 = computed(() => (isDark.value ? "#9AA6A0" : "#56646A"))
const rule = computed(() => (isDark.value ? "#313B3F" : "#C9CFC6"))
const plan = computed(() => (isDark.value ? "#7393C7" : "#3B5B8E"))
const { getAll: getCommodityRates } = useCommodityRates()
const { getPOs, getCostCentres } = useFinance()
const { getAll: getSuppliers } = useSuppliers()
const { getFactors, getFactorTypes } = useDowntime()
const { getMetadata: getReportBuilderMetadata, runReport: runBuilderQuery } = useReportBuilder()

// ── Data fetches ───────────────────────────────────────────────
const { data: allAssets }          = useAsyncData("rpt-assets",            () => get<Asset[]>("/assets"))
const { data: assetModels }        = useAsyncData("rpt-asset-models",      () => get<AssetModel[]>("/asset-models"))
const { data: downtimes }          = useAsyncData("rpt-downtimes",         () => get<Downtime[]>("/downtimes"))
const { data: splitSegs }          = useAsyncData("rpt-downtime-split",    () => get<DowntimeSplitSeg[]>("/downtimes/monthly-split"))
const { data: factors }            = useAsyncData("rpt-downtime-factors",  () => getFactors().catch(() => [] as DowntimeFactor[]))
const { data: factorTypes }        = useAsyncData("rpt-factor-types",      () => getFactorTypes().catch(() => []))
const { data: budgets }            = useAsyncData("rpt-budgets",           () => get<Budget[]>("/budgets"))
const { data: invoices }           = useAsyncData("rpt-invoices",          () => get<Invoice[]>("/invoices"))
const { data: purchaseOrders }     = useAsyncData("rpt-pos",               () => getPOs())
const { data: costCentres }        = useAsyncData("rpt-cost-centres",      () => getCostCentres())
const { data: suppliers }          = useAsyncData("rpt-suppliers",         () => getSuppliers())
const { data: monthlyMetricsData } = useAsyncData("rpt-monthly-metrics",   () => get<MonthlyMetrics[]>("/downtimes/monthly-metrics?months=12"))
const { data: commodityRates }     = await useAsyncData("rpt-commodity-rates", () => getCommodityRates())
const { data: locations }          = useAsyncData("rpt-locations",         () => get<Location[]>("/depots"))
const { data: downtimeCauses }     = useAsyncData("rpt-downtime-causes",   () => get<{ cause_id: number; name: string }[]>("/downtime-causes"))
const { data: reportMetadata }     = useAsyncData("rpt-builder-metadata",  () => getReportBuilderMetadata())

// ── Tabs (kept in the URL so a review can be linked) ───────────
type ReportTab = "review" | "budget" | "downloads"
const tabs: { value: ReportTab; label: string }[] = [
  { value: "review", label: "Month review" },
  { value: "budget", label: "Budget year" },
  { value: "downloads", label: "Downloads" },
]
const activeReportTab = ref<ReportTab>(tabs.some((t) => t.value === route.query.tab) ? (route.query.tab as ReportTab) : "review")
watch(activeReportTab, (t) => router.replace({ query: { ...route.query, tab: t === "review" ? undefined : t } }))

// ── Download date range ────────────────────────────────────────
const timelineOptions = [
  { label: "Last 7 days",   value: 7 },
  { label: "Last 30 days",  value: 30 },
  { label: "Last 90 days",  value: 90 },
  { label: "Last 6 months", value: 180 },
  { label: "Last year",     value: 365 },
  { label: "All time",      value: 0 },
]
const selectedDays = ref(30)
// Set while a month review link downloads the data for exactly that month.
const rangeOverride = ref<{ from: Date; to: Date } | null>(null)

const dateRange = computed(() => {
  if (rangeOverride.value) return rangeOverride.value
  const to = new Date()
  if (!selectedDays.value) return { from: null, to }
  const from = new Date()
  from.setDate(to.getDate() - selectedDays.value)
  return { from, to }
})

function inRange(dateStr: string | undefined | null, from: Date | null, to: Date) {
  if (!dateStr) return !from
  const d = new Date(dateStr)
  if (isNaN(d.getTime())) return false
  if (from && d < from) return false
  return d <= to
}

// Older invoices predate the invoice_date column, so fall back to received/job date.
const invoiceDate = (i: Invoice) => i.invoice_date ?? i.rec_date ?? i.job_date

// ── Baler lookup: downtime.asset_id → asset.model_no → model specs ──
const assetModelNoMap = computed(() => {
  const m: Record<string, string> = {}
  for (const a of allAssets.value ?? [])
    if (a.model_no) m[a.asset_id] = a.model_no
  return m
})
const modelSpecMap = computed(() => {
  const m: Record<string, { bale_time: number; bale_weight: number }> = {}
  for (const am of assetModels.value ?? [])
    if (am.bale_time && am.bale_weight)
      m[am.model_no] = { bale_time: am.bale_time, bale_weight: am.bale_weight }
  return m
})

function rateAtDate(dateStr: string | null | undefined): number {
  if (!dateStr) return 0
  // rates are sorted DESC by effective_date from the API
  const applicable = (commodityRates.value ?? []).filter((r: CommodityRate) => r.effective_date <= dateStr)
  return applicable.length ? applicable[0].rate_per_lb : 0
}

function calcBales(events: Downtime[]) {
  let bales = 0, weight = 0, value = 0
  for (const d of events) {
    if (!d.asset_id || !d.downtime_hours) continue
    const modelNo = assetModelNoMap.value[d.asset_id]
    const specs = modelNo ? modelSpecMap.value[modelNo] : null
    if (!specs) continue
    const lost = d.downtime_hours * (60 / specs.bale_time)
    bales += lost
    weight += lost * specs.bale_weight
    const rate = rateAtDate(d.start_date ?? d.log_date)
    value += lost * specs.bale_weight * rate
  }
  return { bales: Math.round(bales), weight, value }
}

// ── Formatters ─────────────────────────────────────────────────
function fmtCurrency(n: number) {
  if (Math.abs(n) >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`
  if (Math.abs(n) >= 1_000) return `$${(n / 1_000).toFixed(1)}k`
  return `$${n.toFixed(0)}`
}
/** Hours for running text: one decimal under 10, whole hours above. */
const hrs = (n: number) => (n >= 9.95 ? String(Math.round(n)) : n.toFixed(1).replace(/\.0$/, ""))
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

// ═══════════════════════════════════════════════════════════════
// Month review
// Every figure counts hours lost inside the month (stoppages that cross a month
// boundary are split by production hours), the same way the dashboard and the
// monthly metrics do, so the pages agree.
// ═══════════════════════════════════════════════════════════════
const AVAILABILITY_TARGET = 90
const today = new Date()
const ymKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
const keyToDate = (key: string) => { const [y, m] = key.split("-").map(Number); return new Date(y, m - 1, 1) }
const shiftKey = (key: string, by: number) => { const d = keyToDate(key); return ymKey(new Date(d.getFullYear(), d.getMonth() + by, 1)) }
const monthName = (key: string) => keyToDate(key).toLocaleDateString("default", { month: "long" })
const monthShort = (key: string) => keyToDate(key).toLocaleDateString("default", { month: "short" })
const thisMonthKey = ymKey(today)
const trendKeys = Array.from({ length: 12 }, (_, i) => shiftKey(thisMonthKey, i - 11))

const reviewMonth = ref(trendKeys.includes(String(route.query.month)) ? String(route.query.month) : thisMonthKey)
watch(reviewMonth, (m) => router.replace({ query: { ...route.query, month: m === thisMonthKey ? undefined : m } }))
const reviewMonthOptions = [...trendKeys].reverse().map((k) => ({
  label: keyToDate(k).toLocaleDateString("default", { month: "long", year: "numeric" }),
  value: k,
}))
const reviewSite = ref<number | null>(null)
const siteOptions = computed(() => [
  { label: "All sites", value: null as number | null },
  ...[...(locations.value ?? [])].sort((a, b) => a.name.localeCompare(b.name)).map((l) => ({ label: l.name, value: l.location_id as number | null })),
])
const siteName = computed(() => (locations.value ?? []).find((l) => l.location_id === reviewSite.value)?.name ?? "")

const assetsById = computed(() => new Map((allAssets.value ?? []).map((a) => [a.asset_id, a])))
const downtimeById = computed(() => new Map((downtimes.value ?? []).map((d) => [d.downtime_id, d])))
const causeNameById = computed(() => new Map((downtimeCauses.value ?? []).map((c) => [c.cause_id, c.name])))
const factorTypeName = computed(() => new Map((factorTypes.value ?? []).map((t) => [t.factor_type_id, t.name])))
const factorsByDowntime = computed(() => {
  const m = new Map<number, DowntimeFactor[]>()
  for (const f of factors.value ?? []) {
    if (!m.has(f.downtime_id)) m.set(f.downtime_id, [])
    m.get(f.downtime_id)!.push(f)
  }
  return m
})
const assetName = (id: string | null | undefined) => {
  const a = assetsById.value.get(id ?? "")
  return a ? a.alias || a.asset_id : id ?? "No asset"
}
const inSite = (assetId: string | null | undefined) =>
  reviewSite.value == null || assetsById.value.get(assetId ?? "")?.location_id === reviewSite.value

const unplannedSegs = computed(() => (splitSegs.value ?? []).filter((s) => !s.planned && inSite(s.asset_id)))
const segsIn = (key: string) => unplannedSegs.value.filter((s) => s.month === key)
const sumHours = (segs: DowntimeSplitSeg[]) => segs.reduce((s, x) => s + x.hours, 0)
const stopsStartedIn = (key: string) =>
  (downtimes.value ?? []).filter((d) => !d.planned && (d.start_date ?? "").startsWith(key) && inSite(d.asset_id)).length

const trend = computed(() => trendKeys.map((key) => {
  const hours = sumHours(segsIn(key))
  const stops = stopsStartedIn(key)
  return { key, hours, stops }
}))
const trendMax = computed(() => Math.max(1, ...trend.value.map((t) => t.hours)))
// The 12-month average, drawn as a dashed line; months above it are shaded darker
const trendAvg = computed(() => trend.value.reduce((n, t) => n + t.hours, 0) / Math.max(1, trend.value.length))
const trendBarClass = (t: { key: string; hours: number }) =>
  t.key === reviewMonth.value ? "bg-down" : t.hours > trendAvg.value ? "bg-ink-2/60 group-hover:bg-ink-2/80" : "bg-ink-2/25 group-hover:bg-ink-2/45"
// Bars take the plot height less the row kept for the value above them
const trendBarHeight = (hours: number) => `calc((100% - 1.25rem) * ${Math.max(hours > 0 ? 0.02 : 0.005, hours / trendMax.value)})`

const shortDay = (v?: string | null) => {
  if (!v) return ""
  const [y, m, d] = v.slice(0, 10).split("-").map(Number)
  return new Date(y, m - 1, d).toLocaleDateString("default", { month: "short", day: "numeric" })
}

type BarRow = { key: string; label: string; hours: number; tone: "down" | "attn" | "muted"; assetId?: string }

const review = computed(() => {
  const key = reviewMonth.value
  const segs = segsIn(key)
  const total = sumHours(segs)
  const prevTotal = sumHours(segsIn(shiftKey(key, -1)))

  // Which machines
  const byAsset = new Map<string, number>()
  for (const s of segs) byAsset.set(s.asset_id ?? "", (byAsset.get(s.asset_id ?? "") ?? 0) + s.hours)
  const assetRows = [...byAsset.entries()].sort((a, b) => b[1] - a[1])
  const machines: BarRow[] = assetRows.slice(0, 4).map(([id, h]) => ({ key: id, label: assetName(id), hours: h, tone: "down", assetId: id || undefined }))
  if (assetRows.length > 4) {
    const rest = assetRows.slice(4)
    machines.push({ key: "others", label: `${rest.length} others`, hours: rest.reduce((s, [, h]) => s + h, 0), tone: "muted" })
  }

  // Why they stopped
  const byCause = new Map<string, number>()
  for (const s of segs) {
    const d = downtimeById.value.get(s.downtime_id)
    const name = d?.cause_id ? (causeNameById.value.get(d.cause_id) ?? "Other") : ""
    byCause.set(name, (byCause.get(name) ?? 0) + s.hours)
  }
  const causeRows = [...byCause.entries()].sort((a, b) => b[1] - a[1])
  const causes: BarRow[] = causeRows.slice(0, 4).map(([name, h]) => ({ key: name || "none", label: name || "No cause yet", hours: h, tone: name ? "down" : "attn" }))
  if (causeRows.length > 4) {
    const rest = causeRows.slice(4)
    causes.push({ key: "others", label: `${rest.length} other causes`, hours: rest.reduce((s, [, h]) => s + h, 0), tone: "muted" })
  }

  // Repair or waiting: a stoppage's recorded delays, never more than the stoppage
  // itself, shared out over its months in proportion to the hours in each.
  let waiting = 0
  const byReason = new Map<string, number>()
  for (const s of segs) {
    const d = downtimeById.value.get(s.downtime_id)
    const fs = factorsByDowntime.value.get(s.downtime_id) ?? []
    const raw = fs.reduce((sum, f) => sum + (f.delay_hours ?? 0), 0)
    const full = d?.downtime_hours ?? 0
    if (!raw || !full) continue
    const segWaiting = s.hours * (Math.min(raw, full) / full)
    waiting += segWaiting
    for (const f of fs) {
      const name = factorTypeName.value.get(f.factor_type_id) ?? "other delays"
      byReason.set(name, (byReason.get(name) ?? 0) + segWaiting * ((f.delay_hours ?? 0) / raw))
    }
  }
  waiting = Math.min(waiting, total)
  const topReason = [...byReason.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null

  // The single stoppage that cost the most time this month
  let biggest: { seg: DowntimeSplitSeg; d?: Downtime } | null = null
  for (const s of segs) if (!biggest || s.hours > biggest.seg.hours) biggest = { seg: s, d: downtimeById.value.get(s.downtime_id) }

  // Bales not made (balers with known bale time and weight), at the rate on the day it stopped
  let bales = 0, value = 0
  for (const s of segs) {
    const model = s.asset_id ? assetModelNoMap.value[s.asset_id] : null
    const specs = model ? modelSpecMap.value[model] : null
    if (!specs) continue
    const lost = s.hours * (60 / specs.bale_time)
    bales += lost
    value += lost * specs.bale_weight * rateAtDate(s.start_date)
  }

  const metrics = reviewSite.value == null ? (monthlyMetricsData.value ?? []).find((m) => m.month === key) : undefined

  return {
    key, total, prevTotal, machines, causes, waiting, repair: Math.max(0, total - waiting), topReason, biggest,
    bales: Math.round(bales), value, availability: metrics?.availability ?? null, stops: stopsStartedIn(key),
  }
})

const reviewHeadline = computed(() => {
  const r = review.value
  const where = reviewSite.value == null ? "" : ` at ${siteName.value}`
  const lead = `${monthName(r.key)}${r.key === thisMonthKey ? " so far" : ""}${where}`
  if (r.total < 0.05) return `${lead}: no time lost to unplanned stops.`
  const prev = monthName(shiftKey(r.key, -1))
  let cmp = ""
  if (r.prevTotal < 0.05) cmp = `, after none in ${prev}`
  else {
    const ratio = r.total / r.prevTotal
    cmp = ratio >= 3 ? `, ${Math.floor(ratio)} times ${prev}`
      : ratio >= 2 ? `, more than double ${prev}`
      : ratio >= 1.15 ? `, up from ${hrs(r.prevTotal)} h in ${prev}`
      : ratio <= 0.5 ? `, less than half of ${prev}`
      : ratio <= 0.87 ? `, down from ${hrs(r.prevTotal)} h in ${prev}`
      : `, about the same as ${prev}`
  }
  return `${lead}: ${r.total.toFixed(1)} h lost to unplanned stops${cmp}.`
})

const reviewSubline = computed(() => {
  const r = review.value
  const parts: string[] = []
  const b = r.biggest
  if (b && r.total > 0 && b.seg.hours >= r.total * 0.3 && review.value.machines.length > 1) {
    const d = b.d
    const span = !d ? "" : !d.end_date ? `, stopped since ${shortDay(d.start_date)}` : d.end_date.slice(0, 10) === d.start_date?.slice(0, 10) ? `, ${shortDay(d.start_date)}` : `, ${shortDay(d.start_date)} to ${shortDay(d.end_date)}`
    parts.push(`One stoppage on ${assetName(b.seg.asset_id)}${span}, accounts for ${hrs(b.seg.hours)} h.`)
  }
  if (r.bales > 0) parts.push(`About ${r.bales.toLocaleString()} ${plural(r.bales, "bale", "bales")} not made${r.value >= 1 ? `, worth about $${(r.value >= 1000 ? Math.round(r.value / 100) * 100 : Math.round(r.value)).toLocaleString()}` : ""}.`)
  if (r.availability != null) parts.push(`Availability ${r.availability.toFixed(1)}% against a ${AVAILABILITY_TARGET}% target.`)
  return parts.join(" ")
})
const availabilityBelowTarget = computed(() => review.value.availability != null && review.value.availability < AVAILABILITY_TARGET)

const barWidth = (rows: BarRow[], h: number) => `${Math.max(2, (h / Math.max(...rows.map((r) => r.hours), 1)) * 100)}%`
const barTone: Record<BarRow["tone"], string> = { down: "bg-down", attn: "bg-attn", muted: "bg-ink-2/40" }

const trendSentence = computed(() => {
  const t = trend.value
  const avg = (arr: typeof t) => { const s = arr.reduce((a, x) => a + x.stops, 0); return s ? arr.reduce((a, x) => a + x.hours, 0) / s : null }
  const earlier = t.slice(6, 9), recent = t.slice(9, 12)
  const e = avg(earlier), r = avg(recent)
  const range = (arr: typeof t) => `${monthShort(arr[0].key)} to ${monthShort(arr[arr.length - 1].key)}`
  const parts: string[] = []
  if (e != null && r != null) {
    if (r < e * 0.85) parts.push(`Stops are getting shorter: ${hrs(e)} h each from ${range(earlier)}, ${hrs(r)} h from ${range(recent)}.`)
    else if (r > e * 1.15) parts.push(`Stops are getting longer: ${hrs(e)} h each from ${range(earlier)}, ${hrs(r)} h from ${range(recent)}.`)
    else parts.push(`Stops last about ${hrs(r)} h each, much as before.`)
  }
  const counts = t.map((x) => x.stops)
  const lo = Math.min(...counts), hi = Math.max(...counts)
  parts.push(lo === hi ? `${hi} ${plural(hi, "stoppage", "stoppages")} a month.` : `Between ${lo} and ${hi} stoppages a month.`)
  return parts.join(" ")
})

// Asset record, opened from the machines list
const openAssetId = ref<string | null>(null)
const showAsset = ref(false)
function openAsset(id?: string) {
  if (!id) return
  openAssetId.value = id
  showAsset.value = true
}

// Download a report for exactly the month on screen
async function downloadForMonth(id: string) {
  const r = reports.find((x) => x.id === id)
  if (!r) return
  const [y, m] = reviewMonth.value.split("-").map(Number)
  // Date-only strings parse as UTC midnight, so the month's bounds are in UTC too.
  rangeOverride.value = { from: new Date(Date.UTC(y, m - 1, 1)), to: new Date(Date.UTC(y, m, 0, 23, 59, 59)) }
  try { await r.download() } finally { rangeOverride.value = null }
}

// ── Downloads ──────────────────────────────────────────────────
// ── CSV helpers ─────────────────────────────────────────────────
function toCSV(headers: string[], rows: (string | number | boolean | null | undefined)[][]): string {
  const esc = (v: string | number | boolean | null | undefined) => `"${String(v ?? "").replace(/"/g, '""')}"`
  return [headers.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\n")
}
function triggerDownload(filename: string, csv: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a"); a.href = url; a.download = filename
  document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url)
}
function slugDate(d: Date) { return d.toISOString().slice(0, 10) }

// ── Download functions ─────────────────────────────────────────
async function downloadWorkOrders() {
  const data = await get<WorkOrder[]>("/work-orders")
  const { from, to } = dateRange.value
  const rows = (data ?? []).filter((w) => inRange(w.issue_date, from, to)).map((w) => [w.work_order_id, w.asset_id, w.priority, w.typ, w.status, w.issue_date, w.expected_date, w.date_completed, w.estimated_hours, w.actual_hours, w.estimated_cost, w.actual_cost, w.description, w.notes])
  triggerDownload(`work-orders-${slugDate(to)}.csv`, toCSV(["WO #", "Asset", "Priority", "Type", "Status", "Issue Date", "Expected Date", "Date Completed", "Est. Hours", "Actual Hours", "Est. Cost", "Actual Cost", "Description", "Notes"], rows))
}
async function downloadDowntime() {
  const [dt, causes] = await Promise.all([get<Downtime[]>("/downtimes"), get<{ cause_id: number; name: string }[]>("/downtime-causes")])
  const causeMap: Record<number, string> = {}; for (const c of causes ?? []) if (c.cause_id) causeMap[c.cause_id] = c.name
  const { from, to } = dateRange.value
  const rows = (dt ?? []).filter((d) => inRange(d.start_date ?? d.log_date, from, to)).map((d) => [d.downtime_id, d.asset_id, d.cause_id ? (causeMap[d.cause_id] ?? d.cause_id) : "", d.start_date, d.start_time, d.end_date, d.end_time, d.downtime_hours, d.planned ? "Yes" : "No", d.component_affected, d.root_cause, d.corrective_action, d.repeat_failure ? "Yes" : "No", d.work_order])
  triggerDownload(`downtime-${slugDate(to)}.csv`, toCSV(["ID", "Asset", "Cause", "Start Date", "Start Time", "End Date", "End Time", "Downtime Hours", "Planned", "Component Affected", "Root Cause", "Corrective Action", "Repeat Failure", "Work Order"], rows))
}
async function downloadReliability() {
  const { from, to } = dateRange.value
  const months = await get<MonthlyMetrics[]>("/downtimes/monthly-metrics?months=12")
  const rows = (months ?? [])
    .filter((m) => {
      const [y, mo] = m.month.split("-").map(Number)
      const monthStart = new Date(y, mo - 1, 1)
      const monthEnd = new Date(y, mo, 0)
      if (from && monthEnd < from) return false
      if (monthStart > to) return false
      return true
    })
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((m) => [
      m.month,
      m.num_failures,
      m.downtime_hours.toFixed(2),
      m.mttr != null ? m.mttr.toFixed(2) : "—",
      m.mtbf != null ? m.mtbf.toFixed(2) : "—",
      m.availability.toFixed(2) + "%",
    ])
  triggerDownload(`reliability-${slugDate(to)}.csv`, toCSV(["Month", "Failure Events", "Total Downtime (hrs)", "MTTR (hrs)", "MTBF (hrs)", "Availability"], rows))
}
async function downloadAssets() {
  const [assets, locs] = await Promise.all([get<any[]>("/assets"), get<{ location_id: number; name: string }[]>("/depots")])
  const locMap: Record<number, string> = {}; for (const l of locs ?? []) if (l.location_id) locMap[l.location_id] = l.name
  const { from } = dateRange.value
  const rows = (assets ?? []).filter((a) => !from || inRange(a.date_in_service, from, dateRange.value.to)).map((a) => [a.asset_id, a.manufacturer, a.model_no, a.yr, a.serial_no, a.category, a.status, a.sub_status, a.owned, a.alias, a.date_in_service, a.location_id ? (locMap[a.location_id] ?? a.location_id) : "", a.notes])
  triggerDownload(`assets-${slugDate(dateRange.value.to)}.csv`, toCSV(["Asset ID", "Manufacturer", "Model No", "Year", "Serial No", "Category", "Status", "Sub Status", "Ownership", "Alias", "Date In Service", "Location", "Notes"], rows))
}
async function downloadPMSchedule() {
  const pms = await get<AssetPM[]>("/maintenance/asset-pms"); const { from, to } = dateRange.value
  const rows = (pms ?? []).filter((p) => !from || inRange(p.next_service, from, to) || inRange(p.last_service, from, to)).map((p) => [p.id, p.asset_id, p.pm_plan_id, p.last_service, p.next_service, p.active ? "Active" : "Inactive"])
  triggerDownload(`pm-schedule-${slugDate(to)}.csv`, toCSV(["ID", "Asset", "PM Plan", "Last Service", "Next Service", "Status"], rows))
}
async function downloadIssues() {
  const [issues, users] = await Promise.all([get<Issue[]>("/issues"), get<{ id: number; firstname: string; lastname: string }[]>("/users")])
  const userMap: Record<number, string> = {}; for (const u of users ?? []) if (u.id) userMap[u.id] = `${u.firstname} ${u.lastname}`
  const { from, to } = dateRange.value
  const rows = (issues ?? []).filter((i) => inRange(i.reported_at, from, to)).map((i) => [i.id, i.asset_id, i.severity, i.status, i.reported_by ? (userMap[i.reported_by] ?? i.reported_by) : "", i.reported_at, i.work_order_id ?? "", i.description])
  triggerDownload(`issues-${slugDate(to)}.csv`, toCSV(["ID", "Asset", "Severity", "Status", "Reported By", "Reported At", "Work Order ID", "Description"], rows))
}
// One row per downtime event × calendar-month segment. Events that cross a month
// boundary are split server-side by production hours (same logic as the monthly
// downtime endpoints), so bale losses land in the months they actually occurred.
interface DowntimeSplitSeg {
  downtime_id: number
  asset_id: string | null
  start_date: string | null
  start_time: string | null
  end_date: string | null
  end_time: string | null
  planned: boolean | null
  month: string          // "YYYY-MM"
  hours: number
}

// A month-split segment belongs to a range when its month overlaps it, so a stoppage
// that started before the range still counts for the hours that fall inside it.
function segInRange(s: DowntimeSplitSeg, from: Date | null, to: Date) {
  const [y, m] = s.month.split("-").map(Number)
  const monthStart = new Date(Date.UTC(y, m - 1, 1))
  const monthEnd = new Date(Date.UTC(y, m, 0, 23, 59, 59))
  return (!from || monthEnd >= from) && monthStart <= to
}

async function downloadBalesLost() {
  const segs = await get<DowntimeSplitSeg[]>("/downtimes/monthly-split")
  const { from, to } = dateRange.value
  const monthMap = new Map<string, { unplanned: Downtime[]; planned: Downtime[] }>()
  for (const s of segs ?? []) {
    if (!s.month || !segInRange(s, from, to)) continue
    if (!monthMap.has(s.month)) monthMap.set(s.month, { unplanned: [], planned: [] })
    // Pseudo-event: calcBales only reads asset_id, downtime_hours and start_date.
    monthMap.get(s.month)![s.planned ? "planned" : "unplanned"].push({ asset_id: s.asset_id, downtime_hours: s.hours, start_date: s.start_date } as Downtime)
  }
  const rows = [...monthMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, ev]) => {
      const u = calcBales(ev.unplanned), p = calcBales(ev.planned)
      return [month, u.bales, Math.round(u.weight), u.value.toFixed(2), p.bales, Math.round(p.weight), p.value.toFixed(2)]
    })
  triggerDownload(`bales-lost-${slugDate(to)}.csv`, toCSV(["Month", "Bales Lost (unplanned)", "Bale Weight Lost (lb, unplanned)", "Value (USD, unplanned)", "Bales Lost (planned)", "Bale Weight Lost (lb, planned)", "Value (USD, planned)"], rows))
}

async function downloadBalerDowntimeDetail() {
  const segs = await get<DowntimeSplitSeg[]>("/downtimes/monthly-split")
  const { from, to } = dateRange.value

  const aliasMap: Record<string, string> = {}
  for (const a of allAssets.value ?? []) aliasMap[a.asset_id] = a.alias ?? ""

  const balerIds = new Set(
    (allAssets.value ?? [])
      .filter(a => a.category === "baler" && a.model_no && modelSpecMap.value[a.model_no])
      .map(a => a.asset_id)
  )

  const rows = (segs ?? [])
    .filter(s => s.asset_id && balerIds.has(s.asset_id) && segInRange(s, from, to))
    .sort((a, b) =>
      (a.asset_id ?? "").localeCompare(b.asset_id ?? "")
      || (a.start_date ?? "").localeCompare(b.start_date ?? "")
      || a.month.localeCompare(b.month))
    .map(s => {
      const specs = modelSpecMap.value[assetModelNoMap.value[s.asset_id!]] ?? null
      const balesLost = specs && s.hours ? s.hours * (60 / specs.bale_time) : 0
      const weightLost = balesLost * (specs?.bale_weight ?? 0)
      const rate = rateAtDate(s.start_date)
      const valueLost = weightLost * rate
      return [
        s.downtime_id,
        s.asset_id,
        aliasMap[s.asset_id!] ?? "",
        s.month,
        s.start_date ?? "",
        s.start_time ?? "",
        s.end_date ?? "",
        s.end_time ?? "",
        s.planned ? "Yes" : "No",
        s.hours,
        Math.round(balesLost),
        Math.round(weightLost),
        rate.toFixed(4),
        valueLost.toFixed(2),
      ]
    })

  triggerDownload(
    `baler-downtime-detail-${slugDate(to)}.csv`,
    toCSV(["Downtime ID", "Asset ID", "Alias", "Month", "Start Date", "Start Time", "End Date", "End Time", "Planned", "Downtime Hours", "Bales Lost", "Bale Weight Lost (lb)", "Rate ($/lb)", "Value Lost ($)"], rows)
  )
}

async function downloadAvailabilityByCategory() {
  const { from, to } = dateRange.value
  const [catMetrics, assets, hols, dt] = await Promise.all([
    get<{ month: string; category: string; downtime_hours: number; planned_hours?: number; failures: number }[]>("/downtimes/monthly-metrics-by-category?months=24"),
    get<Asset[]>("/assets"),
    get<{ holiday_date: string }[]>("/holidays"),
    get<Downtime[]>("/downtimes"),
  ])

  const holSet = new Set((hols ?? []).map(h => h.holiday_date.slice(0, 10)))

  const assetShiftMap: Record<string, boolean> = {}
  for (const d of dt ?? []) {
    if (d.asset_id != null) assetShiftMap[d.asset_id] = d.shift_asset ?? false
  }

  const categoryHoursPerDay: Record<string, number> = {}
  for (const a of assets ?? []) {
    if (a.status !== "disposed") {
      const hrs = assetShiftMap[a.asset_id] ? 16 : 8
      categoryHoursPerDay[a.category] = (categoryHoursPerDay[a.category] ?? 0) + hrs
    }
  }

  function workingDays(y: number, m: number) {
    const days = new Date(y, m, 0).getDate()
    let n = 0
    for (let d = 1; d <= days; d++) {
      const date = new Date(y, m - 1, d)
      const dow = date.getDay()
      if (dow === 0 || dow === 6) continue
      if (!holSet.has(date.toISOString().slice(0, 10))) n++
    }
    return n
  }

  const filtered = (catMetrics ?? []).filter(r => inRange(r.month + "-01", from, to))
  const dtMap: Record<string, number> = {}
  const plannedMap: Record<string, number> = {}
  for (const r of filtered) {
    dtMap[`${r.month}|${r.category}`] = r.downtime_hours
    plannedMap[`${r.month}|${r.category}`] = r.planned_hours ?? 0
  }

  const months = [...new Set(filtered.map(r => r.month))].sort()
  const categories = Object.keys(categoryHoursPerDay).sort()

  // "Fleet Total" is hours-weighted (total downtime / total scheduled across all
  // categories), not an average of the per-category percentages below — averaging
  // percentages would weight a 2-asset category the same as a 50-asset one and
  // wouldn't reconcile with the dashboard's fleet-wide availability figure.
  const headers = [
    "Month",
    "Fleet Total availability %", ...categories.map(c => `${c} availability %`),
    "Fleet Total downtime hrs", ...categories.map(c => `${c} downtime hrs`),
    "Fleet Total planned hrs", ...categories.map(c => `${c} planned hrs`),
  ]
  const rows = months.map(month => {
    const [y, m] = month.split("-").map(Number)
    const wdays = workingDays(y, m)
    const row: (string | number)[] = [month]

    let totalScheduled = 0
    let totalDtHrs = 0
    let totalPlanned = 0
    const availCols: string[] = []
    for (const cat of categories) {
      const dtHrs = dtMap[`${month}|${cat}`] ?? 0
      const planned = plannedMap[`${month}|${cat}`] ?? 0
      const scheduled = (categoryHoursPerDay[cat] ?? 0) * wdays
      totalScheduled += scheduled
      totalDtHrs += dtHrs
      totalPlanned += planned
      availCols.push(availabilityPct(scheduled, dtHrs, planned).toFixed(1) + "%")
    }
    row.push(availabilityPct(totalScheduled, totalDtHrs, totalPlanned).toFixed(1) + "%")
    row.push(...availCols)

    row.push(totalDtHrs.toFixed(1))
    for (const cat of categories) row.push((dtMap[`${month}|${cat}`] ?? 0).toFixed(1))
    row.push(totalPlanned.toFixed(1))
    for (const cat of categories) row.push((plannedMap[`${month}|${cat}`] ?? 0).toFixed(1))
    return row
  })
  triggerDownload(`availability-by-category-${slugDate(to)}.csv`, toCSV(headers, rows))
}

async function downloadDowntimeByCategory() {
  const { from, to } = dateRange.value
  const catMetrics = await get<{ month: string; category: string; downtime_hours: number; failures: number }[]>("/downtimes/monthly-metrics-by-category?months=24")
  const rows = (catMetrics ?? [])
    .filter(r => inRange(r.month + "-01", from, to) && (r.downtime_hours > 0 || r.failures > 0))
    .sort((a, b) => a.month.localeCompare(b.month) || a.category.localeCompare(b.category))
    .map(r => [r.month, r.category, r.downtime_hours.toFixed(1), r.failures])
  triggerDownload(`downtime-by-category-${slugDate(to)}.csv`, toCSV(["Month", "Equipment Category", "Downtime Hours", "Failure Events"], rows))
}

async function downloadFailureDrivers() {
  const [dt, causes] = await Promise.all([get<Downtime[]>("/downtimes"), get<{ cause_id: number; name: string }[]>("/downtime-causes")])
  const causeMap: Record<number, string> = {}
  for (const c of causes ?? []) if (c.cause_id) causeMap[c.cause_id] = c.name
  const { from, to } = dateRange.value
  const map: Record<string, { hours: number; count: number }> = {}
  for (const d of dt ?? []) {
    if (d.planned || !d.downtime_hours) continue
    if (!inRange(d.start_date ?? d.log_date, from, to)) continue
    const cause = d.cause_id ? (causeMap[d.cause_id] ?? `Cause #${d.cause_id}`) : (d.root_cause?.trim() || "Unknown")
    if (!map[cause]) map[cause] = { hours: 0, count: 0 }
    map[cause].hours += d.downtime_hours; map[cause].count++
  }
  const totalHours = Object.values(map).reduce((s, v) => s + v.hours, 0)
  const rows = Object.entries(map)
    .sort(([, a], [, b]) => b.hours - a.hours)
    .map(([cause, { hours, count }]) => [cause, count, hours.toFixed(1), totalHours > 0 ? ((hours / totalHours) * 100).toFixed(1) + "%" : "0%"])
  triggerDownload(`failure-drivers-${slugDate(to)}.csv`, toCSV(["Cause", "Events", "Downtime Hours", "% of Total Downtime"], rows))
}

async function downloadDelayFactors() {
  const summary = await get<{ month: string; factor_type: string; delay_hours: number; events: number }[]>("/downtimes/factor-summary?months=36")
  const { from, to } = dateRange.value
  const map: Record<string, { hours: number; events: number }> = {}
  for (const r of summary ?? []) {
    if (!inRange(r.month + "-01", from, to)) continue
    if (!map[r.factor_type]) map[r.factor_type] = { hours: 0, events: 0 }
    map[r.factor_type].hours += r.delay_hours
    map[r.factor_type].events += r.events
  }
  const totalHours = Object.values(map).reduce((s, v) => s + v.hours, 0)
  const rows = Object.entries(map)
    .sort(([, a], [, b]) => b.hours - a.hours)
    .map(([factor, { hours, events }]) => [
      factor,
      events,
      hours.toFixed(1),
      events > 0 ? (hours / events).toFixed(1) : "0.0",
      totalHours > 0 ? ((hours / totalHours) * 100).toFixed(1) + "%" : "0%",
    ])
  triggerDownload(`delay-factors-${slugDate(to)}.csv`, toCSV(["Exacerbating Factor", "Occurrences", "Attributable Delay Hours", "Avg Hours / Occurrence", "% of Total Delay"], rows))
}

async function downloadPurchaseOrders() {
  const [pos, poSuppliers, poLocs, poCCs] = await Promise.all([
    getPOs(),
    get<{ supplier_id: number; name: string }[]>("/suppliers"),
    get<{ location_id: number; name: string }[]>("/depots"),
    getCostCentres(),
  ])
  const supMap: Record<number, string> = {}; for (const s of poSuppliers ?? []) if (s.supplier_id != null) supMap[s.supplier_id] = s.name
  const locMap: Record<number, string> = {}; for (const l of poLocs ?? []) if (l.location_id != null) locMap[l.location_id] = l.name
  const ccMap: Record<string, string> = {}; for (const c of poCCs ?? []) if (c.gl_code) ccMap[c.gl_code] = c.description ?? c.gl_code
  const { from, to } = dateRange.value
  const rows = (pos ?? [])
    .filter((p) => !from || inRange(p.po_date, from, to))
    .sort((a, b) => (b.po_date ?? "").localeCompare(a.po_date ?? ""))
    .map((p) => [
      p.po_no, p.po_date ?? "",
      p.supplier_id != null ? (supMap[p.supplier_id] ?? p.supplier_id) : "",
      p.asset_id ?? "",
      p.location_id != null ? (locMap[p.location_id] ?? p.location_id) : "",
      p.po_type, p.cost_centre_id ? (ccMap[p.cost_centre_id] ?? p.cost_centre_id) : "",
      p.subtotal.toFixed(2), p.description ?? "",
    ])
  triggerDownload(`purchase-orders-${slugDate(to)}.csv`, toCSV(["PO No", "Date", "Supplier", "Asset", "Location", "Type", "Cost Centre", "Subtotal", "Description"], rows))
}

async function downloadPOBalances() {
  const [pos, invs, poSuppliers] = await Promise.all([
    getPOs(),
    get<Invoice[]>("/invoices"),
    get<{ supplier_id: number; name: string }[]>("/suppliers"),
  ])
  const supMap: Record<number, string> = {}; for (const s of poSuppliers ?? []) if (s.supplier_id != null) supMap[s.supplier_id] = s.name
  const invoicedByPO: Record<string, number> = {}
  for (const i of invs ?? []) { if (i.po_no) invoicedByPO[i.po_no] = (invoicedByPO[i.po_no] ?? 0) + i.subtotal }
  const { from, to } = dateRange.value
  const rows = (pos ?? [])
    .filter((p) => !from || inRange(p.po_date, from, to))
    .sort((a, b) => (b.po_date ?? "").localeCompare(a.po_date ?? ""))
    .map((p) => {
      const invoiced = invoicedByPO[p.po_no] ?? 0
      const balance = p.subtotal - invoiced
      return [
        p.po_no, p.po_date ?? "",
        p.supplier_id != null ? (supMap[p.supplier_id] ?? p.supplier_id) : "",
        p.subtotal.toFixed(2), invoiced.toFixed(2), balance.toFixed(2),
        p.subtotal > 0 ? ((invoiced / p.subtotal) * 100).toFixed(1) + "%" : "—",
      ]
    })
  triggerDownload(`po-balances-${slugDate(to)}.csv`, toCSV(["PO No", "Date", "Supplier", "PO Value", "Invoiced", "Balance", "% Invoiced"], rows))
}

async function downloadInvoices() {
  const [invs, invSuppliers, invLocs, invCCs] = await Promise.all([
    get<Invoice[]>("/invoices"),
    get<{ supplier_id: number; name: string }[]>("/suppliers"),
    get<{ location_id: number; name: string }[]>("/depots"),
    getCostCentres(),
  ])
  const supMap: Record<number, string> = {}; for (const s of invSuppliers ?? []) if (s.supplier_id != null) supMap[s.supplier_id] = s.name
  const locMap: Record<number, string> = {}; for (const l of invLocs ?? []) if (l.location_id != null) locMap[l.location_id] = l.name
  const ccMap: Record<string, string> = {}; for (const c of invCCs ?? []) if (c.gl_code) ccMap[c.gl_code] = c.description ?? c.gl_code
  const { from, to } = dateRange.value
  const rows = (invs ?? [])
    .filter((i) => inRange(invoiceDate(i), from, to))
    .sort((a, b) => (b.invoice_date ?? "").localeCompare(a.invoice_date ?? ""))
    .map((i) => [
      i.invoice_no, i.invoice_date ?? "", i.job_date ?? "", i.rec_date ?? "",
      i.supplier_id != null ? (supMap[i.supplier_id] ?? i.supplier_id) : "",
      i.asset_id ?? "",
      i.location_id != null ? (locMap[i.location_id] ?? i.location_id) : "",
      i.po_no ?? "", i.work_order_id ?? "",
      i.cost_centre_id ? (ccMap[i.cost_centre_id] ?? i.cost_centre_id) : "",
      i.invoice_type, i.status, i.subtotal.toFixed(2), i.tax_cert ? "Yes" : "No", i.description ?? "",
    ])
  triggerDownload(`invoices-${slugDate(to)}.csv`, toCSV(["Invoice No", "Invoice Date", "Job Date", "Received Date", "Supplier", "Asset", "Location", "PO No", "Work Order ID", "Budget Line (GL Code)", "Type", "Status", "Subtotal", "Tax Cert", "Description"], rows))
}

async function downloadBudgets() {
  const [buds, budCCs] = await Promise.all([get<Budget[]>("/budgets"), getCostCentres()])
  const ccMap: Record<string, string> = {}; for (const c of budCCs ?? []) if (c.gl_code) ccMap[c.gl_code] = c.description ?? c.gl_code
  const { from, to } = dateRange.value
  const rows = (buds ?? [])
    .filter((b) => !from || inRange(b.month, from, to))
    .sort((a, b) => (b.month ?? "").localeCompare(a.month ?? ""))
    .map((b) => [
      b.gl_code ?? "", b.gl_code ? (ccMap[b.gl_code] ?? "") : "",
      b.financial_year, b.month, b.amount.toFixed(2), b.notes ?? "",
    ])
  triggerDownload(`budgets-${slugDate(to)}.csv`, toCSV(["GL Code", "Cost Centre", "Financial Year", "Month", "Amount", "Notes"], rows))
}

async function downloadBudgetVsActual() {
  const { from, to } = dateRange.value
  triggerDownload(`budget-vs-actual-${slugDate(to)}.csv`, toCSV(budgetVsActualHeaders, buildBudgetVsActualRows(from, to, null)))
}

// ── Weekly HTML report ────────────────────────────────────────
const { token } = useAuth()
const config = useRuntimeConfig()
const generatingReport = ref(false)
const reportError = ref<string | null>(null)

async function openWeeklyReport() {
  generatingReport.value = true
  reportError.value = null
  try {
    const res = await fetch(`${config.public.apiBase}/reports/weekly-html`, {
      headers: { Authorization: `Bearer ${token.value}` },
    })
    if (!res.ok) throw new Error(`Server error ${res.status}`)
    const html = await res.text()
    const blob = new Blob([html], { type: "text/html" })
    const url = URL.createObjectURL(blob)
    const win = window.open(url, "_blank")
    if (win) setTimeout(() => URL.revokeObjectURL(url), 10_000)
  } catch (e: unknown) {
    reportError.value = (e as Error).message ?? "Failed to generate report"
  } finally {
    generatingReport.value = false
  }
}

const downloading = ref<string | null>(null)
const downloadError = ref<string | null>(null)
function makeDownloader(id: string, fn: () => Promise<void>) {
  return async () => {
    downloading.value = id
    downloadError.value = null
    try { await fn() }
    catch { downloadError.value = `${reports.find((r) => r.id === id)?.name ?? "That download"} couldn't be prepared. Try again.` }
    finally { downloading.value = null }
  }
}

interface ReportDef {
  id: string; name: string; description: string; group: string; dateNote: string
  download: () => Promise<void>
}

const reports: ReportDef[] = [
  { id: "downtime",     name: "Downtime log",                  group: "Stoppages and reliability", dateNote: "by start date",           description: "Every stoppage with cause, hours lost, root cause and corrective action.", download: makeDownloader("downtime", downloadDowntime) },
  { id: "baler-downtime-detail", name: "Baler downtime detail", group: "Stoppages and reliability", dateNote: "by month",              description: "One row per baler per month: hours, bales and bale weight lost, at the commodity rate of the day.", download: makeDownloader("baler-downtime-detail", downloadBalerDowntimeDetail) },
  { id: "bales-lost",   name: "Bales lost",                    group: "Stoppages and reliability", dateNote: "by month",                description: "Bales, weight and value lost each month, unplanned and planned stops apart. Stoppages that cross a month are split by production hours.", download: makeDownloader("bales-lost", downloadBalesLost) },
  { id: "failure-drv",  name: "Failure drivers",               group: "Stoppages and reliability", dateNote: "by start date",           description: "Stoppages and hours grouped by cause, biggest first.", download: makeDownloader("failure-drv", downloadFailureDrivers) },
  { id: "delay-factors", name: "Delay factors",                group: "Stoppages and reliability", dateNote: "by stoppage start month",  description: "What kept machines stopped beyond the repair itself: parts, contractors, approvals.", download: makeDownloader("delay-factors", downloadDelayFactors) },
  { id: "reliability",  name: "Repair time and time between failures", group: "Stoppages and reliability", dateNote: "by month",     description: "MTTR and MTBF for each month.", download: makeDownloader("reliability", downloadReliability) },
  { id: "avail-by-cat", name: "Availability by equipment type", group: "Stoppages and reliability", dateNote: "by month",              description: "Availability and downtime hours for balers, forklifts and the rest, with a fleet total that matches the dashboard.", download: makeDownloader("avail-by-cat", downloadAvailabilityByCategory) },
  { id: "dt-by-cat",    name: "Downtime by equipment type",    group: "Stoppages and reliability", dateNote: "by month",                description: "Unplanned hours and stoppages for each equipment type.", download: makeDownloader("dt-by-cat", downloadDowntimeByCategory) },
  { id: "work-orders",  name: "Work orders",                   group: "Work and assets",           dateNote: "by issue date",           description: "Status, priority, type, hours and cost.", download: makeDownloader("work-orders", downloadWorkOrders) },
  { id: "issues",       name: "Issues",                        group: "Work and assets",           dateNote: "by reported date",        description: "Reported issues with severity, status and resolution.", download: makeDownloader("issues", downloadIssues) },
  { id: "pm-schedule",  name: "PM schedule",                   group: "Work and assets",           dateNote: "by service date",         description: "Preventive maintenance plans with last and next service.", download: makeDownloader("pm-schedule", downloadPMSchedule) },
  { id: "assets",       name: "Asset register",                group: "Work and assets",           dateNote: "as of today",             description: "Every asset with status, ownership and site.", download: makeDownloader("assets", downloadAssets) },
  { id: "invoices",     name: "Invoices",                      group: "Spend",                     dateNote: "by invoice date",         description: "Supplier, PO and work order links, type and status.", download: makeDownloader("invoices", downloadInvoices) },
  { id: "purchase-orders", name: "Purchase orders",            group: "Spend",                     dateNote: "by PO date",              description: "Supplier, cost centre and value.", download: makeDownloader("purchase-orders", downloadPurchaseOrders) },
  { id: "po-balances",  name: "PO balances",                   group: "Spend",                     dateNote: "by PO date",              description: "What each PO is worth, what's been invoiced and what's left.", download: makeDownloader("po-balances", downloadPOBalances) },
  { id: "budgets",      name: "Budgets",                       group: "Spend",                     dateNote: "by budget month",         description: "Budget entries by GL code and month.", download: makeDownloader("budgets", downloadBudgets) },
  { id: "budget-vs-actual", name: "Budget against spend by cost centre", group: "Spend",          dateNote: "by invoice date",         description: "Budget, spend and variance for each GL line by month. Shared lines are labelled.", download: makeDownloader("budget-vs-actual", downloadBudgetVsActual) },
]

const searchQuery = ref("")
const filteredReports = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return q ? reports.filter((r) => `${r.name} ${r.description} ${r.group}`.toLowerCase().includes(q)) : reports
})
const reportGroups = computed(() => {
  const groups = new Map<string, ReportDef[]>()
  for (const r of filteredReports.value) {
    if (!groups.has(r.group)) groups.set(r.group, [])
    groups.get(r.group)!.push(r)
  }
  return [...groups.entries()].map(([name, items]) => ({ name, items }))
})

const exportingAll = ref(false)
async function exportAll() {
  exportingAll.value = true
  try { for (const r of filteredReports.value) await r.download() }
  finally { exportingAll.value = false }
}

const assetSelectOptions = computed(() =>
  [...(allAssets.value ?? [])]
    .sort((a, b) => a.asset_id.localeCompare(b.asset_id))
    .map(a => ({
      label: `${a.asset_id}${a.alias ? ', ' + a.alias : ''} (${a.manufacturer})`,
      value: a.asset_id,
    }))
)

// ═══════════════════════════════════════════════════════════════
// Budget year
// ═══════════════════════════════════════════════════════════════
function fmtMoney(n: number) {
  if (Math.abs(n) >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`
  if (Math.abs(n) >= 1_000) return `$${(n / 1_000).toFixed(1)}k`
  return `$${n.toFixed(0)}`
}

// Financial year runs Apr–Mar; FY label is the calendar year it ends in (e.g. Apr'25–Mar'26 = FY26)
function dateToFY(dateStr: string): string {
  const d = new Date(dateStr)
  const fyEnd = d.getUTCMonth() >= 3 ? d.getUTCFullYear() + 1 : d.getUTCFullYear()
  return `FY${String(fyEnd).slice(-2)}`
}
function fyToRange(fy: string): { from: Date; to: Date } {
  const endYear = 2000 + Number(fy.replace("FY", ""))
  // UTC to match date-only strings ("2026-04-01" parses as UTC midnight)
  return { from: new Date(Date.UTC(endYear - 1, 3, 1)), to: new Date(Date.UTC(endYear, 2, 31, 23, 59, 59)) }
}

const currentFY = dateToFY(new Date().toISOString())
const selectedFY = ref(currentFY)

const fyOptions = computed(() => {
  const set = new Set<string>([currentFY])
  for (const b of budgets.value ?? []) if (b.financial_year) set.add(b.financial_year)
  for (const i of invoices.value ?? []) { const ds = invoiceDate(i); if (ds) set.add(dateToFY(ds)) }
  for (const p of purchaseOrders.value ?? []) if (p.po_date) set.add(dateToFY(p.po_date))
  return [...set].sort().reverse()
})

const selectedFYRange = computed(() => fyToRange(selectedFY.value))

// Location filter — Budget has no location of its own, so it's resolved via its cost centre's location.
const selectedSpendLocationId = ref<number | null>(null)

const spendLocationOptions = computed(() => [
  { label: "All sites", value: null as number | null },
  ...[...(locations.value ?? [])]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((l) => ({ label: l.name, value: l.location_id as number | null })),
])

const glCodeLocationMap = computed(() => {
  const m: Record<string, number> = {}
  for (const c of costCentres.value ?? []) if (c.gl_code && c.location_id != null) m[c.gl_code] = c.location_id
  return m
})

// With a location selected, the KPI cards and chart count only spend booked to that
// location's own GL codes. Spend the location booked to shared (-OPS) lines is
// reported separately as a note.
const isLocationGL = (gl: string | null | undefined) =>
  selectedSpendLocationId.value == null || (gl != null && glCodeLocationMap.value[gl] === selectedSpendLocationId.value)

const fyPOs = computed(() => {
  const { from, to } = selectedFYRange.value
  return (purchaseOrders.value ?? []).filter((p) => inRange(p.po_date, from, to))
})
const fyFilteredPOs = computed(() => fyPOs.value.filter((p) => isLocationGL(p.cost_centre_id)))
const fySharedPOs = computed(() =>
  selectedSpendLocationId.value == null ? [] :
  fyPOs.value.filter((p) => p.location_id === selectedSpendLocationId.value && p.cost_centre_id != null && sharedGLs.value.has(p.cost_centre_id)))

const fyInvoices = computed(() => {
  const { from, to } = selectedFYRange.value
  return (invoices.value ?? []).filter((i) => inRange(invoiceDate(i), from, to))
})
// By the invoice's own location — feeds the cost-centre panel and top suppliers
const fyFilteredInvoices = computed(() =>
  fyInvoices.value.filter((i) => selectedSpendLocationId.value == null || i.location_id === selectedSpendLocationId.value))
// By the location's GL codes — feeds the KPI cards and chart
const fyLocationGLInvoices = computed(() => fyInvoices.value.filter((i) => isLocationGL(invoiceGL(i))))
const fySharedInvoices = computed(() =>
  selectedSpendLocationId.value == null ? [] :
  fyFilteredInvoices.value.filter((i) => { const gl = invoiceGL(i); return gl != null && sharedGLs.value.has(gl) }))
const fyFilteredBudgets = computed(() => {
  const { from, to } = selectedFYRange.value
  return (budgets.value ?? [])
    .filter((b) => inRange(b.month, from, to))
    .filter((b) => selectedSpendLocationId.value == null || (b.gl_code != null && glCodeLocationMap.value[b.gl_code] === selectedSpendLocationId.value))
})

const periodPOValue      = computed(() => fyFilteredPOs.value.reduce((s, p) => s + p.subtotal, 0))
const periodInvoiceValue = computed(() => fyLocationGLInvoices.value.reduce((s, i) => s + i.subtotal, 0))
const sharedPOValue      = computed(() => fySharedPOs.value.reduce((s, p) => s + p.subtotal, 0))
const sharedInvoiceValue = computed(() => fySharedInvoices.value.reduce((s, i) => s + i.subtotal, 0))
const periodBudgetTotal  = computed(() => fyFilteredBudgets.value.reduce((s, b) => s + b.amount, 0))
const periodVariance     = computed(() => periodBudgetTotal.value - periodInvoiceValue.value)
const periodUtilizationPct = computed(() => periodBudgetTotal.value ? (periodInvoiceValue.value / periodBudgetTotal.value) * 100 : null)

// Monthly buckets for the selected FY (Apr–Mar)
const spendChartMonths = computed(() => {
  const { from } = selectedFYRange.value
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(from.getUTCFullYear(), from.getUTCMonth() + i, 1)
    return { year: d.getFullYear(), month: d.getMonth(), label: d.toLocaleString("default", { month: "short", year: "2-digit" }) }
  })
})

const spendSeries = computed(() => [
  {
    name: "Budget",
    data: spendChartMonths.value.map(({ year, month }) =>
      (budgets.value ?? [])
        .filter((b) => selectedSpendLocationId.value == null || (b.gl_code != null && glCodeLocationMap.value[b.gl_code] === selectedSpendLocationId.value))
        .filter((b) => { const d = new Date(b.month); return d.getUTCFullYear() === year && d.getUTCMonth() === month })
        .reduce((s, b) => s + b.amount, 0)
    ),
  },
  {
    name: "Invoiced",
    // Months that haven't happened yet are left blank, not drawn as $0.
    data: spendChartMonths.value.map(({ year, month }) =>
      new Date(year, month, 1) > today ? null : (invoices.value ?? [])
        .filter((i) => isLocationGL(invoiceGL(i)))
        .filter((i) => { const ds = invoiceDate(i); if (!ds) return false; const d = new Date(ds); return d.getUTCFullYear() === year && d.getUTCMonth() === month })
        .reduce((s, i) => s + i.subtotal, 0)
    ),
  },
])

const spendChartOptions = computed(() => ({
  chart: { type: "line", height: 220, toolbar: { show: false }, zoom: { enabled: false }, fontFamily: "inherit", animations: { enabled: false }, background: "transparent" },
  theme: chartTheme.value,
  stroke: { width: [2, 2], curve: "straight", dashArray: [5, 0] },
  markers: { size: 0, hover: { size: 4 } },
  xaxis: { categories: spendChartMonths.value.map((m) => m.label), labels: { style: { fontSize: "11px", colors: ink2.value } }, axisBorder: { color: rule.value }, axisTicks: { show: false } },
  yaxis: { tickAmount: 4, labels: { style: { fontSize: "11px", colors: ink2.value }, formatter: (v: number) => v >= 1_000_000 ? `$${(v / 1_000_000).toFixed(1)}M` : v >= 1_000 ? `$${(v / 1_000).toFixed(0)}k` : `$${v.toFixed(0)}` }, min: 0 },
  grid: { borderColor: rule.value, strokeDashArray: 0, xaxis: { lines: { show: false } }, padding: { left: 2, right: 8 } },
  colors: [ink2.value, plan.value],
  legend: { show: false },
  dataLabels: { enabled: false },
  tooltip: { shared: true, y: { formatter: (v: number | null) => (v == null ? "—" : `$${Math.round(v).toLocaleString()}`) } },
}))

// Cost-centre budget vs actual. An invoice's budget line is its own cost_centre_id
// if set, falling back to invoice → PO → cost centre for older invoices that only
// have a PO link.
const poCostCentreMap = computed(() => {
  const m: Record<string, string> = {}
  for (const p of purchaseOrders.value ?? []) if (p.cost_centre_id) m[p.po_no] = p.cost_centre_id
  return m
})
const invoiceGL = (i: Invoice) => i.cost_centre_id ?? (i.po_no ? poCostCentreMap.value[i.po_no] : undefined)

// GL codes with no location (the "-OPS" lines) are shared across locations, so a
// location filter keeps their full budget rather than dropping it.
const sharedGLs = computed(() => new Set((costCentres.value ?? []).filter((c) => c.gl_code && c.location_id == null).map((c) => c.gl_code!)))
const budgetMatchesLocation = (b: Budget, locationId: number | null) =>
  locationId == null || (b.gl_code != null && (glCodeLocationMap.value[b.gl_code] === locationId || sharedGLs.value.has(b.gl_code)))

const costCentreBreakdown = computed(() => {
  const { from, to } = selectedFYRange.value
  const budgetByGL: Record<string, number> = {}
  for (const b of budgets.value ?? []) {
    if (!b.gl_code || !inRange(b.month, from, to) || !budgetMatchesLocation(b, selectedSpendLocationId.value)) continue
    budgetByGL[b.gl_code] = (budgetByGL[b.gl_code] ?? 0) + b.amount
  }

  const actualByGL: Record<string, number> = {}
  for (const i of fyFilteredInvoices.value) {
    const gl = invoiceGL(i)
    if (!gl) continue
    actualByGL[gl] = (actualByGL[gl] ?? 0) + i.subtotal
  }

  const glCodes = new Set([...Object.keys(budgetByGL), ...Object.keys(actualByGL)])
  const ccMap: Record<string, string> = {}
  for (const c of costCentres.value ?? []) if (c.gl_code) ccMap[c.gl_code] = c.description ?? c.gl_code

  return [...glCodes]
    .map((gl) => {
      const budget = budgetByGL[gl] ?? 0
      const actual = actualByGL[gl] ?? 0
      return {
        gl_code: gl,
        description: ccMap[gl] ?? gl,
        shared: sharedGLs.value.has(gl),
        budget,
        actual,
        variance: budget - actual,
        pctUsed: budget ? (actual / budget) * 100 : null,
      }
    })
    .sort((a, b) => b.actual - a.actual)
})

// Budget vs actual per GL line per month, with a Total row after each line and a
// "(No GL code)" row so the grand total reconciles with invoice spend.
function buildBudgetVsActualRows(from: Date | null, to: Date, locationId: number | null) {
  const locName: Record<number, string> = {}
  for (const l of locations.value ?? []) if (l.location_id != null) locName[l.location_id] = l.name
  const ccMap: Record<string, string> = {}
  for (const c of costCentres.value ?? []) if (c.gl_code) ccMap[c.gl_code] = c.description ?? ""

  type Cell = { budget: number; actual: number; count: number }
  const byGL: Record<string, Record<string, Cell>> = {}
  const cell = (gl: string, month: string) => ((byGL[gl] ??= {})[month] ??= { budget: 0, actual: 0, count: 0 })

  for (const b of budgets.value ?? []) {
    if (!b.gl_code || !b.month || (from && !inRange(b.month, from, to)) || !budgetMatchesLocation(b, locationId)) continue
    cell(b.gl_code, b.month.slice(0, 7)).budget += b.amount
  }
  for (const i of invoices.value ?? []) {
    const ds = invoiceDate(i)
    if (!ds || !inRange(ds, from, to) || (locationId != null && i.location_id !== locationId)) continue
    const c = cell(invoiceGL(i) ?? "", ds.slice(0, 7))
    c.actual += i.subtotal
    c.count++
  }

  const line = (month: string, gl: string, c: Cell) => {
    const lineLoc = !gl ? "" : sharedGLs.value.has(gl) ? "Shared" : (locName[glCodeLocationMap.value[gl]] ?? "")
    return [
      month, gl || "(No GL code)", gl ? (ccMap[gl] ?? "") : "", lineLoc,
      c.budget.toFixed(2), c.actual.toFixed(2), (c.budget - c.actual).toFixed(2),
      c.budget ? ((c.actual / c.budget) * 100).toFixed(1) + "%" : "—", c.count,
    ]
  }

  const rows: (string | number)[][] = []
  const glCodes = Object.keys(byGL).sort((a, b) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b)))
  for (const gl of glCodes) {
    const total: Cell = { budget: 0, actual: 0, count: 0 }
    for (const month of Object.keys(byGL[gl]).sort()) {
      const c = byGL[gl][month]
      rows.push(line(month, gl, c))
      total.budget += c.budget; total.actual += c.actual; total.count += c.count
    }
    rows.push(line("Total", gl, total))
  }
  return rows
}
const budgetVsActualHeaders = ["Month", "GL Code", "Cost Centre", "Line Location", "Budget", "Actual", "Variance", "% Used", "Invoices"]

function downloadBudgetVsActualFY() {
  const { from, to } = selectedFYRange.value
  const loc = selectedSpendLocationId.value
  const suffix = loc != null ? `-${(locations.value ?? []).find((l) => l.location_id === loc)?.name ?? loc}` : ""
  triggerDownload(`budget-vs-actual-${selectedFY.value}${suffix}.csv`, toCSV(budgetVsActualHeaders, buildBudgetVsActualRows(from, to, loc)))
}

// Top suppliers by invoice spend (selected FY)
const supplierMap = computed(() => {
  const m: Record<number, string> = {}
  for (const s of suppliers.value ?? []) if (s.supplier_id != null) m[s.supplier_id] = s.name
  return m
})

const topSuppliersBySpend = computed(() => {
  const spend: Record<number, { total: number; count: number }> = {}
  for (const i of fyFilteredInvoices.value) {
    if (i.supplier_id == null) continue
    if (!spend[i.supplier_id]) spend[i.supplier_id] = { total: 0, count: 0 }
    spend[i.supplier_id].total += i.subtotal
    spend[i.supplier_id].count++
  }
  const total = Object.values(spend).reduce((s, v) => s + v.total, 0)
  return Object.entries(spend)
    .map(([id, { total: t, count }]) => ({
      id: Number(id),
      name: supplierMap.value[Number(id)] ?? `Supplier ${id}`,
      total: t,
      count,
      pct: total > 0 ? +((t / total) * 100).toFixed(1) : 0,
    }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 8)
})


const budgetHeadline = computed(() => {
  const pct = periodUtilizationPct.value
  const where = selectedSpendLocationId.value == null ? "" : ` at ${(locations.value ?? []).find((l) => l.location_id === selectedSpendLocationId.value)?.name ?? ""}`
  if (pct == null) return `No budget recorded for ${selectedFY.value}${where}.`
  const { from, to } = selectedFYRange.value
  const now = new Date()
  if (now > to) return `${selectedFY.value}${where} closed with ${Math.round(pct)}% of the budget spent.`
  if (now < from) return `${selectedFY.value}${where} hasn't started; ${Math.round(pct)}% of the budget is committed.`
  const monthsIn = Math.min(12, Math.max(1, (now.getFullYear() - from.getUTCFullYear()) * 12 + now.getMonth() - from.getUTCMonth() + 1))
  return `${selectedFY.value}${where} is ${monthsIn} ${plural(monthsIn, "month", "months")} in and ${Math.round(pct)}% of the budget is spent.`
})

const budgetSubline = computed(() => {
  const parts = [`${fmtMoney(periodInvoiceValue.value)} invoiced against ${fmtMoney(periodBudgetTotal.value)} budgeted, and ${fyFilteredPOs.value.length} purchase ${plural(fyFilteredPOs.value.length, "order", "orders")} worth ${fmtMoney(periodPOValue.value)}.`]
  const lines = costCentreBreakdown.value.filter((c) => c.budget > 0 && c.pctUsed != null)
  const over = lines.filter((c) => c.variance < 0).sort((a, b) => a.variance - b.variance)
  if (over.length) parts.push(`${over.length === 1 ? `${over[0].gl_code} is` : `${over.length} lines are`} over budget${over.length === 1 ? ` by ${fmtMoney(-over[0].variance)}` : `, ${over[0].gl_code} by the most`}.`)
  else if (lines.length) {
    const top = [...lines].sort((a, b) => (b.pctUsed ?? 0) - (a.pctUsed ?? 0))[0]
    parts.push(`${top.gl_code} is closest to its budget, at ${Math.round(top.pctUsed ?? 0)}%.`)
  }
  if (selectedSpendLocationId.value != null && (sharedInvoiceValue.value || sharedPOValue.value))
    parts.push(`This site also booked ${fmtMoney(sharedInvoiceValue.value)} to shared lines, which isn't counted here.`)
  return parts.join(" ")
})
const budgetOver = computed(() => (periodUtilizationPct.value ?? 0) > 100)

// ═══════════════════════════════════════════════════════════════
// Custom report builder
// ═══════════════════════════════════════════════════════════════
interface BuilderFilterRow {
  id: number
  field: string | null
  op: ReportFilterOp | null
  value: any
  dateFrom: string
  dateTo: string
  nullOp: "is_null" | "is_not_null" | null
}

const builderSource = ref<string | null>(null)
const builderFields = ref<string[]>([])
const builderFilters = ref<BuilderFilterRow[]>([])
const builderLoading = ref(false)
const builderError = ref<string | null>(null)
const builderResults = ref<CustomReportResponse | null>(null)
const builderPanelCollapsed = ref(false)

const sourceOptions = computed(() => (reportMetadata.value?.sources ?? []).map((s) => ({ label: s.label, value: s.name })))
const selectedSourceMeta = computed(() => reportMetadata.value?.sources.find((s) => s.name === builderSource.value) ?? null)
const filterableFields = computed(() => (selectedSourceMeta.value?.fields ?? []).filter((f) => f.allowed_ops.length > 0))
const filterableFieldOptions = computed(() => filterableFields.value.map((f) => ({ label: f.label, value: f.name })))
const fieldMetaByName = computed(() => {
  const map: Record<string, ReportFieldMeta> = {}
  for (const f of selectedSourceMeta.value?.fields ?? []) map[f.name] = f
  return map
})

const causeIdOptions = computed(() =>
  [...(downtimeCauses.value ?? [])].sort((a, b) => a.name.localeCompare(b.name))
    .map((c) => ({ label: c.name, value: c.cause_id }))
)
const causeNameOptions = computed(() =>
  [...(downtimeCauses.value ?? [])].sort((a, b) => a.name.localeCompare(b.name))
    .map((c) => ({ label: c.name, value: c.name }))
)
const supplierSelectOptions = computed(() =>
  [...(suppliers.value ?? [])].sort((a, b) => a.name.localeCompare(b.name))
    .map((s) => ({ label: s.name, value: s.name }))
)

const opLabels: Record<ReportFilterOp, string> = { eq: "is", in: "is one of", gte: "≥", lte: "≤", contains_any: "contains any of", contains_all: "contains all of", is_null: "is null", is_not_null: "is not null" }
const LIST_VALUE_OPS: ReportFilterOp[] = ["in", "contains_any", "contains_all"]
const NO_VALUE_OPS: ReportFilterOp[] = ["is_null", "is_not_null"]
const nullOpItems: { label: string, value: "is_null" | "is_not_null" | null }[] = [
  { label: "Has a value", value: null },
  { label: "Is null", value: "is_null" },
  { label: "Is not null", value: "is_not_null" },
]
function opOptions(fmeta: ReportFieldMeta) {
  return fmeta.allowed_ops.filter((op) => !NO_VALUE_OPS.includes(op)).map((op) => ({ label: opLabels[op], value: op }))
}
function fieldSupportsNullCheck(fieldName: string | null) {
  if (!fieldName) return false
  return fieldMetaByName.value[fieldName]?.allowed_ops.includes("is_null") ?? false
}

watch(builderSource, () => {
  builderFields.value = []
  builderFilters.value = []
  builderResults.value = null
  builderError.value = null
  builderPanelCollapsed.value = false
})

function toggleBuilderField(name: string, checked: boolean) {
  if (checked) {
    if (!builderFields.value.includes(name)) builderFields.value.push(name)
  } else {
    builderFields.value = builderFields.value.filter((f) => f !== name)
  }
}

function addFilterRow() {
  builderFilters.value.push({ id: Date.now() + Math.random(), field: null, op: null, value: null, dateFrom: "", dateTo: "", nullOp: null })
}
function removeFilterRow(id: number) {
  builderFilters.value = builderFilters.value.filter((r) => r.id !== id)
}

function onFilterFieldChange(row: BuilderFilterRow) {
  row.value = null
  row.dateFrom = ""
  row.dateTo = ""
  row.nullOp = null
  const fmeta = row.field ? fieldMetaByName.value[row.field] : null
  if (!fmeta) { row.op = null; return }
  if (fmeta.type === "date" || fmeta.type === "datetime") { row.op = null; return }
  if (fmeta.type === "boolean") { row.op = "eq"; row.value = true; return }
  const isSelectDriven = fmeta.type === "enum" || ["asset_id", "cause_id", "cause_name", "supplier_name"].includes(row.field!)
  if (isSelectDriven) {
    row.op = fmeta.allowed_ops.includes("in") ? "in" : "eq"
    row.value = []
    return
  }
  row.op = fmeta.allowed_ops[0] ?? null
}

function buildBuilderFilters(): ReportFilter[] {
  const out: ReportFilter[] = []
  for (const row of builderFilters.value) {
    if (!row.field) continue
    const fmeta = fieldMetaByName.value[row.field]
    if (!fmeta) continue
    if (row.nullOp) {
      out.push({ field: row.field, op: row.nullOp, value: null })
      continue
    }
    if (fmeta.type === "date" || fmeta.type === "datetime") {
      if (row.dateFrom) out.push({ field: row.field, op: "gte", value: row.dateFrom })
      if (row.dateTo) out.push({ field: row.field, op: "lte", value: row.dateTo })
      continue
    }
    if (!row.op) continue
    if (LIST_VALUE_OPS.includes(row.op)) {
      const arr = Array.isArray(row.value) ? row.value : (typeof row.value === "string" ? row.value.split(",").map((v) => v.trim()).filter(Boolean) : [])
      if (arr.length) out.push({ field: row.field, op: row.op, value: arr })
    } else if (row.value !== null && row.value !== "" && row.value !== undefined) {
      out.push({ field: row.field, op: row.op, value: row.value })
    }
  }
  return out
}

async function runBuilderReport() {
  if (!builderSource.value || builderFields.value.length === 0) return
  builderLoading.value = true
  builderError.value = null
  builderResults.value = null
  try {
    builderResults.value = await runBuilderQuery({
      data_source: builderSource.value,
      fields: [...builderFields.value],
      filters: buildBuilderFilters(),
      limit: 1000,
    })
    builderPanelCollapsed.value = true
  } catch (e: any) {
    builderError.value = e?.data?.detail ?? e?.message ?? "Failed to run report"
  } finally {
    builderLoading.value = false
  }
}

function builderColumnLabel(name: string) {
  return fieldMetaByName.value[name]?.label ?? name
}
const builderTableColumns = computed(() => (builderResults.value?.columns ?? []).map((c) => ({ accessorKey: c, header: builderColumnLabel(c) })))

function formatBuilderCell(v: unknown): string | number | boolean {
  if (v === null || v === undefined) return ""
  if (typeof v === "boolean") return v ? "Yes" : "No"
  if (typeof v === "string" || typeof v === "number") return v
  return String(v)
}

function downloadBuilderCsv() {
  if (!builderResults.value) return
  const cols = builderResults.value.columns
  const headers = cols.map(builderColumnLabel)
  const rows = builderResults.value.rows.map((r) => cols.map((c) => formatBuilderCell(r[c])))
  triggerDownload(`custom-report-${slugDate(new Date())}.csv`, toCSV(headers, rows))
}
</script>

<template>
  <div class="space-y-6">

    <!-- ── Tabs and the controls for the tab on screen ─────────── -->
    <div class="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-rule">
      <nav class="-mb-px flex gap-6" role="tablist" aria-label="Report views">
        <button
          v-for="t in tabs"
          :key="t.value"
          type="button"
          role="tab"
          :aria-selected="activeReportTab === t.value"
          class="border-b-2 pb-2.5 pt-1 text-[15px] transition-colors"
          :class="activeReportTab === t.value ? 'border-ink font-medium text-ink' : 'border-transparent text-ink-2 hover:text-ink'"
          @click="activeReportTab = t.value"
        >{{ t.label }}</button>
      </nav>
      <div class="flex w-full flex-wrap items-center gap-2 pb-2.5 sm:w-auto">
        <template v-if="activeReportTab === 'review'">
          <USelect v-model="reviewMonth" :items="reviewMonthOptions" aria-label="Month" class="w-40" />
          <USelect v-model="reviewSite" :items="siteOptions" aria-label="Site" class="w-40" />
        </template>
        <template v-else-if="activeReportTab === 'budget'">
          <USelect v-model="selectedFY" :items="fyOptions" aria-label="Financial year" class="w-24" />
          <USelect v-model="selectedSpendLocationId" :items="spendLocationOptions" aria-label="Site" class="w-40" />
        </template>
        <template v-else>
          <USelect v-model="selectedDays" :items="timelineOptions" aria-label="Date range" class="w-36" />
        </template>
        <UButton color="neutral" variant="outline" leading-icon="i-heroicons-document-text" :loading="generatingReport" @click="openWeeklyReport">Weekly report</UButton>
      </div>
    </div>
    <p v-if="downloadError" class="text-sm text-down">{{ downloadError }}</p>
    <p v-if="reportError" class="text-sm text-down">The weekly report couldn't be opened: {{ reportError }}. Try again.</p>

    <!-- ═══════════════════════════════════════════════════════════ -->
    <!-- Month review                                                -->
    <!-- ═══════════════════════════════════════════════════════════ -->
    <section v-if="activeReportTab === 'review'" class="space-y-9">
      <div class="max-w-3xl">
        <h1 class="font-display text-[26px] font-semibold leading-tight text-ink sm:text-[30px]">{{ reviewHeadline }}</h1>
        <p v-if="reviewSubline" class="mt-2 text-[15px] leading-relaxed text-ink-2">
          {{ reviewSubline }}
          <span v-if="availabilityBelowTarget" class="text-down">Below target.</span>
        </p>
      </div>

      <div v-if="review.total > 0" class="grid gap-x-10 gap-y-8 md:grid-cols-3">
        <!-- Which machines -->
        <div>
          <h2 class="mb-3 text-sm text-ink-2">Which machines</h2>
          <ul class="space-y-2">
            <li v-for="row in review.machines" :key="row.key">
              <component
                :is="row.assetId ? 'button' : 'div'"
                :type="row.assetId ? 'button' : undefined"
                class="grid w-full grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)_3rem] items-center gap-2 text-left text-sm"
                @click="openAsset(row.assetId)"
              >
                <span class="truncate" :class="row.assetId ? 'text-ink underline decoration-rule underline-offset-4 hover:decoration-ink' : 'text-ink-2'">{{ row.label }}</span>
                <span class="block"><span class="block h-2.5 rounded-[2px]" :class="barTone[row.tone]" :style="{ width: barWidth(review.machines, row.hours) }" /></span>
                <span class="text-right tabular-nums">{{ hrs(row.hours) }} h</span>
              </component>
            </li>
          </ul>
          <button type="button" class="mt-4 text-[13px] text-ink-2 underline decoration-rule underline-offset-4 hover:text-ink" @click="downloadForMonth('baler-downtime-detail')">
            {{ downloading === 'baler-downtime-detail' ? 'Preparing…' : 'Baler downtime detail, CSV' }}
          </button>
        </div>

        <!-- Why they stopped -->
        <div>
          <h2 class="mb-3 text-sm text-ink-2">Why they stopped</h2>
          <ul class="space-y-2">
            <li v-for="row in review.causes" :key="row.key" class="grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)_3rem] items-center gap-2 text-sm">
              <span class="truncate" :class="row.tone === 'attn' ? 'text-attn-ink' : row.tone === 'muted' ? 'text-ink-2' : 'text-ink'">{{ row.label }}</span>
              <span class="block"><span class="block h-2.5 rounded-[2px]" :class="barTone[row.tone]" :style="{ width: barWidth(review.causes, row.hours) }" /></span>
              <span class="text-right tabular-nums">{{ hrs(row.hours) }} h</span>
            </li>
          </ul>
          <button type="button" class="mt-4 text-[13px] text-ink-2 underline decoration-rule underline-offset-4 hover:text-ink" @click="downloadForMonth('failure-drv')">
            {{ downloading === 'failure-drv' ? 'Preparing…' : 'Failure drivers, CSV' }}
          </button>
        </div>

        <!-- Repair or waiting -->
        <div>
          <h2 class="mb-3 text-sm text-ink-2">Repair or waiting</h2>
          <div class="flex h-5 overflow-hidden rounded-[2px]" role="img" :aria-label="`Repairing ${hrs(review.repair)} hours, waiting ${hrs(review.waiting)} hours`">
            <span class="bg-ink-2" :style="{ width: `${(review.repair / review.total) * 100}%` }" />
            <span class="bg-attn" :style="{ width: `${(review.waiting / review.total) * 100}%` }" />
          </div>
          <p class="mt-3 text-sm leading-relaxed">
            <span class="mr-1.5 inline-block h-2.5 w-2.5 rounded-[2px] bg-ink-2 align-[-1px]" />Repairing {{ hrs(review.repair) }} h<br>
            <template v-if="review.waiting >= 0.05">
              <span class="mr-1.5 inline-block h-2.5 w-2.5 rounded-[2px] bg-attn align-[-1px]" />Waiting {{ hrs(review.waiting) }} h<template v-if="review.topReason">, mostly {{ review.topReason.toLowerCase() }}</template>
            </template>
            <span v-else class="text-ink-2">No delays were recorded, so all of it counts as repair time.</span>
          </p>
          <button type="button" class="mt-4 text-[13px] text-ink-2 underline decoration-rule underline-offset-4 hover:text-ink" @click="downloadForMonth('delay-factors')">
            {{ downloading === 'delay-factors' ? 'Preparing…' : 'Delay factors, CSV' }}
          </button>
        </div>
      </div>
      <p v-else class="text-[15px] text-ink-2">Planned stops aren't counted here. They're in the downtime log.</p>

      <!-- Last 12 months -->
      <div class="rounded-md bg-panel px-4 pb-4 pt-4 sm:px-5">
        <div class="mb-4 flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          <div>
            <h2 class="font-display text-lg font-semibold leading-tight">Unplanned hours, last 12 months<template v-if="reviewSite != null">, {{ siteName }}</template></h2>
            <p class="text-[13px] text-ink-2">Click a month to review it</p>
          </div>
          <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-2">
            <span class="flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-[2px] bg-ink-2/60" />Above average</span>
            <span class="flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-[2px] bg-ink-2/25" />Below</span>
            <span class="flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-[2px] bg-down" />{{ monthName(reviewMonth) }}</span>
          </div>
        </div>
        <div class="relative flex h-44 items-end gap-1 border-b border-rule sm:gap-2">
          <!-- 12-month average -->
          <div
            class="pointer-events-none absolute inset-x-0 z-10 border-t-[1.5px] border-dashed border-ink-2"
            :style="{ bottom: trendBarHeight(trendAvg) }"
            aria-hidden="true"
          >
            <span class="absolute -top-[1.2rem] right-0 bg-panel pl-1.5 text-xs text-ink">Average {{ hrs(trendAvg) }} h</span>
          </div>
          <button
            v-for="(t, i) in trend"
            :key="t.key"
            type="button"
            class="group flex h-full min-w-0 flex-1 cursor-pointer flex-col items-center justify-end"
            :aria-label="`${monthName(t.key)}: ${hrs(t.hours)} hours, ${t.stops} ${plural(t.stops, 'stoppage', 'stoppages')}`"
            :aria-pressed="t.key === reviewMonth"
            :title="`${monthName(t.key)}: ${hrs(t.hours)} h, ${t.stops} ${plural(t.stops, 'stoppage', 'stoppages')}`"
            @click="reviewMonth = t.key"
          >
            <span class="relative z-20 mb-1 bg-panel px-0.5 text-[11px] tabular-nums sm:text-xs" :class="t.key === reviewMonth ? 'font-semibold text-down' : 'text-ink-2'">{{ hrs(t.hours) }}</span>
            <span
              class="trend-bar block w-full rounded-t-[3px] transition-colors"
              :class="trendBarClass(t)"
              :style="{ height: trendBarHeight(t.hours), animationDelay: `${i * 40}ms` }"
            />
          </button>
        </div>
        <div class="mt-1.5 flex gap-1 sm:gap-2">
          <span v-for="t in trend" :key="t.key" class="flex-1 text-center text-[11px] sm:text-xs" :class="t.key === reviewMonth ? 'font-semibold text-ink' : 'text-ink-2'">{{ monthShort(t.key) }}</span>
        </div>
        <div class="mt-0.5 flex gap-1 sm:gap-2" aria-hidden="true">
          <span v-for="t in trend" :key="t.key" class="flex-1 text-center text-[11px] tabular-nums text-ink-2">
            {{ t.stops }}<span class="hidden lg:inline">{{ ` ${plural(t.stops, "stop", "stops")}` }}</span>
          </span>
        </div>
        <p class="mt-3 max-w-3xl text-sm text-ink-2">{{ trendSentence }}<span class="lg:hidden"> The small numbers under the months are stoppages.</span></p>
      </div>

      <!-- The data behind it -->
      <div>
        <h2 class="mb-1 text-sm text-ink-2">The data behind {{ monthName(reviewMonth) }}<template v-if="reviewSite != null">, for all sites</template></h2>
        <div
          v-for="id in ['downtime', 'work-orders', 'bales-lost']"
          :key="id"
          class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 border-t border-rule py-3"
        >
          <p class="text-sm"><span class="font-medium">{{ reports.find((r) => r.id === id)?.name }}</span> <span class="text-ink-2">{{ reports.find((r) => r.id === id)?.description }}</span></p>
          <UButton size="sm" color="neutral" variant="outline" leading-icon="i-heroicons-arrow-down-tray" :loading="downloading === id" @click="downloadForMonth(id)">CSV</UButton>
        </div>
        <div class="border-t border-rule pt-3">
          <button type="button" class="text-sm text-ink-2 underline decoration-rule underline-offset-4 hover:text-ink" @click="activeReportTab = 'downloads'">
            All {{ reports.length }} downloads and the report builder
          </button>
        </div>
      </div>
    </section>

    <!-- ═══════════════════════════════════════════════════════════ -->
    <!-- Budget year                                                 -->
    <!-- ═══════════════════════════════════════════════════════════ -->
    <section v-else-if="activeReportTab === 'budget'" class="space-y-8">
      <div class="max-w-3xl">
        <h1 class="font-display text-[26px] font-semibold leading-tight sm:text-[30px]" :class="budgetOver ? 'text-down' : 'text-ink'">{{ budgetHeadline }}</h1>
        <p class="mt-2 text-[15px] leading-relaxed text-ink-2">{{ budgetSubline }}</p>
      </div>

      <div class="rounded-md border border-rule bg-panel">
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-5 py-3">
          <h2 class="text-sm font-medium">Spend by month, {{ spendChartMonths[0]?.label }} to {{ spendChartMonths[spendChartMonths.length - 1]?.label }}</h2>
          <div class="flex items-center gap-4 text-xs text-ink-2">
            <span class="flex items-center gap-1.5"><span class="inline-block w-4 border-t-2 border-dashed border-ink-2" />Budget</span>
            <span class="flex items-center gap-1.5"><span class="inline-block h-0.5 w-4 bg-plan" />Invoiced</span>
          </div>
        </div>
        <div class="px-3 py-4">
          <ClientOnly>
            <apexchart type="line" height="220" :options="spendChartOptions" :series="spendSeries" />
            <template #fallback>
              <div class="h-[220px]" />
            </template>
          </ClientOnly>
        </div>
      </div>

      <div class="grid grid-cols-1 gap-x-10 gap-y-8 lg:grid-cols-3">
        <div class="lg:col-span-2">
          <div class="mb-1 flex items-end justify-between gap-3">
            <div>
              <h2 class="text-sm font-medium">By cost centre</h2>
              <p class="text-xs text-ink-2">Invoices are matched to a GL code directly, or through their PO.<template v-if="selectedSpendLocationId != null"> Shared lines show their full budget.</template></p>
            </div>
            <UButton size="xs" color="neutral" variant="ghost" leading-icon="i-heroicons-arrow-down-tray" @click="downloadBudgetVsActualFY">CSV</UButton>
          </div>
          <p v-if="costCentreBreakdown.length === 0" class="border-t border-rule py-6 text-sm text-ink-2">No budget or cost-centre spend recorded in {{ selectedFY }}.</p>
          <div v-for="cc in costCentreBreakdown" v-else :key="cc.gl_code" class="border-t border-rule py-3">
            <div class="flex items-baseline justify-between gap-4">
              <div class="min-w-0">
                <p class="text-sm font-medium">{{ cc.gl_code }}<span v-if="cc.shared" class="ml-2 text-xs font-normal text-ink-2">shared</span></p>
                <p class="truncate text-xs text-ink-2">{{ cc.description }}</p>
              </div>
              <div class="shrink-0 text-right text-sm tabular-nums">
                <p>{{ fmtMoney(cc.actual) }} <span class="text-ink-2">of {{ fmtMoney(cc.budget) }}</span></p>
                <p class="text-xs" :class="cc.variance < 0 ? 'text-down' : 'text-ink-2'">{{ cc.variance < 0 ? `${fmtMoney(-cc.variance)} over` : `${fmtMoney(cc.variance)} left` }}</p>
              </div>
            </div>
            <div class="mt-2 h-1.5 overflow-hidden rounded-[2px] bg-rule/60">
              <div
                class="h-full"
                :class="cc.pctUsed == null ? 'bg-down' : cc.pctUsed > 100 ? 'bg-down' : cc.pctUsed > 85 ? 'bg-attn' : 'bg-plan'"
                :style="{ width: `${cc.pctUsed == null ? 100 : Math.min(cc.pctUsed, 100)}%` }"
              />
            </div>
          </div>
        </div>

        <div>
          <h2 class="text-sm font-medium">Where the money went</h2>
          <p class="mb-1 text-xs text-ink-2">Suppliers by invoiced value, {{ selectedFY }}</p>
          <p v-if="topSuppliersBySpend.length === 0" class="border-t border-rule py-6 text-sm text-ink-2">No invoices recorded in {{ selectedFY }}.</p>
          <div v-for="(s, i) in topSuppliersBySpend" v-else :key="s.id" class="grid grid-cols-[1.25rem_minmax(0,1fr)_auto] gap-x-2 border-t border-rule py-2.5">
            <span class="pt-px text-xs tabular-nums text-ink-2">{{ i + 1 }}</span>
            <div class="min-w-0">
              <p class="truncate text-sm">{{ s.name }}</p>
              <div class="mt-1 h-1.5 rounded-[2px] bg-ink-2/40" :style="{ width: `${Math.max(2, s.pct)}%` }" />
              <p class="mt-1 text-xs text-ink-2">{{ s.count }} {{ plural(s.count, 'invoice', 'invoices') }}</p>
            </div>
            <div class="text-right text-sm tabular-nums">
              <p>{{ fmtMoney(s.total) }}</p>
              <p class="text-xs text-ink-2">{{ s.pct }}%</p>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ═══════════════════════════════════════════════════════════ -->
    <!-- Downloads                                                   -->
    <!-- ═══════════════════════════════════════════════════════════ -->
    <section v-else class="space-y-10">
      <div>
        <div class="mb-4 flex flex-wrap items-center gap-3">
          <UInput v-model="searchQuery" icon="i-heroicons-magnifying-glass" placeholder="Search downloads" class="w-full sm:w-72" />
          <UButton color="neutral" variant="outline" leading-icon="i-heroicons-arrow-down-tray" :loading="exportingAll" @click="exportAll">
            Download {{ searchQuery ? `these ${filteredReports.length}` : `all ${reports.length}` }}
          </UButton>
        </div>
        <p v-if="!filteredReports.length" class="text-sm text-ink-2">No downloads match “{{ searchQuery }}”.</p>
        <div v-for="g in reportGroups" :key="g.name" class="mb-8">
          <h2 class="mb-1 text-sm text-ink-2">{{ g.name }}</h2>
          <div v-for="r in g.items" :key="r.id" class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 border-t border-rule py-3">
            <div class="min-w-0">
              <p class="text-sm font-medium">{{ r.name }}</p>
              <p class="text-sm text-ink-2">{{ r.description }} <span class="whitespace-nowrap text-xs">Filtered {{ r.dateNote }}.</span></p>
            </div>
            <UButton size="sm" color="neutral" variant="outline" leading-icon="i-heroicons-arrow-down-tray" :loading="downloading === r.id" @click="r.download">CSV</UButton>
          </div>
        </div>
      </div>

      <div class="space-y-5">
        <div>
          <h2 class="font-display text-xl font-semibold">Build your own report</h2>
          <p class="text-sm text-ink-2">Pick what to report on, the columns you want and any filters, then run it.</p>
        </div>

        <!-- ── Builder panel ────────────────────────────────────── -->
        <div class="rounded-md border border-rule bg-panel p-5">
          <div class="flex items-center justify-between gap-3" :class="builderPanelCollapsed ? '' : 'mb-4'">
            <div class="flex flex-wrap items-center gap-1.5 text-sm">
              <span class="font-medium text-ink">Report</span>
              <span v-if="builderPanelCollapsed && selectedSourceMeta" class="text-ink-2">on {{ selectedSourceMeta.label.toLowerCase() }}, {{ builderFields.length }} {{ builderFields.length === 1 ? 'column' : 'columns' }}, {{ builderFilters.length }} {{ builderFilters.length === 1 ? 'filter' : 'filters' }}</span>
            </div>
            <UButton
              v-if="selectedSourceMeta"
              size="xs" variant="ghost" color="neutral"
              :icon="builderPanelCollapsed ? 'i-heroicons-chevron-down' : 'i-heroicons-chevron-up'"
              @click="builderPanelCollapsed = !builderPanelCollapsed"
            >{{ builderPanelCollapsed ? 'Edit' : 'Collapse' }}</UButton>
          </div>

          <div v-show="!builderPanelCollapsed" class="space-y-4">
          <div class="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div class="lg:col-span-3">
              <label class="mb-1 block text-xs font-medium text-ink-2">Report on</label>
              <USelect v-model="builderSource" :items="sourceOptions" placeholder="Choose what to report on" class="w-full" />
            </div>

            <div v-if="selectedSourceMeta" class="lg:col-span-4">
              <label class="mb-1 block text-xs font-medium text-ink-2">Columns</label>
              <div class="max-h-64 space-y-1 overflow-y-auto rounded-lg border border-rule p-2">
                <UCheckbox
                  v-for="f in selectedSourceMeta.fields"
                  :key="f.name"
                  :model-value="builderFields.includes(f.name)"
                  :label="f.label"
                  @update:model-value="(v) => toggleBuilderField(f.name, !!v)"
                />
              </div>
            </div>

            <div v-if="selectedSourceMeta" class="lg:col-span-5">
              <div class="mb-1 flex items-center justify-between">
                <label class="block text-xs font-medium text-ink-2">Filters</label>
                <UButton size="xs" variant="ghost" leading-icon="i-heroicons-plus" @click="addFilterRow">Add filter</UButton>
              </div>
              <div v-if="builderFilters.length === 0" class="rounded-lg border border-dashed border-rule p-3 text-center text-xs text-ink-2">
                No filters, so every row is included.
              </div>
              <div class="max-h-64 space-y-2 overflow-y-auto">
                <div v-for="row in builderFilters" :key="row.id" class="space-y-1.5 rounded-lg border border-rule p-2.5">
                  <div class="flex items-center gap-1.5">
                    <USelect v-model="row.field" :items="filterableFieldOptions" placeholder="Field" class="flex-1" @update:model-value="onFilterFieldChange(row)" />
                    <UButton size="xs" variant="ghost" color="neutral" icon="i-heroicons-x-mark" @click="removeFilterRow(row.id)" />
                  </div>

                  <template v-if="row.field && fieldMetaByName[row.field]">
                    <!-- null check toggle -->
                    <USelect
                      v-if="fieldSupportsNullCheck(row.field)"
                      v-model="row.nullOp"
                      :items="nullOpItems"
                      class="w-full"
                    />

                    <template v-if="!row.nullOp">
                    <!-- date range -->
                    <div v-if="fieldMetaByName[row.field].type === 'date' || fieldMetaByName[row.field].type === 'datetime'" class="flex items-center gap-1.5">
                      <UInput v-model="row.dateFrom" type="date" class="flex-1" />
                      <span class="text-xs text-ink-2">to</span>
                      <UInput v-model="row.dateTo" type="date" class="flex-1" />
                    </div>

                    <!-- boolean -->
                    <USelect
                      v-else-if="fieldMetaByName[row.field].type === 'boolean'"
                      v-model="row.value"
                      :items="[{ label: 'Yes', value: true }, { label: 'No', value: false }]"
                      class="w-full"
                    />

                    <!-- enum multi-select -->
                    <USelect
                      v-else-if="fieldMetaByName[row.field].type === 'enum'"
                      v-model="row.value"
                      multiple searchable
                      :items="(fieldMetaByName[row.field].enum_values ?? []).map((v) => ({ label: v, value: v }))"
                      placeholder="Select value(s)"
                      class="w-full"
                    />

                    <!-- asset multi-select -->
                    <USelect
                      v-else-if="row.field === 'asset_id'"
                      v-model="row.value"
                      multiple searchable searchable-placeholder="Type asset ID…"
                      :items="assetSelectOptions"
                      placeholder="Select asset(s)"
                      class="w-full"
                    />

                    <!-- cause multi-select -->
                    <USelect
                      v-else-if="row.field === 'cause_id'"
                      v-model="row.value"
                      multiple searchable
                      :items="causeIdOptions"
                      placeholder="Select cause(s)"
                      class="w-full"
                    />
                    <USelect
                      v-else-if="row.field === 'cause_name'"
                      v-model="row.value"
                      multiple searchable
                      :items="causeNameOptions"
                      placeholder="Select cause(s)"
                      class="w-full"
                    />

                    <!-- supplier multi-select -->
                    <USelect
                      v-else-if="row.field === 'supplier_name'"
                      v-model="row.value"
                      multiple searchable
                      :items="supplierSelectOptions"
                      placeholder="Select supplier(s)"
                      class="w-full"
                    />

                    <!-- generic: operator + value -->
                    <div v-else class="flex items-center gap-1.5">
                      <USelect v-model="row.op" :items="opOptions(fieldMetaByName[row.field])" class="w-36" />
                      <UInput
                        v-if="row.op && LIST_VALUE_OPS.includes(row.op)"
                        v-model="row.value"
                        placeholder="Comma-separated terms"
                        class="flex-1"
                      />
                      <UInput
                        v-else
                        v-model="row.value"
                        :type="['integer', 'number'].includes(fieldMetaByName[row.field].type) ? 'number' : 'text'"
                        placeholder="Value"
                        class="flex-1"
                      />
                    </div>
                    </template>
                  </template>
                </div>
              </div>
            </div>
          </div>

          <UButton
            block
            :loading="builderLoading"
            :disabled="!builderSource || builderFields.length === 0"
           
            @click="runBuilderReport"
          >Run report</UButton>
          </div>
        </div>

        <!-- ── Results panel ─────────────────────────────────────── -->
        <div>
          <div class="overflow-hidden rounded-md border border-rule bg-panel">
            <div class="flex items-center justify-between border-b border-rule px-5 py-4">
              <div>
                <h2 class="text-sm font-medium text-ink">Results</h2>
                <p v-if="builderResults" class="text-xs text-ink-2">{{ builderResults.row_count }} row{{ builderResults.row_count !== 1 ? 's' : '' }}</p>
              </div>
              <UButton
                size="sm" variant="outline" color="neutral" leading-icon="i-heroicons-arrow-down-tray"
                :disabled="!builderResults || builderResults.row_count === 0"
                @click="downloadBuilderCsv"
              >Export CSV</UButton>
            </div>

            <div v-if="builderError" class="m-5 rounded-lg bg-down/10 px-4 py-3 text-sm text-down">
              {{ builderError }}
            </div>

            <div v-else-if="builderLoading" class="flex h-48 items-center justify-center text-sm text-ink-2">
              Running report…
            </div>

            <div v-else-if="!builderResults" class="flex h-48 items-center justify-center text-sm text-ink-2">
              Choose what to report on and the columns, then run it.
            </div>

            <div v-else-if="builderResults.row_count === 0" class="flex h-48 items-center justify-center text-sm text-ink-2">
              No results match these filters.
            </div>

            <template v-else>
              <div v-if="builderResults.truncated" class="mx-5 mt-4 rounded-lg bg-attn/15 px-4 py-2 text-xs text-attn-ink">
                Showing the first {{ builderResults.row_count }} rows. Narrow the filters to get them all.
              </div>
              <div class="max-h-[600px] overflow-auto p-5">
                <UTable :data="builderResults.rows" :columns="builderTableColumns" />
              </div>
            </template>
          </div>
        </div>

      </div>
    </section>

    <AssetModal v-model:open="showAsset" :asset-id="openAssetId" />
  </div>
</template>

<style scoped>
/* The bars rise once when the page opens */
.trend-bar { transform-origin: bottom; animation: trend-rise 0.7s cubic-bezier(0.2, 0.8, 0.2, 1) both; }
@keyframes trend-rise { from { transform: scaleY(0); } }
@media (prefers-reduced-motion: reduce) { .trend-bar { animation: none; } }
</style>
