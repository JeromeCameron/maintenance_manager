<script setup lang="ts">
import type { WorkOrder } from "~/types"

const route = useRoute()
const router = useRouter()
const { getAll } = useWorkOrders()
const { getAll: getAssets } = useAssets()
const { getAll: getSuppliers } = useSuppliers()
const { getAll: getLocations } = useLocations()
const { getAll: getUsers } = useUsers()
const { getInvoicedWorkOrders } = useAttachments()

const [{ data: workOrders, refresh }, { data: assets }, { data: suppliers }, { data: locations }, { data: users }, { data: invoiced, refresh: refreshInvoiced }] = await Promise.all([
  useAsyncData("work-orders", () => getAll()),
  useAsyncData("assets", () => getAssets()),
  useAsyncData("suppliers-select", () => getSuppliers()),
  useAsyncData("locations-select", () => getLocations()),
  useAsyncData("users-select", () => getUsers()),
  useAsyncData("invoiced-work-orders", () => getInvoicedWorkOrders().catch(() => [] as number[])),
])

// ── Lookups ────────────────────────────────────────────────────
const assetById = computed(() => new Map((assets.value ?? []).map((a) => [a.asset_id, a])))
const supplierName = computed(() => new Map((suppliers.value ?? []).map((s) => [s.supplier_id, s.name])))
const userName = computed(() => new Map((users.value ?? []).map((u) => [u.id, `${u.firstname} ${u.lastname}`])))
const tileLabels = computed(() => assetTileLabels(groupAssetsBySite(assets.value ?? [])))
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

// ── Rows ───────────────────────────────────────────────────────
type Tone = "attn" | "muted" | "ink"
interface Row {
  wo: WorkOrder
  id: number
  title: string
  sub: string
  supplier: string
  assignee: string
  tile: string | null
  tileClass: string
  right: { text: string; tone: Tone }
  late: boolean
  doneDay: Date | null
}

const rows = computed<Row[]>(() => (workOrders.value ?? []).map((wo) => {
  const a = assetById.value.get(wo.asset_id ?? "")
  const today = woToday()
  const late = woIsLate(wo)
  const issued = woParseDay(wo.issue_date)
  const age = issued ? woDaysBetween(issued, today) : null
  const s = wo.status

  let right: Row["right"]
  if (s === "cancelled") right = { text: "Cancelled", tone: "muted" }
  else if (s === "completed" || s === "closed") {
    right = wo.date_completed
      ? { text: woShortDate(wo.date_completed), tone: "muted" }
      : { text: "No completion date", tone: "attn" }
  } else if (late) {
    const d = woDaysBetween(woParseDay(wo.expected_date)!, today)
    right = { text: `${woSpan(d)} late`, tone: "attn" }
  } else if (WO_WAITING.includes(s)) {
    right = { text: age != null ? `${woStatusLabel[s]}, ${woSpan(age)} old` : woStatusLabel[s], tone: age != null && age > 30 ? "attn" : "muted" }
  } else if (wo.expected_date) right = { text: `Due ${woShortDate(wo.expected_date)}`, tone: "muted" }
  else right = { text: age != null ? (age === 0 ? "Opened today" : `Opened ${woSpan(age)} ago`) : "", tone: "muted" }

  const assignee = wo.assigned_to ? userName.value.get(wo.assigned_to) ?? "someone" : ""
  const assetName = a ? a.alias || a.asset_id : wo.asset_id
  return {
    wo,
    id: wo.work_order_id!,
    title: wo.description?.trim() || `Work order ${wo.work_order_id}`,
    sub: [assetName, (woTypeLabel[wo.typ] ?? wo.typ)?.toLowerCase(), wo.priority === "High" && !WO_DONE.includes(s) ? "high priority" : null]
      .filter(Boolean).join(", "),
    supplier: wo.supplier_id ? supplierName.value.get(wo.supplier_id) ?? "" : "",
    assignee,
    tile: a ? tileLabels.value[a.asset_id] ?? null : null,
    tileClass: a ? assetTileClass[a.status] ?? assetTileClass.retired : "",
    right,
    late,
    doneDay: woParseDay(wo.date_completed) ?? woParseDay(wo.issue_date),
  }
}))

// ── Filters ────────────────────────────────────────────────────
type View = "open" | "late" | "waiting" | "done"
const view = ref<View>("open")
const search = ref("")
const statusFilter = ref<string | null>(null)
const typeFilter = ref<string | null>(null)
const priorityFilter = ref<string | null>(null)
const siteFilter = ref<number | null>(null)

// Jobs stay completed until their invoice arrives and they're closed. That's the usual one to look for, so it's first.
const statusOptions = [
  { label: "All statuses", value: null },
  { label: "Completed, not closed", value: "completed" },
  ...Object.entries(woStatusLabel).filter(([value]) => value !== "completed").map(([value, label]) => ({ label, value })),
]
const typeOptions = [{ label: "All types", value: null }, ...Object.entries(woTypeLabel).map(([value, label]) => ({ label, value }))]
const priorityOptions = [{ label: "All priorities", value: null }, ...["High", "Medium", "Low"].map((p) => ({ label: p, value: p }))]
const siteOptions = computed(() => [
  { label: "All sites", value: null },
  ...(locations.value ?? []).map((l) => ({ label: l.name, value: l.location_id ?? null })),
])

function matches(r: Row) {
  const q = search.value.trim().toLowerCase()
  const a = assetById.value.get(r.wo.asset_id ?? "")
  const text = [String(r.id), r.wo.description, r.wo.asset_id, a?.alias, r.supplier, r.assignee].filter(Boolean).join(" ").toLowerCase()
  return (!q || text.includes(q))
    && (!statusFilter.value || r.wo.status === statusFilter.value)
    && (!typeFilter.value || r.wo.typ === typeFilter.value)
    && (!priorityFilter.value || r.wo.priority === priorityFilter.value)
    && (siteFilter.value == null || a?.location_id === siteFilter.value)
}
const filtered = computed(() => rows.value.filter(matches))
const isOpen = (r: Row) => !WO_DONE.includes(r.wo.status)

const inView = (v: View, status: string) =>
  v === "done" ? WO_DONE.includes(status) : v === "waiting" ? WO_WAITING.includes(status) : !WO_DONE.includes(status)
// Keep the view and the status from ruling each other out.
function pickStatus(status: string | null) {
  statusFilter.value = status
  if (status && !inView(view.value, status)) view.value = WO_DONE.includes(status) ? "done" : "open"
}
function pickView(v: View) {
  view.value = v
  if (statusFilter.value && !inView(v, statusFilter.value)) statusFilter.value = null
}

const chips = computed(() => {
  const f = filtered.value
  return [
    { value: "open" as const, label: "Open", count: f.filter(isOpen).length },
    { value: "late" as const, label: "Late", count: f.filter((r) => r.late).length },
    { value: "waiting" as const, label: "Waiting", count: f.filter((r) => WO_WAITING.includes(r.wo.status)).length },
    { value: "done" as const, label: "Done", count: f.filter((r) => !isOpen(r)).length },
  ]
})

// Open work, grouped by what's holding it up. Late first, then high priority, then oldest.
const priorityRank: Record<string, number> = { High: 0, Medium: 1, Low: 2 }
const openSort = (x: Row, y: Row) =>
  Number(y.late) - Number(x.late)
  || (priorityRank[x.wo.priority] ?? 3) - (priorityRank[y.wo.priority] ?? 3)
  || (x.wo.issue_date ?? "").localeCompare(y.wo.issue_date ?? "")

const openGroups = computed(() => {
  if (view.value === "done") return []
  const list = filtered.value.filter((r) =>
    isOpen(r) && (view.value !== "late" || r.late) && (view.value !== "waiting" || WO_WAITING.includes(r.wo.status)))
  return [
    { key: "progress", label: "In progress", rows: list.filter((r) => r.wo.status === "in_progress") },
    { key: "waiting", label: "Waiting", rows: list.filter((r) => WO_WAITING.includes(r.wo.status)) },
    { key: "new", label: "Not started", rows: list.filter((r) => WO_NOT_STARTED.includes(r.wo.status)) },
  ].map((g) => ({ ...g, rows: [...g.rows].sort(openSort) })).filter((g) => g.rows.length)
})

// Finished work, a month at a time.
const monthsShown = ref(1)
const doneMonths = computed(() => {
  if (view.value === "late" || view.value === "waiting") return []
  const byMonth = new Map<string, { key: string; label: string; rows: Row[] }>()
  for (const r of filtered.value.filter((r) => !isOpen(r))) {
    const d = r.doneDay
    const key = d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}` : "0000-00"
    if (!byMonth.has(key)) {
      const sameYear = d && d.getFullYear() === woToday().getFullYear()
      byMonth.set(key, { key, label: d ? d.toLocaleDateString("default", { month: "long", ...(sameYear ? {} : { year: "numeric" }) }) : "No date", rows: [] })
    }
    byMonth.get(key)!.rows.push(r)
  }
  const months = [...byMonth.values()].sort((a, b) => b.key.localeCompare(a.key))
  for (const m of months) m.rows.sort((x, y) => (y.doneDay?.getTime() ?? 0) - (x.doneDay?.getTime() ?? 0) || y.id - x.id)
  return months
})
const searching = computed(() => !!search.value.trim() || !!statusFilter.value || !!typeFilter.value || !!priorityFilter.value || siteFilter.value != null)
const visibleMonths = computed(() => searching.value ? doneMonths.value : doneMonths.value.slice(0, monthsShown.value))
const nextMonth = computed(() => searching.value ? null : doneMonths.value[monthsShown.value] ?? null)
watch([view, search, statusFilter, typeFilter, priorityFilter, siteFilter], () => { monthsShown.value = 1 })

const nothingShown = computed(() => !openGroups.value.length && !visibleMonths.value.length)
function clearFilters() {
  search.value = ""
  statusFilter.value = null
  typeFilter.value = null
  priorityFilter.value = null
  siteFilter.value = null
  view.value = "open"
}

const toneClass: Record<Tone, string> = { attn: "text-attn-ink", muted: "text-ink-2", ink: "text-ink" }

// ── Record ─────────────────────────────────────────────────────
const showModal = ref(false)
const modalId = ref<number | null>(null)
function openRecord(id: number | null) {
  modalId.value = id
  showModal.value = true
}
// /work-orders?open=1289 (and /work-orders/1289) open that record; ?status=completed filters the list.
function openFromQuery() {
  const { open, status } = route.query
  if (typeof status === "string" && woStatusLabel[status]) pickStatus(status)
  if (Number(open)) openRecord(Number(open))
  if (open || status) router.replace({ query: { ...route.query, open: undefined, status: undefined } })
}
onMounted(openFromQuery)
// "Your day" links here while this page may already be showing
watch(() => [route.query.open, route.query.status], ([o, s]) => { if (o || s) openFromQuery() })
</script>

<template>
  <div class="mx-auto w-full max-w-6xl text-ink">

    <!-- Views + new -->
    <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
      <div class="flex flex-wrap gap-1.5" role="group" aria-label="Show">
        <button
          v-for="c in chips"
          :key="c.value"
          type="button"
          :aria-pressed="view === c.value"
          class="cursor-pointer rounded-[4px] border px-2.5 py-1 text-[13px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plan"
          :class="view === c.value ? 'border-ink bg-ink text-panel' : 'border-rule text-ink-2 hover:text-ink'"
          @click="pickView(c.value)"
        >{{ c.label }} {{ c.count }}</button>
      </div>
      <UButton icon="i-heroicons-plus" @click="openRecord(null)">New work order</UButton>
    </div>

    <div class="mb-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
      <UInput
        v-model="search"
        placeholder="Search number, job, asset, supplier or person"
        icon="i-heroicons-magnifying-glass"
        aria-label="Search work orders"
        class="col-span-2 sm:min-w-64 sm:flex-1"
      />
      <USelect :model-value="statusFilter" :items="statusOptions" aria-label="Status" class="sm:w-52" @update:model-value="pickStatus($event as string | null)" />
      <USelect v-model="typeFilter" :items="typeOptions" aria-label="Type" class="sm:w-40" />
      <USelect v-model="priorityFilter" :items="priorityOptions" aria-label="Priority" class="sm:w-36" />
      <USelect v-model="siteFilter" :items="siteOptions" aria-label="Site" class="sm:w-44" />
    </div>

    <div class="rounded-md bg-panel">
      <!-- Open work -->
      <section v-for="(g, gi) in openGroups" :key="g.key" :aria-label="g.label" :class="gi ? 'border-t border-rule' : ''">
        <h2 class="px-3 pb-1.5 pt-2.5 text-[13px] text-ink-2">{{ g.label }}</h2>
        <ul>
          <li v-for="r in g.rows" :key="r.id" class="border-t border-rule">
            <button
              type="button"
              class="grid w-full cursor-pointer grid-cols-[2.75rem_minmax(0,1fr)] items-center gap-x-3 gap-y-0.5 px-3 py-2 text-left text-[13px] transition-colors hover:bg-ground/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan md:grid-cols-[2.75rem_minmax(0,1fr)_11rem_10rem]"
              @click="openRecord(r.id)"
            >
              <span class="font-display text-ink-2">{{ r.id }}</span>
              <span class="flex min-w-0 items-center gap-2.5">
                <span
                  v-if="r.tile"
                  class="flex h-6 w-6 shrink-0 items-center justify-center rounded-[3px] font-display text-[11px] font-semibold"
                  :class="r.tileClass"
                  aria-hidden="true"
                >{{ r.tile }}</span>
                <span class="min-w-0">
                  <span class="block truncate text-[14px]">{{ r.title }}</span>
                  <span class="block truncate text-[12px] text-ink-2"><span class="md:hidden">{{ r.assignee || "Not assigned" }}, </span>{{ r.sub }}<span v-if="r.supplier" class="md:hidden">, {{ r.supplier }}</span></span>
                </span>
              </span>
              <span class="hidden min-w-0 md:block">
                <span class="block truncate" :class="r.assignee ? '' : 'text-ink-2'">{{ r.assignee || "Not assigned" }}</span>
                <span v-if="r.supplier" class="block truncate text-[12px] text-ink-2">{{ r.supplier }}</span>
              </span>
              <span class="col-start-2 text-[12px] md:col-start-auto md:text-right md:text-[13px]" :class="toneClass[r.right.tone]">{{ r.right.text }}</span>
            </button>
          </li>
        </ul>
      </section>

      <!-- Finished work, by month -->
      <section
        v-for="(m, mi) in visibleMonths"
        :key="m.key"
        :aria-label="`Done in ${m.label}`"
        :class="openGroups.length || mi ? 'border-t border-rule' : ''"
      >
        <h2 class="flex justify-between px-3 pb-1.5 pt-2.5 text-[13px] text-ink-2">
          <span>Done in {{ m.label }}</span>
          <span>{{ m.rows.length }} {{ plural(m.rows.length, "job", "jobs") }}</span>
        </h2>
        <ul>
          <li v-for="r in m.rows" :key="r.id" class="border-t border-rule">
            <button
              type="button"
              class="grid w-full cursor-pointer grid-cols-[2.75rem_minmax(0,1fr)_auto] items-center gap-x-3 px-3 py-1.5 text-left text-[13px] text-ink-2 transition-colors hover:bg-ground/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan md:grid-cols-[2.75rem_minmax(0,1fr)_11rem_10rem]"
              @click="openRecord(r.id)"
            >
              <span class="font-display">{{ r.id }}</span>
              <span class="flex min-w-0 items-center gap-2">
                <span class="min-w-0 truncate"><span class="text-ink">{{ r.title }}</span><span class="text-[12px]">, {{ r.sub }}</span></span>
                <span v-if="r.wo.status === 'completed' && invoiced?.includes(r.id)" class="shrink-0 rounded-[3px] bg-run/15 px-1.5 text-[12px] text-ink" title="Its invoice has a file, so it's ready to close">Invoice in</span>
              </span>
              <span class="hidden truncate md:block">{{ [r.assignee, r.supplier].filter(Boolean).join(", ") }}</span>
              <span class="text-right" :class="toneClass[r.right.tone]">{{ r.right.text }}</span>
            </button>
          </li>
        </ul>
      </section>

      <button
        v-if="nextMonth"
        type="button"
        class="w-full cursor-pointer border-t border-rule px-3 py-2 text-left text-[13px] text-plan hover:underline"
        @click="monthsShown++"
      >Show {{ nextMonth.label }} ({{ nextMonth.rows.length }} {{ plural(nextMonth.rows.length, "job", "jobs") }})</button>

      <div v-if="nothingShown" class="px-4 py-10 text-center text-sm text-ink-2">
        <template v-if="searching || view !== 'open'">
          <p>No work orders match.</p>
          <button type="button" class="mt-1 cursor-pointer text-plan hover:underline" @click="clearFilters">Clear filters</button>
        </template>
        <template v-else>
          <p>No open work orders.</p>
          <button type="button" class="mt-1 cursor-pointer text-plan hover:underline" @click="openRecord(null)">Create one</button>
        </template>
      </div>
    </div>

    <WorkOrderModal v-model:open="showModal" :work-order-id="modalId" @saved="refresh(); refreshInvoiced()" @deleted="refresh()" />
  </div>
</template>
