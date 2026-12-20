<script setup lang="ts">
import type { Asset, AssetScores, AssetPM, PmPlans, WorkOrder, Downtime } from "~/types"

const { getAll, create, getAllScores } = useAssets()
const { getAll: getLocations } = useLocations()
const { getAllPMs, getPlans } = useMaintenance()
const { get } = useApi()
const { criticalityTotal, getCriticalityTier } = useCriticality()

const [
  { data: assets, refresh },
  { data: locations },
  { data: allScores },
  { data: workOrders },
  { data: assetPMs },
  { data: pmPlans },
  { data: downtimes },
] = await Promise.all([
  useAsyncData("assets", () => getAll()),
  useAsyncData("locations-select", () => getLocations()),
  useAsyncData("asset-scores-all", () => getAllScores()),
  useAsyncData("work-orders", () => get<WorkOrder[]>("/work-orders")),
  useAsyncData("asset-pms", () => getAllPMs()),
  useAsyncData("pm-plans", () => getPlans().catch(() => [] as PmPlans[])),
  useAsyncData("downtimes", () => get<Downtime[]>("/downtimes")),
])

// ── Lookups ────────────────────────────────────────────────────
const DAY_MS = 86_400_000
const today = new Date(new Date().setHours(0, 0, 0, 0))
function parseDay(v?: string | null): Date | null {
  if (!v) return null
  const [y, m, d] = v.slice(0, 10).split("-").map(Number)
  return y && m && d ? new Date(y, m - 1, d) : null
}
const humanize = (s?: string | null) => (s ? s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " ") : "")
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

const siteName = computed(() => new Map((locations.value ?? []).map((l) => [l.location_id, l.name])))
const scoresByAsset = computed(() => new Map((allScores.value ?? []).filter((s) => s.asset_id).map((s) => [s.asset_id!, s])))
const planName = computed(() => new Map((pmPlans.value ?? []).map((p) => [p.pm_id, p.description || p.pm_id])))

const closedStatuses = ["completed", "closed", "cancelled"]
const priorityRank: Record<string, number> = { High: 0, Medium: 1, Low: 2 }
const openWoByAsset = computed(() => {
  const m = new Map<string, WorkOrder>()
  for (const w of workOrders.value ?? []) {
    if (!w.asset_id || closedStatuses.includes(w.status)) continue
    const cur = m.get(w.asset_id)
    if (!cur || (priorityRank[w.priority] ?? 3) < (priorityRank[cur.priority] ?? 3)) m.set(w.asset_id, w)
  }
  return m
})
const nextPmByAsset = computed(() => {
  const m = new Map<string, AssetPM>()
  for (const p of assetPMs.value ?? []) {
    if (!p.asset_id || !p.active || !p.next_service) continue
    const cur = m.get(p.asset_id)
    if (!cur || p.next_service < (cur.next_service ?? "")) m.set(p.asset_id, p)
  }
  return m
})
const openDowntimeStart = computed(() => {
  const m = new Map<string, Date>()
  for (const d of downtimes.value ?? []) {
    if (!d.asset_id || d.end_date || !d.start_date) continue
    const start = parseDay(d.start_date)!
    const cur = m.get(d.asset_id)
    if (!cur || start > cur) m.set(d.asset_id, start)
  }
  return m
})

// ── Rows ───────────────────────────────────────────────────────
const isRetired = (a: Asset) => (a.status as string) === "retired" || a.status === "disposed"

const tileLabels = computed(() => {
  const all = assets.value ?? []
  return {
    ...assetTileLabels(groupAssetsBySite(all.filter(isRetired))),
    ...assetTileLabels(groupAssetsBySite(all.filter((a) => !isRetired(a)))),
  }
})

type Tone = "down" | "attn" | "muted" | "ink"
interface Row {
  asset: Asset
  name: string
  detail: string
  site: string
  tile: string
  crit: { total: number; label: string; high: boolean } | null
  work: { text: string; tone: Tone }
  state: { text: string; tone: Tone }
  rank: number
}

const rows = computed<Row[]>(() => (assets.value ?? []).map((a) => {
  const wo = openWoByAsset.value.get(a.asset_id)
  const pm = nextPmByAsset.value.get(a.asset_id)
  const pmDue = parseDay(pm?.next_service)
  const pmDays = pmDue ? Math.round((pmDue.getTime() - today.getTime()) / DAY_MS) : null
  const pmLabel = pm ? planName.value.get(pm.pm_plan_id ?? "") ?? pm.pm_plan_id ?? "Service" : ""

  let work: Row["work"]
  if (wo) work = { text: `WO ${wo.work_order_id}: ${wo.description || humanize(wo.typ)}`, tone: wo.priority === "High" ? "attn" : "ink" }
  else if (pmDays != null && pmDays < 0) work = { text: `${-pmDays} ${plural(-pmDays, "day", "days")} late: ${pmLabel}`, tone: "attn" }
  else if (a.status === "out_of_service") work = { text: "No open work order", tone: "muted" }
  else if (pmDays != null && pmDays <= 30) work = { text: `Service due ${pmDue!.toLocaleDateString("default", { day: "numeric", month: "short" })}`, tone: "muted" }
  else work = { text: isRetired(a) ? "—" : "Nothing open", tone: "muted" }

  let state: Row["state"]
  if (a.status === "out_of_service") {
    const since = openDowntimeStart.value.get(a.asset_id)
    const days = since ? Math.floor((Date.now() - since.getTime()) / DAY_MS) : null
    state = { text: days != null ? `Down ${days} ${plural(days, "day", "days")}` : "Down", tone: "down" }
  } else if (a.status === "maintenance") state = { text: "In maintenance", tone: "attn" }
  else if (a.status === "operational") state = { text: a.sub_status ? humanize(a.sub_status) : "Running", tone: "muted" }
  else state = { text: assetStatusLabel[a.status] ?? humanize(a.status), tone: "muted" }

  const scores = scoresByAsset.value.get(a.asset_id)
  const total = scores ? criticalityTotal(scores as AssetScores) : null
  const crit = total == null ? null : { total, label: getCriticalityTier(total).label, high: total >= 7 }

  // Lower rank = needs attention sooner.
  const rank =
    a.status === "out_of_service" ? 0
    : a.status === "maintenance" ? 1
    : (pmDays != null && pmDays < 0) || wo?.priority === "High" ? 2
    : isRetired(a) ? 9
    : 3

  return {
    asset: a,
    name: a.alias || a.asset_id,
    detail: [a.alias ? a.asset_id : null, [a.manufacturer, a.model_no].filter(Boolean).join(" ") || humanize(a.category), a.owned !== "owned" ? a.owned : null]
      .filter(Boolean).join(", "),
    site: a.location_id != null ? siteName.value.get(a.location_id) ?? "Unassigned" : "Unassigned",
    tile: tileLabels.value[a.asset_id] ?? "",
    crit, work, state, rank,
  }
}))

// ── Filters and sort ───────────────────────────────────────────
type StatusFilter = "all" | "out_of_service" | "maintenance" | "operational" | "retired"
const statusFilter = ref<StatusFilter>("all")
const typeFilter = ref<string | null>(null)
const siteFilter = ref<number | null>(null)
const search = ref("")
const sortBy = ref<"attention" | "name" | "site">("attention")
const showRetired = ref(false)

const statusChips = computed(() => {
  const all = assets.value ?? []
  const active = all.filter((a) => !isRetired(a))
  const count = (s: string) => active.filter((a) => a.status === s).length
  return [
    { value: "all" as const, label: "All", count: active.length },
    { value: "out_of_service" as const, label: "Down", count: count("out_of_service") },
    { value: "maintenance" as const, label: "In maintenance", count: count("maintenance") },
    { value: "operational" as const, label: "Running", count: count("operational") },
    { value: "retired" as const, label: "Retired", count: all.length - active.length },
  ]
})

const typeOptions = [{ label: "All types", value: null }, ...["baler", "conveyor", "bobcat", "forklift", "scale"].map((c) => ({ label: humanize(c), value: c }))]
const siteOptions = computed(() => [
  { label: "All sites", value: null },
  ...(locations.value ?? []).map((l) => ({ label: l.name, value: l.location_id ?? null })),
])
const sortOptions = [
  { label: "Sort: needs attention", value: "attention" },
  { label: "Sort: name", value: "name" },
  { label: "Sort: site", value: "site" },
]

function matches(r: Row) {
  const a = r.asset
  const q = search.value.trim().toLowerCase()
  const text = [a.asset_id, a.alias, a.serial_no, a.manufacturer, a.model_no].filter(Boolean).join(" ").toLowerCase()
  return (!q || text.includes(q))
    && (!typeFilter.value || a.category === typeFilter.value)
    && (siteFilter.value == null || a.location_id === siteFilter.value)
}

const sorted = (list: Row[]) => [...list].sort((x, y) => {
  if (sortBy.value === "site") return x.site.localeCompare(y.site) || x.name.localeCompare(y.name, undefined, { numeric: true })
  if (sortBy.value === "name") return x.name.localeCompare(y.name, undefined, { numeric: true })
  return x.rank - y.rank || (y.crit?.total ?? -1) - (x.crit?.total ?? -1) || x.name.localeCompare(y.name, undefined, { numeric: true })
})

const visibleRows = computed(() => {
  const f = statusFilter.value
  return sorted(rows.value.filter((r) =>
    matches(r) && (f === "retired" ? isRetired(r.asset) : !isRetired(r.asset) && (f === "all" || r.asset.status === f))))
})
const retiredRows = computed(() =>
  statusFilter.value === "all" ? sorted(rows.value.filter((r) => isRetired(r.asset) && matches(r))) : [])

const toneClass: Record<Tone, string> = { down: "text-down", attn: "text-attn-ink", muted: "text-ink-2", ink: "text-ink" }

function clearFilters() {
  statusFilter.value = "all"
  typeFilter.value = null
  siteFilter.value = null
  search.value = ""
}

// ── Asset record modal ─────────────────────────────────────────
const showViewModal = ref(false)
const editId = ref<string | null>(null)
function openAsset(id: string) {
  editId.value = id
  showViewModal.value = true
}

// ── New asset ──────────────────────────────────────────────────
const statusChoices = [
  { value: "operational", label: "Running" },
  { value: "maintenance", label: "In maintenance" },
  { value: "out_of_service", label: "Out of service" },
] as const
const categoryOptions = ["baler", "conveyor", "bobcat", "forklift", "scale"].map((c) => ({ label: humanize(c), value: c }))
const ownershipOptions = ["owned", "rented", "leased"].map((o) => ({ label: humanize(o), value: o }))
const locationOptions = computed(() => (locations.value ?? []).map((l) => ({ label: l.name, value: l.location_id })))
const validSubStatuses: Record<string, string[]> = {
  operational:    ["watch_list", "limited_duty", "pending_inspection"],
  maintenance:    ["in_repair", "awaiting_parts", "pending_inspection"],
  out_of_service: ["in_repair", "awaiting_parts", "pending_inspection"],
}

const showCreateModal = ref(false)
const saving = ref(false)
const formError = ref<string | null>(null)
const defaultForm = (): Partial<Asset> => ({ status: "operational", owned: "owned", category: "baler" })
const form = ref<Partial<Asset>>(defaultForm())
const subStatusOptions = computed(() => [
  { label: "None", value: null },
  ...(validSubStatuses[form.value.status ?? ""] ?? []).map((s) => ({ label: humanize(s), value: s })),
])

function openCreate() {
  form.value = defaultForm()
  formError.value = null
  showCreateModal.value = true
}
function setStatus(s: string) {
  if (form.value.status === s) return
  form.value.status = s as Asset["status"]
  form.value.sub_status = null as unknown as undefined
}

async function saveCreate() {
  formError.value = null
  if (!form.value.asset_id?.trim() || !form.value.manufacturer?.trim()) {
    formError.value = "Enter an asset ID and a manufacturer."
    return
  }
  saving.value = true
  try {
    const created = await create(form.value as Asset)
    await refresh()
    showCreateModal.value = false
    openAsset(created?.asset_id ?? form.value.asset_id!)
  } catch (e: unknown) {
    formError.value = (e as { message?: string }).message ?? "The asset couldn't be created. Try again."
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="mx-auto w-full max-w-6xl text-ink">

    <!-- Status chips + new asset -->
    <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
      <div class="flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
        <button
          v-for="c in statusChips"
          :key="c.value"
          type="button"
          :aria-pressed="statusFilter === c.value"
          class="cursor-pointer rounded-[4px] border px-2.5 py-1 text-[13px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plan"
          :class="statusFilter === c.value ? 'border-ink bg-ink text-panel' : 'border-rule text-ink-2 hover:text-ink'"
          @click="statusFilter = c.value"
        >{{ c.label }} {{ c.count }}</button>
      </div>
      <UButton icon="i-heroicons-plus" @click="openCreate">New asset</UButton>
    </div>

    <!-- Search, type, site, sort -->
    <div class="mb-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
      <UInput
        v-model="search"
        placeholder="Search name, ID or serial"
        icon="i-heroicons-magnifying-glass"
        aria-label="Search assets"
        class="col-span-2 sm:min-w-56 sm:flex-1"
      />
      <USelect v-model="typeFilter" :items="typeOptions" aria-label="Type" class="sm:w-36" />
      <USelect v-model="siteFilter" :items="siteOptions" aria-label="Site" class="sm:w-44" />
      <USelect v-model="sortBy" :items="sortOptions" aria-label="Sort" class="col-span-2 sm:w-52" />
    </div>

    <!-- Table -->
    <div class="rounded-md bg-panel">
      <div class="hidden grid-cols-[1.75rem_minmax(0,1.5fr)_7rem_6rem_minmax(0,1.6fr)_7rem] gap-3 px-3 pb-1.5 pt-2.5 text-[11px] text-ink-2 md:grid" aria-hidden="true">
        <span /><span>Asset</span><span>Site</span><span>Criticality</span><span>Open work</span><span class="text-right">State</span>
      </div>

      <ul v-if="visibleRows.length" aria-label="Assets">
        <li v-for="r in visibleRows" :key="r.asset.asset_id" class="border-t border-rule first:border-t-0 md:first:border-t">
          <button
            type="button"
            class="grid w-full cursor-pointer grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 px-3 py-2 text-left text-[13px] transition-colors hover:bg-ground/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan md:grid-cols-[1.75rem_minmax(0,1.5fr)_7rem_6rem_minmax(0,1.6fr)_7rem]"
            @click="openAsset(r.asset.asset_id)"
          >
            <span
              class="row-span-2 flex h-6 w-6 items-center justify-center rounded-[3px] font-display text-[11px] font-semibold md:row-span-1"
              :class="assetTileClass[r.asset.status] ?? assetTileClass.retired"
              aria-hidden="true"
            >{{ r.tile }}</span>
            <span class="min-w-0">
              <span class="block truncate font-display text-[14px] font-medium leading-tight">{{ r.name }}</span>
              <span class="block truncate text-[11px] text-ink-2">{{ r.detail }}</span>
            </span>
            <span class="hidden truncate md:block">{{ r.site }}</span>
            <span class="hidden md:block" :class="r.crit ? '' : 'text-ink-2'">
              {{ r.crit ? `${r.crit.total} ${r.crit.label}` : "Not scored" }}
            </span>
            <span class="col-start-2 truncate md:col-start-auto" :class="toneClass[r.work.tone]" :title="r.work.text">{{ r.work.text }}</span>
            <span class="col-start-3 row-start-1 whitespace-nowrap text-right md:col-start-auto md:row-start-auto" :class="toneClass[r.state.tone]">{{ r.state.text }}</span>
          </button>
        </li>
      </ul>

      <div v-else class="px-4 py-8 text-center text-sm text-ink-2">
        <p>No assets match these filters.</p>
        <button type="button" class="mt-1 cursor-pointer text-plan hover:underline" @click="clearFilters">Clear filters</button>
      </div>

      <!-- Retired assets, out of the way -->
      <template v-if="retiredRows.length">
        <button
          type="button"
          class="w-full cursor-pointer border-t border-rule px-3 py-2 text-left text-[13px] text-plan hover:underline"
          :aria-expanded="showRetired"
          @click="showRetired = !showRetired"
        >{{ showRetired ? "Hide" : "Show" }} {{ retiredRows.length }} retired {{ plural(retiredRows.length, "asset", "assets") }}</button>
        <ul v-if="showRetired" aria-label="Retired assets">
          <li v-for="r in retiredRows" :key="r.asset.asset_id" class="border-t border-rule">
            <button
              type="button"
              class="grid w-full cursor-pointer grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2 text-left text-[13px] text-ink-2 hover:bg-ground/60 md:grid-cols-[1.75rem_minmax(0,1.5fr)_7rem_6rem_minmax(0,1.6fr)_7rem]"
              @click="openAsset(r.asset.asset_id)"
            >
              <span class="flex h-6 w-6 items-center justify-center rounded-[3px] font-display text-[11px] font-semibold ring-1 ring-inset ring-rule" aria-hidden="true">{{ r.tile }}</span>
              <span class="min-w-0">
                <span class="block truncate font-display text-[14px] font-medium leading-tight">{{ r.name }}</span>
                <span class="block truncate text-[11px]">{{ r.detail }}</span>
              </span>
              <span class="hidden truncate md:block">{{ r.site }}</span>
              <span class="hidden md:block" />
              <span class="hidden md:block" />
              <span class="text-right">{{ r.state.text }}</span>
            </button>
          </li>
        </ul>
      </template>
    </div>

    <AssetModal v-model:open="showViewModal" :asset-id="editId" @saved="refresh()" @deleted="refresh()" />

    <!-- New asset -->
    <UModal v-model:open="showCreateModal" :ui="{ content: 'max-w-2xl' }">
      <template #content>
        <div class="flex max-h-[88vh] w-full flex-col overflow-hidden rounded-lg bg-panel text-ink">
          <header class="flex shrink-0 items-center justify-between gap-4 border-b border-rule px-5 py-4">
            <h2 class="font-display text-[1.375rem] font-semibold leading-tight">New asset</h2>
            <UButton variant="ghost" color="neutral" size="sm" icon="i-heroicons-x-mark" aria-label="Close" @click="showCreateModal = false" />
          </header>

          <div class="min-h-0 flex-1 overflow-y-auto px-5 py-5">
            <fieldset class="mb-5">
              <legend class="mb-2 text-sm font-medium">Status</legend>
              <div class="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Status">
                <button
                  v-for="s in statusChoices"
                  :key="s.value"
                  type="button"
                  role="radio"
                  :aria-checked="form.status === s.value"
                  class="cursor-pointer rounded-[4px] border px-3 py-1.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plan"
                  :class="form.status === s.value ? 'border-ink bg-ink text-panel' : 'border-rule text-ink-2 hover:text-ink'"
                  @click="setStatus(s.value)"
                >{{ s.label }}</button>
              </div>
            </fieldset>

            <div class="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
              <UFormField label="Asset ID" required>
                <UInput v-model="form.asset_id" placeholder="NAG-T60XDRC-0381" class="w-full" />
              </UFormField>
              <UFormField label="Alias">
                <UInput v-model="form.alias" placeholder="Nag-Baler 4" class="w-full" />
              </UFormField>
              <UFormField label="Type">
                <USelect v-model="form.category" :items="categoryOptions" class="w-full" />
              </UFormField>
              <UFormField label="Location">
                <USelect v-model="form.location_id" :items="locationOptions" placeholder="Select a location" class="w-full" />
              </UFormField>
              <UFormField label="Manufacturer" required>
                <UInput v-model="form.manufacturer" placeholder="Harmony" class="w-full" />
              </UFormField>
              <UFormField label="Model number">
                <UInput v-model="form.model_no" placeholder="T60XDRC" class="w-full" />
              </UFormField>
              <UFormField label="Serial number">
                <UInput v-model="form.serial_no" class="w-full" />
              </UFormField>
              <UFormField label="Year">
                <UInput v-model.number="form.yr" type="number" placeholder="2024" class="w-full" />
              </UFormField>
              <UFormField label="In service since">
                <UInput v-model="form.date_in_service" type="date" class="w-full" />
              </UFormField>
              <UFormField label="Ownership">
                <USelect v-model="form.owned" :items="ownershipOptions" class="w-full" />
              </UFormField>
              <UFormField label="Reason">
                <USelect v-model="form.sub_status" :items="subStatusOptions" placeholder="None" class="w-full" />
              </UFormField>
              <UFormField label="Notes" class="sm:col-span-2">
                <UTextarea v-model="form.notes" :rows="3" class="w-full" />
              </UFormField>
            </div>
            <UAlert v-if="formError" color="error" variant="soft" :description="formError" class="mt-4" />
          </div>

          <footer class="flex shrink-0 justify-end gap-2 border-t border-rule px-5 py-3">
            <UButton variant="ghost" color="neutral" @click="showCreateModal = false">Cancel</UButton>
            <UButton :loading="saving" @click="saveCreate">Create asset</UButton>
          </footer>
        </div>
      </template>
    </UModal>
  </div>
</template>
