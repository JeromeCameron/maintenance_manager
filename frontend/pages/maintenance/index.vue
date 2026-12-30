<script setup lang="ts">
import type { AssetPM, PmPlans, PmTask, WorkOrder } from "~/types"

const route = useRoute()
const router = useRouter()
const { getAllPMs, getPlans, getTasksByPlan } = useMaintenance()
const { getAll: getAssets } = useAssets()
const { getAll: getLocations } = useLocations()
const { getAll: getWorkOrders } = useWorkOrders()

const { data: assetPMs, refresh } = await useAsyncData("asset-pms", () => getAllPMs())
const [{ data: plans }, { data: assets }, { data: locations }, { data: workOrders, refresh: refreshWos }] = await Promise.all([
  useAsyncData("pm-plans", () => getPlans()),
  useAsyncData("assets", () => getAssets()),
  useAsyncData("locations-select", () => getLocations()),
  useAsyncData("work-orders", () => getWorkOrders().catch(() => [] as WorkOrder[])),
])

// ── Lookups ────────────────────────────────────────────────────
const assetById = computed(() => new Map((assets.value ?? []).map((a) => [a.asset_id, a])))
const siteName = computed(() => new Map((locations.value ?? []).map((l) => [l.location_id, l.name])))
const planById = computed(() => new Map((plans.value ?? []).map((p) => [p.pm_id, p])))
const machine = (id?: string) => { const a = assetById.value.get(id ?? ""); return a ? a.alias || a.asset_id : id ?? "" }
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

// ── View and filters (the view is kept in the address: ?view=plans) ──
const view = ref<"schedule" | "plans">(route.query.view === "plans" ? "plans" : "schedule")
watch(view, (v) => router.replace({ query: { ...route.query, view: v === "plans" ? "plans" : undefined } }))
const search = ref("")
const siteFilter = ref<number | null>(null)
const siteOptions = computed(() => [
  { label: "All sites", value: null as number | null },
  ...(locations.value ?? []).map((l) => ({ label: l.name, value: l.location_id ?? null })),
])
const filtering = computed(() => !!search.value.trim() || siteFilter.value != null)
function clearFilters() { search.value = ""; siteFilter.value = null }

// ── Rows ───────────────────────────────────────────────────────
interface Row {
  pm: AssetPM
  plan?: PmPlans
  due: PmDue
  name: string
  planTitle: string
  cadence: string
  site?: string
  line: string
  lineTone: string
  dueText: string
  wo?: WorkOrder
}
const rows = computed<Row[]>(() => (assetPMs.value ?? []).map((pm) => {
  const a = assetById.value.get(pm.asset_id ?? "")
  const plan = planById.value.get(pm.pm_plan_id ?? "")
  const due = pmDueState(pm, a)
  const wo = pmOpenWorkOrder(pm.id, workOrders.value ?? [])
  const notes: string[] = []
  if (due === "paused") notes.push(a && ["retired", "disposed"].includes(a.status as string) ? `Machine ${a.status}` : "Paused")
  else if (wo) notes.push(`WO ${wo.work_order_id} ${(woStatusLabel[wo.status] ?? wo.status).toLowerCase()}`)
  else if (due === "overdue") notes.push("No work order")
  if (a?.status === "out_of_service" && due !== "paused") notes.push(notes.length ? "machine is down" : "Machine is down")
  const site = a?.location_id != null ? siteName.value.get(a.location_id) : undefined
  const lineTone = "text-ink-2"
  const line = [site, pm.last_service ? `Last done ${woShortDate(pm.last_service)}` : "Never recorded as done", notes.join(", ")]
    .filter(Boolean).join(". ") + "."
  return {
    pm, plan, due, wo, lineTone,
    name: machine(pm.asset_id),
    planTitle: pmPlanTitle(plan),
    cadence: plan ? `${pmFrequencyLabel[plan.frequency] ?? plan.frequency}, ${pmOwnerLabel[plan.owner] ?? plan.owner}` : "",
    site, line,
    dueText: due === "paused" ? "" : pmDueText(pm),
  }
}))

const matches = (r: Row) => {
  const a = assetById.value.get(r.pm.asset_id ?? "")
  if (siteFilter.value != null && a?.location_id !== siteFilter.value) return false
  const q = search.value.trim().toLowerCase()
  if (!q) return true
  return [r.name, r.pm.asset_id, r.planTitle, r.plan?.pm_id, r.site].some((s) => (s ?? "").toLowerCase().includes(q))
}
const byDue = (a: Row, b: Row) => (a.pm.next_service ?? "9999").localeCompare(b.pm.next_service ?? "9999") || a.name.localeCompare(b.name)
const groupDefs: { key: PmDue; label: string }[] = [
  { key: "overdue", label: "Overdue" },
  { key: "soon", label: "Next two weeks" },
  { key: "later", label: "Later" },
  { key: "undated", label: "No due date" },
  { key: "paused", label: "Paused or retired" },
]
const groups = computed(() => groupDefs
  .map((g) => ({ ...g, rows: rows.value.filter((r) => r.due === g.key && matches(r)).sort(byDue) }))
  .filter((g) => g.rows.length))
const showPaused = ref(false)

// ── Headline ───────────────────────────────────────────────────
const live = computed(() => rows.value.filter((r) => r.due !== "paused"))
const overdue = computed(() => live.value.filter((r) => r.due === "overdue").sort(byDue))
const soon = computed(() => live.value.filter((r) => r.due === "soon"))
const headline = computed(() => {
  const n = overdue.value.length
  if (!n) {
    const s = soon.value.length
    return s ? `Nothing is overdue. ${s} ${plural(s, "service is", "services are")} due in the next two weeks.` : "Nothing is overdue or due in the next two weeks."
  }
  const worst = overdue.value[0]
  const noWo = !worst.wo ? " and has no work order" : ""
  return `${n} ${plural(n, "service is", "services are")} overdue. ${worst.name} is ${worst.dueText}${noWo}.`
})
const subline = computed(() => {
  const dated = live.value.filter((r) => r.pm.next_service)
  const onTime = dated.length ? Math.round(((dated.length - overdue.value.length) / dated.length) * 100) : 100
  const parts: string[] = []
  if (overdue.value.length && soon.value.length) parts.push(`${soon.value.length} more ${plural(soon.value.length, "is", "are")} due in the next two weeks.`)
  parts.push(`${onTime}% of ${dated.length} active schedules are on time.`)
  const undated = live.value.filter((r) => r.due === "undated").length
  if (undated) parts.push(`${undated} ${plural(undated, "has", "have")} no due date.`)
  return parts.join(" ")
})

// ── Plans view ─────────────────────────────────────────────────
const machinesOnPlan = computed(() => {
  const m = new Map<string, number>()
  for (const r of live.value) if (r.pm.pm_plan_id) m.set(r.pm.pm_plan_id, (m.get(r.pm.pm_plan_id) ?? 0) + 1)
  return m
})
const planRows = computed(() => [...(plans.value ?? [])]
  .filter((p) => {
    const q = search.value.trim().toLowerCase()
    return !q || [p.pm_id, pmPlanTitle(p), p.description, p.asset_type].some((s) => (s ?? "").toString().toLowerCase().includes(q))
  })
  .sort((a, b) => String(a.asset_type).localeCompare(String(b.asset_type)) || pmPlanTitle(a).localeCompare(pmPlanTitle(b))))
const openPlan = ref<string | null>(null)
const planTasks = ref<Record<string, PmTask[] | "loading" | "error">>({})
async function togglePlan(id: string) {
  openPlan.value = openPlan.value === id ? null : id
  if (openPlan.value && !planTasks.value[id]) {
    planTasks.value[id] = "loading"
    try { planTasks.value[id] = (await getTasksByPlan(id)) ?? [] } catch { planTasks.value[id] = "error" }
  }
}
const typeWord = (t: string) => { const s = String(t ?? ""); return s.charAt(0).toUpperCase() + s.slice(1) + "s" }

// ── Records ────────────────────────────────────────────────────
const showPm = ref(false)
const pmId = ref<number | null>(null)
function openPm(id: number | null) { pmId.value = id; showPm.value = true }

const showWo = ref(false)
const woId = ref<number | null>(null)
const woPrefill = ref<Partial<WorkOrder> | undefined>()
function openWo(id: number) { woPrefill.value = undefined; woId.value = id; showWo.value = true }
function makeWorkOrder(prefill: Partial<WorkOrder>) { woId.value = null; woPrefill.value = prefill; showWo.value = true }
function makeWorkOrderFor(r: Row) {
  makeWorkOrder({
    asset_id: r.pm.asset_id,
    asset_pm_id: r.pm.id,
    typ: "preventative",
    planned: true,
    priority: r.due === "overdue" ? "High" : "Medium",
    expected_date: r.due === "overdue" ? woTodayIso() : r.pm.next_service,
    description: r.planTitle,
  })
}
async function onSaved() { await Promise.all([refresh(), refreshWos()]) }

// /maintenance?open=18 opens that schedule; /maintenance?new=1 starts a new one.
function openFromQuery() {
  const id = Number(route.query.open)
  if (id) openPm(id)
  else if (route.query.new) openPm(null)
  if (route.query.open || route.query.new) router.replace({ query: { ...route.query, open: undefined, new: undefined } })
}
onMounted(openFromQuery)
// "Your day" links here while this page may already be showing
watch(() => [route.query.open, route.query.new], ([o, n]) => { if (o || n) openFromQuery() })

const tabBase = "cursor-pointer border-b-2 px-0.5 pb-2 pt-1 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plan"
</script>

<template>
  <div class="mx-auto w-full max-w-5xl text-ink">

    <!-- Headline -->
    <div class="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div class="max-w-3xl">
        <h1 class="font-display text-2xl font-semibold leading-tight sm:text-[1.75rem]">{{ headline }}</h1>
        <p class="mt-0.5 text-sm text-ink-2">{{ subline }}</p>
      </div>
      <UButton icon="i-heroicons-plus" @click="openPm(null)">Add a schedule</UButton>
    </div>

    <div class="mb-3 flex gap-5 border-b border-rule" role="tablist" aria-label="View">
      <button
        v-for="t in [{ v: 'schedule', l: 'Schedule' }, { v: 'plans', l: 'Plans' }]" :key="t.v"
        type="button" role="tab" :aria-selected="view === t.v"
        :class="[tabBase, view === t.v ? 'border-ink text-ink' : 'border-transparent text-ink-2 hover:text-ink']"
        @click="view = t.v as 'schedule' | 'plans'"
      >{{ t.l }}</button>
    </div>

    <div class="mb-3 grid grid-cols-1 gap-2 sm:flex">
      <UInput v-model="search" :placeholder="view === 'plans' ? 'Search plans' : 'Search machines, plans or sites'" leading-icon="i-heroicons-magnifying-glass" aria-label="Search" class="sm:min-w-64 sm:flex-1" />
      <USelect v-if="view === 'schedule'" v-model="siteFilter" :items="siteOptions" aria-label="Site" class="sm:w-44" />
    </div>

    <!-- Schedule -->
    <div v-if="view === 'schedule'" class="rounded-md bg-panel">
      <section v-for="(g, gi) in groups" :key="g.key" :aria-labelledby="`pm-g-${g.key}`" :class="gi ? 'border-t border-rule' : ''">
        <h2 :id="`pm-g-${g.key}`">
          <button
            v-if="g.key === 'paused'" type="button" :aria-expanded="showPaused"
            class="flex w-full cursor-pointer items-center justify-between px-3 py-2.5 text-left text-[13px] text-ink-2 hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan"
            @click="showPaused = !showPaused"
          >
            <span>{{ g.label }}, {{ g.rows.length }}</span>
            <UIcon :name="showPaused ? 'i-heroicons-chevron-up' : 'i-heroicons-chevron-down'" class="h-4 w-4" aria-hidden="true" />
          </button>
          <span v-else class="block px-3 pb-1.5 pt-2.5 text-[13px] text-ink-2">{{ g.label }}, {{ g.rows.length }}</span>
        </h2>
        <ul v-if="g.key !== 'paused' || showPaused">
          <li v-for="r in g.rows" :key="r.pm.id" class="flex flex-col gap-2 border-t border-rule px-3 py-2.5 sm:flex-row sm:items-center sm:gap-3">
            <button
              type="button"
              class="flex min-w-0 flex-1 cursor-pointer items-start gap-3 rounded-[3px] text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plan"
              @click="openPm(r.pm.id!)"
            >
              <span class="mt-1.5 h-3 w-3 shrink-0 rounded-[2px]" :class="pmTile[r.due]" aria-hidden="true" />
              <span class="min-w-0">
                <span class="block text-[14px]"><span class="font-medium" :class="r.due === 'paused' ? 'text-ink-2' : ''">{{ r.name }}</span> <span class="text-[13px] text-ink-2">{{ r.planTitle }}, {{ r.cadence }}</span></span>
                <span class="block text-[13px]" :class="r.lineTone">{{ r.line }}</span>
              </span>
            </button>
            <div class="flex shrink-0 items-center justify-between gap-3 pl-6 sm:justify-end sm:pl-0">
              <span v-if="r.dueText" class="text-[13px] sm:text-right" :class="r.due === 'overdue' ? 'text-down' : r.due === 'soon' ? 'text-attn-ink' : 'text-ink-2'">{{ r.dueText }}</span>
              <UButton v-if="(r.due === 'overdue' || r.due === 'soon') && !r.wo" size="sm" variant="outline" color="neutral" @click="makeWorkOrderFor(r)">Make work order</UButton>
              <UButton v-else-if="r.wo && r.due !== 'paused'" size="sm" variant="ghost" color="neutral" @click="openWo(r.wo.work_order_id!)">WO {{ r.wo.work_order_id }}</UButton>
            </div>
          </li>
        </ul>
      </section>
      <div v-if="!groups.length" class="px-4 py-10 text-center text-sm text-ink-2">
        <template v-if="filtering">
          No schedules match these filters.
          <button type="button" class="ml-1 cursor-pointer text-plan hover:underline" @click="clearFilters">Clear filters</button>
        </template>
        <template v-else>
          No PM schedules yet.
          <button type="button" class="ml-1 cursor-pointer text-plan hover:underline" @click="openPm(null)">Add the first one</button>
        </template>
      </div>
    </div>

    <!-- Plans -->
    <div v-else class="rounded-md bg-panel">
      <p class="px-3 pb-2 pt-2.5 text-[13px] text-ink-2">A plan is the checklist and how often it's done. Schedules put a plan on a machine. Edit plans and their tasks in Settings.</p>
      <ul>
        <li v-for="p in planRows" :key="p.pm_id" class="border-t border-rule">
          <button
            type="button" :aria-expanded="openPlan === p.pm_id"
            class="grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-2 text-left hover:bg-ground/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan"
            @click="togglePlan(p.pm_id)"
          >
            <span class="min-w-0">
              <span class="block truncate text-[14px] font-medium">{{ pmPlanTitle(p) }}</span>
              <span class="block text-[13px] text-ink-2">{{ typeWord(p.asset_type) }}, {{ pmPlanCadence(p).toLowerCase() }}, {{ pmTriggerLabel[p.trigger] ?? p.trigger }}. {{ p.pm_id }}</span>
            </span>
            <span class="text-right text-[13px] text-ink-2">{{ machinesOnPlan.get(p.pm_id) ?? 0 }} {{ plural(machinesOnPlan.get(p.pm_id) ?? 0, "machine", "machines") }}</span>
          </button>
          <div v-if="openPlan === p.pm_id" class="px-3 pb-3 pl-6 text-sm">
            <p v-if="planTasks[p.pm_id] === 'loading'" class="text-ink-2">Loading tasks…</p>
            <p v-else-if="planTasks[p.pm_id] === 'error'" class="text-down">The tasks couldn't be loaded.</p>
            <ol v-else-if="Array.isArray(planTasks[p.pm_id]) && (planTasks[p.pm_id] as PmTask[]).length" class="list-decimal space-y-0.5 pl-5">
              <li v-for="t in planTasks[p.pm_id] as PmTask[]" :key="t.id">{{ t.task }}</li>
            </ol>
            <p v-else-if="p.description" class="whitespace-pre-line">{{ p.description }}</p>
            <p v-else class="text-ink-2">No tasks yet.</p>
            <p v-if="p.notes" class="mt-2 text-ink-2">{{ p.notes }}</p>
          </div>
        </li>
      </ul>
      <p v-if="!planRows.length" class="border-t border-rule px-4 py-8 text-center text-sm text-ink-2">No plans match “{{ search }}”.</p>
    </div>

    <PmModal
      v-model:open="showPm"
      :pm-id="pmId"
      @saved="onSaved"
      @deleted="onSaved"
      @make-work-order="makeWorkOrder"
      @open-work-order="openWo"
    />
    <WorkOrderModal v-model:open="showWo" :work-order-id="woId" :prefill="woPrefill" @saved="onSaved" @deleted="onSaved" />
  </div>
</template>
