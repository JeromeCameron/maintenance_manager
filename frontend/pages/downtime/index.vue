<script setup lang="ts">
import type { Downtime, DowntimeFactor } from "~/types"

const route = useRoute()
const router = useRouter()
const { getAll, getCauses, getFactorTypes, getFactors } = useDowntime()
const { getAll: getAssets } = useAssets()
const { getAll: getLocations } = useLocations()

const [
  { data: downtimes, refresh },
  { data: allFactors, refresh: refreshFactors },
  { data: assets, refresh: refreshAssets },
  { data: causes },
  { data: factorTypes },
  { data: locations },
] = await Promise.all([
  useAsyncData("downtimes", () => getAll()),
  useAsyncData("downtime-all-factors", () => getFactors().catch(() => [] as DowntimeFactor[])),
  useAsyncData("assets", () => getAssets()),
  useAsyncData("downtime-causes", () => getCauses()),
  useAsyncData("downtime-factor-types", () => getFactorTypes()),
  useAsyncData("locations-select", () => getLocations()),
])

// Hours lost inside each month (stoppages that cross a month are split by production
// hours), the same figures the dashboard and reports use.
interface MonthSeg { downtime_id: number; planned: boolean | null; month: string; hours: number }
const { get } = useApi()
const { data: monthSegs, refresh: refreshMonthSegs } = await useAsyncData("downtime-month-split", () => get<MonthSeg[]>("/downtimes/monthly-split").catch(() => [] as MonthSeg[]))

// ── Lookups ────────────────────────────────────────────────────
const assetById = computed(() => new Map((assets.value ?? []).map((a) => [a.asset_id, a])))
const causeName = computed(() => new Map((causes.value ?? []).map((c) => [c.cause_id, c.name])))
const factorName = computed(() => new Map((factorTypes.value ?? []).map((t) => [t.factor_type_id, t.name])))
const tileLabels = computed(() => assetTileLabels(groupAssetsBySite(assets.value ?? [])))
const factorsByDowntime = computed(() => {
  const m = new Map<number, DowntimeFactor[]>()
  for (const f of allFactors.value ?? []) {
    if (f.downtime_id == null) continue
    if (!m.has(f.downtime_id)) m.set(f.downtime_id, [])
    m.get(f.downtime_id)!.push(f)
  }
  return m
})
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)
const h = (n: number) => (n >= 10 ? Math.round(n).toString() : n.toFixed(1).replace(/\.0$/, ""))
const isOpen = (d: Downtime) => !d.end_date
const assetLabel = (id?: string) => {
  const a = assetById.value.get(id ?? "")
  return a ? a.alias || a.asset_id : id ?? "No asset"
}
/** Waiting hours for a stoppage, never more than the stoppage itself. */
const waitingFor = (d: Downtime) => {
  const w = (factorsByDowntime.value.get(d.downtime_id!) ?? []).reduce((s, f) => s + (f.delay_hours ?? 0), 0)
  return Math.min(w, d.downtime_hours ?? w)
}

// ── This month ─────────────────────────────────────────────────
const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
const today = woToday()
const thisMonth = monthKey(today)
const lastMonthDate = new Date(today.getFullYear(), today.getMonth() - 1, 1)
const monthName = (d: Date) => d.toLocaleDateString("default", { month: "long" })

const month = computed(() => {
  const segsIn = (key: string) => (monthSegs.value ?? []).filter((s) => s.month === key && !s.planned)
  const list = segsIn(thisMonth)
  const byId = new Map((downtimes.value ?? []).map((d) => [d.downtime_id, d]))
  const total = list.reduce((s, x) => s + x.hours, 0)
  let waiting = 0
  const byReason = new Map<string, number>()
  for (const seg of list) {
    const d = byId.get(seg.downtime_id)
    if (!d || !d.downtime_hours) continue
    // A stoppage's waiting time, shared out over its months like its hours
    const segWaiting = seg.hours * (waitingFor(d) / d.downtime_hours)
    waiting += segWaiting
    const fs = factorsByDowntime.value.get(d.downtime_id!) ?? []
    const raw = fs.reduce((s, f) => s + (f.delay_hours ?? 0), 0)
    for (const f of fs) {
      const name = factorName.value.get(f.factor_type_id) ?? "Other delays"
      if (raw) byReason.set(name, (byReason.get(name) ?? 0) + segWaiting * ((f.delay_hours ?? 0) / raw))
    }
  }
  waiting = Math.min(waiting, total)
  const topReason = [...byReason.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
  const last = segsIn(monthKey(lastMonthDate)).reduce((s, x) => s + x.hours, 0)
  return { total, waiting, repair: Math.max(0, total - waiting), topReason, last, count: list.length }
})

// ── Stopped now + mismatches ───────────────────────────────────
const openStops = computed(() => (downtimes.value ?? []).filter(isOpen)
  .sort((a, b) => Number(!!a.planned) - Number(!!b.planned) || (b.downtime_hours ?? 0) - (a.downtime_hours ?? 0)))
const stoppedAssets = computed(() => new Set(openStops.value.map((d) => d.asset_id)))
const headline = computed(() => {
  const n = stoppedAssets.value.size
  return n === 0 ? "Nothing is stopped." : `${n} ${plural(n, "machine is", "machines are")} stopped.`
})
const subline = computed(() => {
  const m = month.value
  const name = monthName(today)
  if (!m.count) return `No unplanned stoppages in ${name} so far.`
  const waitShare = m.total > 0 ? m.waiting / m.total : 0
  const waitText = m.waiting >= 0.5
    ? `, and ${h(m.waiting)} h of it was ${waitShare >= 0.5 ? "waiting, not repairing" : "spent waiting"}`
    : ""
  return `${name}: ${h(m.total)} h unplanned so far${waitText}.`
})
const downWithoutStop = computed(() => (assets.value ?? [])
  .filter((a) => (a.status === "out_of_service" || a.status === "maintenance") && !stoppedAssets.value.has(a.asset_id))
  .map((a) => a.alias || a.asset_id))

// ── Rows ───────────────────────────────────────────────────────
interface Row {
  d: Downtime
  id: number
  date: string
  title: string
  sub: string
  subWarn: string
  middle: string
  hours: string
  tile: string | null
  tileClass: string
}
function toRow(d: Downtime): Row {
  const a = assetById.value.get(d.asset_id ?? "")
  const waiting = waitingFor(d)
  const factors = factorsByDowntime.value.get(d.downtime_id!) ?? []
  let middle = ""
  if (isOpen(d) && waiting > 0) {
    const ongoing = factors.find((f) => !f.resolved) ?? factors[0]
    middle = `${h(waiting)} h waiting${ongoing ? ` on ${(factorName.value.get(ongoing.factor_type_id) ?? "a delay").toLowerCase().replace(/^awaiting /, "")}` : ""}`
  } else if (waiting > 0) middle = `${h(waiting)} h waiting`
  else middle = [d.repeat_failure ? "Repeat" : null, d.temporary_fix ? "temporary fix" : null].filter(Boolean).join(", ")
  middle = middle.charAt(0).toUpperCase() + middle.slice(1)

  const cause = d.cause_id != null ? causeName.value.get(d.cause_id)?.toLowerCase() : null
  const subWarn = isOpen(d) && !d.planned && a?.status === "operational" ? "marked running" : ""
  return {
    d,
    id: d.downtime_id!,
    date: woShortDate(d.start_date),
    title: d.details?.trim() || d.component_affected || "No description",
    sub: [assetLabel(d.asset_id), cause ?? (isOpen(d) ? "no cause yet" : null), d.planned ? "planned" : null, d.work_order ? `WO ${d.work_order}` : null]
      .filter(Boolean).join(", "),
    subWarn,
    middle,
    hours: d.downtime_hours != null ? `${h(d.downtime_hours)} h` : "—",
    tile: a ? tileLabels.value[a.asset_id] ?? null : null,
    tileClass: a ? assetTileClass[a.status] ?? assetTileClass.retired : "",
  }
}

// ── Filters ────────────────────────────────────────────────────
type View = "all" | "unplanned" | "planned" | "repeat" | "temp"
const view = ref<View>("all")
const search = ref("")
const causeFilter = ref<number | null>(null)
const siteFilter = ref<number | null>(null)
const causeOptions = computed(() => [{ label: "All causes", value: null }, ...(causes.value ?? []).map((c) => ({ label: c.name, value: c.cause_id ?? null }))])
const siteOptions = computed(() => [{ label: "All sites", value: null }, ...(locations.value ?? []).map((l) => ({ label: l.name, value: l.location_id ?? null }))])

function matches(d: Downtime) {
  const q = search.value.trim().toLowerCase()
  const a = assetById.value.get(d.asset_id ?? "")
  const text = [d.details, d.component_affected, d.asset_id, a?.alias, d.work_order, d.root_cause, causeName.value.get(d.cause_id)]
    .filter(Boolean).join(" ").toLowerCase()
  return (!q || text.includes(q))
    && (causeFilter.value == null || d.cause_id === causeFilter.value)
    && (siteFilter.value == null || a?.location_id === siteFilter.value)
}
const filtered = computed(() => (downtimes.value ?? []).filter(matches))
const inView = (d: Downtime, v: View) =>
  v === "all" || (v === "unplanned" && !d.planned) || (v === "planned" && !!d.planned)
  || (v === "repeat" && !!d.repeat_failure) || (v === "temp" && !!d.temporary_fix)
const chips = computed(() => ([
  ["all", "All"], ["unplanned", "Unplanned"], ["planned", "Planned"], ["repeat", "Repeat"], ["temp", "Temporary fix"],
] as [View, string][]).map(([value, label]) => ({ value, label, count: filtered.value.filter((d) => inView(d, value)).length })))

const visible = computed(() => filtered.value.filter((d) => inView(d, view.value)))
const openRows = computed(() => visible.value.filter(isOpen)
  .sort((a, b) => Number(!!a.planned) - Number(!!b.planned) || (b.downtime_hours ?? 0) - (a.downtime_hours ?? 0)).map(toRow))

const monthsShown = ref(1)
const months = computed(() => {
  const byMonth = new Map<string, { key: string; label: string; rows: Row[]; unplanned: number; planned: number }>()
  for (const d of visible.value.filter((d) => !isOpen(d))) {
    const day = woParseDay(d.start_date)
    const key = day ? monthKey(day) : "0000-00"
    if (!byMonth.has(key)) {
      const label = day ? day.toLocaleDateString("default", { month: "long", ...(day.getFullYear() === today.getFullYear() ? {} : { year: "numeric" }) }) : "No date"
      byMonth.set(key, { key, label, rows: [], unplanned: 0, planned: 0 })
    }
    const m = byMonth.get(key)!
    m.rows.push(toRow(d))
    if (d.planned) m.planned += d.downtime_hours ?? 0
    else m.unplanned += d.downtime_hours ?? 0
  }
  const list = [...byMonth.values()].sort((a, b) => b.key.localeCompare(a.key))
  for (const m of list) m.rows.sort((x, y) => `${y.d.start_date}${y.d.start_time}`.localeCompare(`${x.d.start_date}${x.d.start_time}`))
  return list
})
const searching = computed(() => !!search.value.trim() || causeFilter.value != null || siteFilter.value != null)
const visibleMonths = computed(() => (searching.value ? months.value : months.value.slice(0, monthsShown.value)))
const nextMonth = computed(() => (searching.value ? null : months.value[monthsShown.value] ?? null))
watch([view, search, causeFilter, siteFilter], () => { monthsShown.value = 1 })

function clearFilters() {
  search.value = ""
  causeFilter.value = null
  siteFilter.value = null
  view.value = "all"
}
const monthSummary = (m: { unplanned: number; planned: number }) =>
  [m.unplanned ? `${h(m.unplanned)} h unplanned` : null, m.planned ? `${h(m.planned)} h planned` : null].filter(Boolean).join(", ")

// ── Record ─────────────────────────────────────────────────────
const showModal = ref(false)
const modalId = ref<number | null>(null)
function openRecord(id: number | null) {
  modalId.value = id
  showModal.value = true
}
async function onSaved() {
  await Promise.all([refresh(), refreshFactors(), refreshAssets(), refreshMonthSegs()])
}
onMounted(() => {
  const id = Number(route.query.open)
  if (id) openRecord(id)
  else if (route.query.new) openRecord(null)
  if (route.query.open || route.query.new) router.replace({ query: { ...route.query, open: undefined, new: undefined } })
})
</script>

<template>
  <div class="mx-auto w-full max-w-6xl text-ink">

    <!-- Headline -->
    <div class="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="font-display text-2xl font-semibold leading-tight sm:text-[1.75rem]">{{ headline }}</h1>
        <p class="mt-0.5 text-sm text-ink-2">{{ subline }}</p>
      </div>
      <UButton icon="i-heroicons-plus" @click="openRecord(null)">Log a stoppage</UButton>
    </div>

    <!-- Repair vs waiting, this month -->
    <section v-if="month.total > 0" class="mb-4 rounded-md bg-panel px-3 py-3" aria-labelledby="dt-month-heading">
      <div class="mb-1.5 flex flex-wrap justify-between gap-x-4 text-[13px]">
        <h2 id="dt-month-heading">Unplanned hours in {{ monthName(today) }}: {{ h(month.total) }} h</h2>
        <span class="text-ink-2">{{ monthName(lastMonthDate) }}: {{ h(month.last) }} h</span>
      </div>
      <div class="flex h-2.5 overflow-hidden rounded-[2px]" role="img" :aria-label="`${h(month.repair)} hours repairing, ${h(month.waiting)} hours waiting`">
        <span class="bg-ink" :style="{ width: `${(month.repair / month.total) * 100}%` }" />
        <span class="bg-attn" :style="{ width: `${(month.waiting / month.total) * 100}%` }" />
      </div>
      <div class="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px]">
        <span class="flex items-center gap-1.5"><span class="h-2 w-2 rounded-[1px] bg-ink" aria-hidden="true" />Repair {{ h(month.repair) }} h</span>
        <span class="flex items-center gap-1.5"><span class="h-2 w-2 rounded-[1px] bg-attn" aria-hidden="true" />Waiting {{ h(month.waiting) }} h<template v-if="month.topReason">, mostly {{ month.topReason.toLowerCase() }}</template></span>
      </div>
    </section>

    <!-- Views + filters -->
    <div class="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Show">
      <button
        v-for="c in chips"
        :key="c.value"
        type="button"
        :aria-pressed="view === c.value"
        class="cursor-pointer rounded-[4px] border px-2.5 py-1 text-[13px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plan"
        :class="view === c.value ? 'border-ink bg-ink text-panel' : 'border-rule text-ink-2 hover:text-ink'"
        @click="view = c.value"
      >{{ c.label }} {{ c.count }}</button>
    </div>
    <div class="mb-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
      <UInput
        v-model="search"
        placeholder="Search what happened, asset, component or WO"
        icon="i-heroicons-magnifying-glass"
        aria-label="Search stoppages"
        class="col-span-2 sm:min-w-64 sm:flex-1"
      />
      <USelect v-model="causeFilter" :items="causeOptions" aria-label="Cause" class="sm:w-44" />
      <USelect v-model="siteFilter" :items="siteOptions" aria-label="Site" class="sm:w-44" />
    </div>

    <div class="rounded-md bg-panel">
      <!-- Stopped now -->
      <section v-if="openRows.length || (view === 'all' && !searching && downWithoutStop.length)" aria-label="Stopped now">
        <h2 class="px-3 pb-1.5 pt-2.5 text-[13px] text-ink-2">Stopped now</h2>
        <ul>
          <li v-for="r in openRows" :key="r.id" class="border-t border-rule">
            <button
              type="button"
              class="grid w-full cursor-pointer grid-cols-[3.25rem_minmax(0,1fr)] items-center gap-x-3 gap-y-0.5 px-3 py-2 text-left text-[13px] transition-colors hover:bg-ground/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan md:grid-cols-[3.25rem_minmax(0,1fr)_13rem_7rem]"
              @click="openRecord(r.id)"
            >
              <span class="font-display text-ink-2">{{ r.date }}</span>
              <span class="flex min-w-0 items-center gap-2.5">
                <span v-if="r.tile" class="flex h-6 w-6 shrink-0 items-center justify-center rounded-[3px] font-display text-[11px] font-semibold" :class="r.tileClass" aria-hidden="true">{{ r.tile }}</span>
                <span class="min-w-0">
                  <span class="block truncate text-[14px]">{{ r.title }}</span>
                  <span class="block truncate text-[12px] text-ink-2">{{ r.sub }}<span v-if="r.subWarn" class="text-attn-ink">, {{ r.subWarn }}</span></span>
                </span>
              </span>
              <span class="col-start-2 truncate text-[12px] text-ink-2 md:col-start-auto md:text-[13px]">{{ r.middle }}</span>
              <span class="col-start-2 text-[12px] md:col-start-auto md:text-right md:text-[13px]" :class="r.d.planned ? 'text-ink' : 'text-down'">{{ r.hours }} so far</span>
            </button>
          </li>
        </ul>
        <p
          v-if="view === 'all' && !searching && downWithoutStop.length"
          class="border-t border-rule px-3 py-2 text-[12.5px] text-attn-ink"
        >{{ downWithoutStop.join(", ") }} {{ downWithoutStop.length === 1 ? "is" : "are" }} marked down but {{ downWithoutStop.length === 1 ? "has" : "have" }} no open stoppage.</p>
      </section>

      <!-- History by month -->
      <section
        v-for="(m, mi) in visibleMonths"
        :key="m.key"
        :aria-label="m.label"
        :class="openRows.length || downWithoutStop.length || mi ? 'border-t border-rule' : ''"
      >
        <h2 class="flex flex-wrap justify-between gap-x-3 px-3 pb-1.5 pt-2.5 text-[13px] text-ink-2">
          <span>{{ m.label }}</span><span>{{ monthSummary(m) }}</span>
        </h2>
        <ul>
          <li v-for="r in m.rows" :key="r.id" class="border-t border-rule">
            <button
              type="button"
              class="grid w-full cursor-pointer grid-cols-[3.25rem_minmax(0,1fr)_auto] items-center gap-x-3 px-3 py-1.5 text-left text-[13px] text-ink-2 transition-colors hover:bg-ground/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan md:grid-cols-[3.25rem_minmax(0,1fr)_13rem_7rem]"
              @click="openRecord(r.id)"
            >
              <span class="font-display">{{ r.date }}</span>
              <span class="min-w-0 truncate"><span class="text-ink">{{ r.title }}</span><span class="text-[12px]">, {{ r.sub }}</span></span>
              <span class="hidden truncate md:block">{{ r.middle }}</span>
              <span class="text-right" :class="r.d.planned ? '' : 'text-ink'">{{ r.hours }}</span>
            </button>
          </li>
        </ul>
      </section>

      <button
        v-if="nextMonth"
        type="button"
        class="w-full cursor-pointer border-t border-rule px-3 py-2 text-left text-[13px] text-plan hover:underline"
        @click="monthsShown++"
      >Show {{ nextMonth.label }} ({{ nextMonth.rows.length }} {{ plural(nextMonth.rows.length, "stoppage", "stoppages") }})</button>

      <div v-if="!openRows.length && !visibleMonths.length" class="px-4 py-10 text-center text-sm text-ink-2">
        <template v-if="searching || view !== 'all'">
          <p>No stoppages match.</p>
          <button type="button" class="mt-1 cursor-pointer text-plan hover:underline" @click="clearFilters">Clear filters</button>
        </template>
        <template v-else>
          <p>No stoppages logged yet.</p>
          <button type="button" class="mt-1 cursor-pointer text-plan hover:underline" @click="openRecord(null)">Log one</button>
        </template>
      </div>
    </div>

    <DowntimeModal v-model:open="showModal" :downtime-id="modalId" @saved="onSaved" @deleted="onSaved" />
  </div>
</template>
