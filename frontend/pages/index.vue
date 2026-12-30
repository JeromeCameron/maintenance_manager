<script setup lang="ts">
import type { Asset, WorkOrder, Downtime, AssetPM, Location } from "~/types"
import type { AndonGroup, AttentionItem } from "~/types/dashboard"

const { get } = useApi()
const { show: showYourDay, enabled: yourDayOn } = useYourDay()
const colorMode = useColorMode()
const isDark = computed(() => colorMode.value === "dark")

const { data: assets, refresh: refreshAssets } = await useAsyncData("assets", () => get<Asset[]>("/assets"))
const { data: locations } = await useAsyncData("depots", () => get<Location[]>("/depots"))
const { data: workOrders } = await useAsyncData("work-orders", () => get<WorkOrder[]>("/work-orders"))
const { data: downtimes } = await useAsyncData("downtimes", () => get<Downtime[]>("/downtimes"))

interface ReactivityTrendMonth { month: string; total: number; planned: number; unplanned: number; planned_pct: number; unplanned_pct: number }
const { data: reactivityTrend } = await useAsyncData("wo-reactivity-trend", () => get<ReactivityTrendMonth[]>("/work-orders/reactivity/trend?months=6"))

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
const { data: monthlyMetrics } = await useAsyncData("downtime-metrics", () => get<MonthlyMetrics[]>("/downtimes/monthly-metrics?months=6"))
const { data: assetPMs } = await useAsyncData("asset-pms", () => get<AssetPM[]>("/maintenance/asset-pms"))

// ── Dates ──────────────────────────────────────────────────────
const now = new Date()
const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
const DAY_MS = 86_400_000
const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
const prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1)
const prevMonthLabel = prevMonthDate.toLocaleString("default", { month: "long" })

function parseDay(value?: string | null): Date | null {
  if (!value) return null
  const [y, m, d] = value.slice(0, 10).split("-").map(Number)
  return y && m && d ? new Date(y, m - 1, d) : null
}
function shortMonthLabel(month: string) {
  const [y, m] = month.split("-").map(Number)
  return new Date(y, m - 1, 1).toLocaleString("default", { month: "short" })
}
function dueLabel(date: Date) {
  const days = Math.round((date.getTime() - today.getTime()) / DAY_MS)
  if (days === 0) return "Due today"
  if (days === 1) return "Due tomorrow"
  if (days < 7) return `Due ${date.toLocaleDateString("default", { weekday: "short" })}`
  return `Due ${date.toLocaleDateString("default", { day: "numeric", month: "short" })}`
}
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

// ── Metrics ────────────────────────────────────────────────────
const currentMetrics = computed(() => monthlyMetrics.value?.find((m) => m.month === monthKey(now)) ?? null)
const prevMetrics = computed(() => monthlyMetrics.value?.find((m) => m.month === monthKey(prevMonthDate)) ?? null)
const availability = computed(() => currentMetrics.value?.availability ?? 100)
const downtimeHours = computed(() => currentMetrics.value?.downtime_hours ?? 0)

// ── Board ──────────────────────────────────────────────────────
// Retired/disposed assets aren't on the floor, so they stay off the board.
const activeAssets = computed(() =>
  (assets.value ?? []).filter((a) => !["disposed", "retired"].includes(a.status as string)))
const downAssets = computed(() => activeAssets.value.filter((a) => a.status === "out_of_service"))

const boardGroups = computed<AndonGroup[]>(() => {
  const names = new Map((locations.value ?? []).map((l) => [l.location_id, l.name]))
  const groups = new Map<string, AndonGroup>()
  for (const a of activeAssets.value) {
    const name = a.location_id != null ? names.get(a.location_id) : undefined
    const key = name ? String(a.location_id) : "unassigned"
    if (!groups.has(key)) groups.set(key, { key, name: name ?? "Unassigned", assets: [] })
    groups.get(key)!.assets.push(a)
  }
  for (const g of groups.values()) g.assets.sort((x, y) => x.asset_id.localeCompare(y.asset_id, undefined, { numeric: true }))
  return [...groups.values()].sort((x, y) =>
    x.key === "unassigned" ? 1 : y.key === "unassigned" ? -1 : x.name.localeCompare(y.name))
})

// ── Headline ───────────────────────────────────────────────────
const headline = computed(() => {
  const n = downAssets.value.length
  const first = n === 0
    ? "Every asset is running."
    : `${n} ${plural(n, "asset is", "assets are")} down.`
  // This month is still running, so compare month-to-date with last month's full total.
  const cur = downtimeHours.value
  const prev = prevMetrics.value?.downtime_hours ?? 0
  let second: string
  if (!prev) second = cur ? `${cur.toFixed(1)} h of unplanned downtime so far this month.` : "No unplanned downtime so far this month."
  else if (cur / prev >= 1.5) second = `Unplanned downtime is already ${(cur / prev).toFixed(1)}× ${prevMonthLabel}'s.`
  else if (cur >= prev) second = `Unplanned downtime has already passed ${prevMonthLabel}'s total.`
  else second = `Unplanned downtime is at ${Math.round((cur / prev) * 100)}% of ${prevMonthLabel}'s total so far.`
  return { first, second }
})

// ── Attention queue ────────────────────────────────────────────
const openWorkOrders = computed(() =>
  (workOrders.value ?? []).filter((w) => !["completed", "closed", "cancelled"].includes(w.status))
)
const priorityRank: Record<string, number> = { High: 0, Medium: 1, Low: 2 }

function downSince(assetId: string): Date | null {
  const open = (downtimes.value ?? [])
    .filter((d) => d.asset_id === assetId && !d.end_date && d.start_date)
    .map((d) => new Date(`${d.start_date!.slice(0, 10)}T${(d.start_time ?? "00:00").slice(0, 5)}`))
    .filter((d) => !Number.isNaN(d.getTime()))
    .sort((a, b) => b.getTime() - a.getTime())
  return open[0] ?? null
}

function formatDuration(since: Date) {
  const hours = (now.getTime() - since.getTime()) / 3_600_000
  return hours < 48 ? `Down ${Math.max(1, Math.round(hours))} h` : `Down ${Math.round(hours / 24)} days`
}

const attentionQueue = computed<AttentionItem[]>(() => {
  const items: (AttentionItem & { rank: number })[] = []
  const usedWos = new Set<number>()

  for (const a of downAssets.value) {
    const wo = openWorkOrders.value
      .filter((w) => w.asset_id === a.asset_id)
      .sort((x, y) => (priorityRank[x.priority] ?? 3) - (priorityRank[y.priority] ?? 3))[0]
    if (wo?.work_order_id) usedWos.add(wo.work_order_id)
    const since = downSince(a.asset_id)
    items.push({
      key: `down-${a.asset_id}`,
      severity: "down",
      assetId: a.asset_id,
      text: wo ? `${wo.description || wo.typ}, WO ${wo.work_order_id}` : "Out of service, no open work order",
      when: since ? formatDuration(since) : "Down",
      workOrderId: wo?.work_order_id,
      rank: -(since ? now.getTime() - since.getTime() : 0),
    })
  }

  for (const pm of assetPMs.value ?? []) {
    const due = parseDay(pm.next_service)
    if (!pm.active || !due) continue
    const days = Math.round((due.getTime() - today.getTime()) / DAY_MS)
    if (days < 0) {
      items.push({
        key: `pm-${pm.id}`, severity: "late", assetId: pm.asset_id,
        text: `${pm.pm_plan_id ?? "Preventive maintenance"} overdue`,
        when: `${-days} ${plural(-days, "day", "days")} late`,
        rank: 1e12 + days,
      })
    } else if (days <= 30) {
      items.push({
        key: `pm-${pm.id}`, severity: "soon", assetId: pm.asset_id,
        text: pm.pm_plan_id ?? "Preventive maintenance",
        when: dueLabel(due),
        rank: 3e12 + days,
      })
    }
  }

  for (const w of openWorkOrders.value) {
    if (w.priority !== "High" || !w.work_order_id || usedWos.has(w.work_order_id)) continue
    const opened = parseDay(w.issue_date)
    const age = opened ? Math.round((today.getTime() - opened.getTime()) / DAY_MS) : null
    items.push({
      key: `wo-${w.work_order_id}`, severity: "urgent", assetId: w.asset_id,
      text: `${w.description || w.typ}, WO ${w.work_order_id}`,
      when: age == null ? "High priority" : age === 0 ? "Opened today" : `Open ${age} ${plural(age, "day", "days")}`,
      workOrderId: w.work_order_id,
      rank: 2e12 - (age ?? 0),
    })
  }

  const aliases = new Map((assets.value ?? []).map((a) => [a.asset_id, a.alias]))
  return items
    .sort((a, b) => a.rank - b.rank)
    .map(({ rank: _rank, ...item }) => ({ ...item, assetLabel: (item.assetId && aliases.get(item.assetId)) || item.assetId }))
})

// ── Reliability chart (MTTR + MTBF) ────────────────────────────
const ink = computed(() => (isDark.value ? "#E4E8E2" : "#1E2A2F"))
const ink2 = computed(() => (isDark.value ? "#9AA6A0" : "#56646A"))
const rule = computed(() => (isDark.value ? "#313B3F" : "#C9CFC6"))
const plan = computed(() => (isDark.value ? "#7393C7" : "#3B5B8E"))
const attn = computed(() => (isDark.value ? "#E5AB35" : "#D99A1E"))

const mttrValues = computed(() => (monthlyMetrics.value ?? []).map((m) => m.mttr))
const reliabilityTitle = computed(() => {
  // Latest month against the average of the three before it.
  const vals = mttrValues.value.filter((v): v is number => v != null)
  if (vals.length < 2) return "Repair time"
  const last = vals[vals.length - 1]
  const before = vals.slice(-4, -1)
  const avg = before.reduce((s, v) => s + v, 0) / before.length
  const change = (last - avg) / (avg || 1)
  if (change <= -0.1) return "Repair time is falling"
  if (change >= 0.1) return "Repair time is rising"
  return "Repair time is holding steady"
})

const reliabilitySeries = computed(() => [
  { name: "MTTR", data: mttrValues.value },
  { name: "MTBF", data: (monthlyMetrics.value ?? []).map((m) => m.mtbf) },
])

const axisLabels = computed(() => ({ style: { fontSize: "11px", colors: ink2.value } }))

const reliabilityOptions = computed(() => ({
  chart: { type: "line", toolbar: { show: false }, zoom: { enabled: false }, fontFamily: "inherit", background: "transparent", animations: { enabled: false } },
  theme: { mode: isDark.value ? "dark" : "light" },
  colors: [ink.value, plan.value],
  stroke: { width: 2, curve: "straight", dashArray: [0, 5] },
  markers: { size: 0, hover: { size: 4 } },
  xaxis: {
    categories: (monthlyMetrics.value ?? []).map((m) => shortMonthLabel(m.month)),
    labels: axisLabels.value, axisBorder: { color: rule.value }, axisTicks: { show: false },
  },
  yaxis: [
    { title: { text: "MTTR (h)", style: { fontSize: "11px", fontWeight: 400, color: ink2.value } }, min: 0, labels: { ...axisLabels.value, formatter: (v: number) => v.toFixed(0) } },
    { opposite: true, title: { text: "MTBF (h)", style: { fontSize: "11px", fontWeight: 400, color: ink2.value } }, min: 0, labels: { ...axisLabels.value, formatter: (v: number) => v.toFixed(0) } },
  ],
  grid: { borderColor: rule.value, strokeDashArray: 0, yaxis: { lines: { show: false } }, padding: { left: 0, right: 0 } },
  legend: { position: "top", horizontalAlign: "left", fontSize: "12px", labels: { colors: ink2.value }, markers: { size: 5, shape: "line" } },
  dataLabels: { enabled: false },
  tooltip: { shared: true, y: { formatter: (v: number | null) => (v == null ? "—" : `${v.toFixed(1)} h`) } },
}))

// ── Reactivity (planned vs unplanned share) ────────────────────
const latestReactivity = computed(() => {
  const months = (reactivityTrend.value ?? []).filter((m) => m.total > 0)
  return months[months.length - 1] ?? null
})
const reactivityTitle = computed(() =>
  latestReactivity.value
    ? `${latestReactivity.value.unplanned} of ${latestReactivity.value.total} work orders in ${shortMonthLabel(latestReactivity.value.month)} were unplanned`
    : "Planned and unplanned work")

const reactivitySeries = computed(() => [
  { name: "Planned", data: (reactivityTrend.value ?? []).map((m) => m.planned) },
  { name: "Unplanned", data: (reactivityTrend.value ?? []).map((m) => m.unplanned) },
])

const reactivityOptions = computed(() => ({
  chart: { type: "bar", stacked: true, stackType: "100%", toolbar: { show: false }, fontFamily: "inherit", background: "transparent", animations: { enabled: false } },
  theme: { mode: isDark.value ? "dark" : "light" },
  plotOptions: { bar: { horizontal: true, barHeight: "55%", borderRadius: 0 } },
  colors: [plan.value, attn.value],
  stroke: { width: 1, colors: [isDark.value ? "#1D2427" : "#F6F7F3"] },
  xaxis: {
    categories: (reactivityTrend.value ?? []).map((m) => shortMonthLabel(m.month)),
    labels: { ...axisLabels.value, formatter: (v: string) => `${v}%` }, axisBorder: { show: false }, axisTicks: { show: false },
  },
  yaxis: { labels: axisLabels.value },
  grid: { show: false, padding: { left: 0, right: 8 } },
  legend: { position: "top", horizontalAlign: "left", fontSize: "12px", labels: { colors: ink2.value }, markers: { size: 5, shape: "square" } },
  dataLabels: { enabled: false },
  tooltip: { y: { formatter: (v: number) => `${Math.round(v)} work ${plural(Math.round(v), "order", "orders")}` } },
}))

// ── Work order modal ───────────────────────────────────────────
const selectedWoId = ref<number | null>(null)
const showWoModal = ref(false)
function openWorkOrder(id: number) {
  selectedWoId.value = id
  showWoModal.value = true
}

// ── Asset modal (from board tiles and queue rows) ──────────────
const selectedAssetId = ref<string | null>(null)
const showAssetModal = ref(false)
function openAsset(id: string) {
  selectedAssetId.value = id
  showAssetModal.value = true
}
</script>

<template>
  <div class="mx-auto w-full max-w-6xl space-y-6 text-ink">

    <!-- Status headline: what's wrong, then the number to act on -->
    <header class="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between lg:gap-8">
      <div class="max-w-2xl">
        <h1 class="font-display text-[1.75rem] font-semibold leading-tight">
          {{ headline.first }}
          <span class="block text-xl font-medium text-ink-2">{{ headline.second }}</span>
        </h1>
        <UButton v-if="yourDayOn" variant="outline" color="neutral" size="sm" icon="i-heroicons-eye" class="mt-3" @click="showYourDay">Your day</UButton>
      </div>
      <dl class="shrink-0 lg:text-right">
        <dt class="sr-only">Unplanned downtime this month</dt>
        <dd class="font-display text-4xl font-semibold leading-none">
          {{ downtimeHours.toFixed(1) }}<span class="text-xl text-ink-2"> h downtime</span>
        </dd>
        <dd class="mt-1 text-xs text-ink-2">
          <template v-if="prevMetrics">{{ prevMetrics.downtime_hours.toFixed(1) }} h in {{ prevMonthLabel }}, </template>{{ availability.toFixed(1) }}% availability this month
        </dd>
      </dl>
    </header>

    <!-- What needs me, and where it is -->
    <div class="grid grid-cols-1 gap-x-8 gap-y-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <AttentionQueue :items="attentionQueue" :limit="8" @open-work-order="openWorkOrder" @open-asset="openAsset" />
      <AndonBoard :groups="boardGroups" @open-asset="openAsset" />
    </div>

    <!-- Are we getting better? -->
    <div class="grid grid-cols-1 gap-x-8 gap-y-8 border-t border-rule pt-6 md:grid-cols-2">
      <section aria-labelledby="reliability-heading">
        <h2 id="reliability-heading" class="font-display text-lg font-semibold">{{ reliabilityTitle }}</h2>
        <p class="text-xs text-ink-2">Mean time to repair and between failures, last 6 months</p>
        <ClientOnly>
          <apexchart type="line" height="200" :options="reliabilityOptions" :series="reliabilitySeries" />
          <template #fallback><div class="h-[200px]" /></template>
        </ClientOnly>
      </section>

      <section aria-labelledby="reactivity-heading">
        <h2 id="reactivity-heading" class="font-display text-lg font-semibold">{{ reactivityTitle }}</h2>
        <p class="text-xs text-ink-2">Share of planned and unplanned work orders per month</p>
        <ClientOnly>
          <apexchart type="bar" height="200" :options="reactivityOptions" :series="reactivitySeries" />
          <template #fallback><div class="h-[200px]" /></template>
        </ClientOnly>
      </section>
    </div>

    <WorkOrderModal v-model:open="showWoModal" :work-order-id="selectedWoId" @saved="refreshNuxtData('work-orders')" />
    <AssetModal v-model:open="showAssetModal" :asset-id="selectedAssetId" @saved="refreshAssets()" @deleted="refreshAssets()" />
  </div>
</template>
