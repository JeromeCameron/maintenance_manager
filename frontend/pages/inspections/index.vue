<script setup lang="ts">
import type { Asset, Inspection, InspectionTemplate, WorkOrder } from "~/types"
import type { InspOutcome } from "~/composables/useInspectionMeta"

const route = useRoute()
const router = useRouter()
const { getAll, getTemplates, getAllItems, getAllResults, updateResult } = useInspections()
const { getAll: getAssets } = useAssets()
const { getAll: getLocations } = useLocations()
const { getAll: getWorkOrders } = useWorkOrders()

const [{ data: inspections, refresh }, { data: templates }, { data: allItems }, { data: allResults, refresh: refreshResults }, { data: assets }, { data: locations }, { data: workOrders, refresh: refreshWos }] = await Promise.all([
  useAsyncData("inspections", () => getAll()),
  useAsyncData("insp-templates", () => getTemplates()),
  useAsyncData("insp-items", () => getAllItems()),
  useAsyncData("insp-results", () => getAllResults()),
  useAsyncData("assets", () => getAssets()),
  useAsyncData("locations-select", () => getLocations()),
  useAsyncData("work-orders", () => getWorkOrders().catch(() => [] as WorkOrder[])),
])

// ── Lookups ────────────────────────────────────────────────────
const assetById = computed(() => new Map((assets.value ?? []).map((a) => [a.asset_id, a])))
const siteName = computed(() => new Map((locations.value ?? []).map((l) => [l.location_id, l.name])))
const templateById = computed(() => new Map((templates.value ?? []).map((t) => [t.id, t])))
const woById = computed(() => new Map((workOrders.value ?? []).map((w) => [w.work_order_id, w])))
const idx = computed(() => inspBuildIndex(allItems.value ?? [], allResults.value ?? []))
const machine = (id?: string) => { const a = assetById.value.get(id ?? ""); return a ? a.alias || a.asset_id : id || "No machine" }
const site = (id?: string) => { const a = assetById.value.get(id ?? ""); return a?.location_id != null ? siteName.value.get(a.location_id) : undefined }
const machineAndSite = (id?: string) => {
  const a = assetById.value.get(id ?? "")
  const s = site(id)
  if (!a) return machine(id)
  // Machines without an alias read better as their kind and site: "Bobcat, Naggo Head"
  if (!a.alias) {
    const kind = String(a.category ?? "machine")
    return `${kind.charAt(0).toUpperCase()}${kind.slice(1)} ${a.asset_id}${s ? `, ${s}` : ""}`
  }
  return `${a.alias}${s ? `, ${s}` : ""}`
}
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)
const today = woToday()
const todayIso = woTodayIso()
const ageDays = (iso?: string) => { const d = woParseDay(iso); return d ? woDaysBetween(d, today) : 0 }
const shortDate = (d?: string) => woShortDate(d, !!d && d.slice(0, 4) !== todayIso.slice(0, 4))
const stamp = (i: Inspection) => `${i.inspection_date}${i.inspection_time ?? ""}`
const isDown = (a?: Asset) => a?.status === "out_of_service"

// ── View (kept in the address: ?view=history) ──────────────────
type View = "machines" | "history"
const view = ref<View>(route.query.view === "history" ? "history" : "machines")
watch(view, (v) => router.replace({ query: { ...route.query, view: v === "history" ? "history" : undefined } }))
const tabBase = "cursor-pointer border-b-2 px-0.5 pb-2 pt-1 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plan"

// ── Machines on a checklist: the machine and checklist pairs that have been used ──
interface Track { key: string; assetId: string; template: InspectionTemplate; last: Inspection; age: number; overdue: boolean; checkedToday: boolean }
const tracks = computed<Track[]>(() => {
  const m = new Map<string, Inspection>()
  for (const i of inspections.value ?? []) {
    if (!i.asset_id || i.template_id == null || !i.submitted) continue
    const k = `${i.asset_id}|${i.template_id}`
    const cur = m.get(k)
    if (!cur || stamp(i) > stamp(cur)) m.set(k, i)
  }
  const out: Track[] = []
  for (const [key, last] of m) {
    const t = templateById.value.get(last.template_id)
    const a = assetById.value.get(last.asset_id!)
    if (!t || !t.active || (a && ["retired", "disposed"].includes(a.status as string))) continue
    const age = ageDays(last.inspection_date)
    out.push({ key, assetId: last.asset_id!, template: t, last, age, overdue: age > (INSP_GRACE_DAYS[t.frequency] ?? 8), checkedToday: last.inspection_date === todayIso })
  }
  return out
})
const overdue = computed(() => tracks.value.filter((t) => t.overdue).sort((a, b) => b.age - a.age))
const latest = computed(() => tracks.value.filter((t) => !t.overdue).sort((a, b) => stamp(b.last).localeCompare(stamp(a.last))))

// Machines that have a checklist for their kind but have never been inspected
const neverChecked = computed(() => {
  const tracked = new Set(tracks.value.map((t) => t.assetId))
  const inspected = new Set((inspections.value ?? []).map((i) => i.asset_id))
  return (assets.value ?? [])
    .filter((a) => !["retired", "disposed"].includes(a.status as string) && !tracked.has(a.asset_id) && !inspected.has(a.asset_id))
    .filter((a) => (templates.value ?? []).some((t) => t.active && t.asset_type === a.category))
    .sort((a, b) => (site(a.asset_id) ?? "").localeCompare(site(b.asset_id) ?? "") || (a.alias || a.asset_id).localeCompare(b.alias || b.asset_id, undefined, { numeric: true }))
})
const showNever = ref(false)

// ── Failing again and again ────────────────────────────────────
interface Repeat { key: string; assetId: string; itemId: number; question: string; critical: boolean; fails: number; checks: number; lastFailResultId?: number; woId?: number }
const repeats = computed<Repeat[]>(() => {
  const since = new Date(today); since.setDate(since.getDate() - INSP_REPEAT_WINDOW_DAYS)
  const sinceIso = `${since.getFullYear()}-${String(since.getMonth() + 1).padStart(2, "0")}-${String(since.getDate()).padStart(2, "0")}`
  const recent = (inspections.value ?? []).filter((i) => i.submitted && i.asset_id && i.inspection_date >= sinceIso)
    .sort((a, b) => stamp(a).localeCompare(stamp(b)))
  const m = new Map<string, Repeat>()
  for (const insp of recent) {
    for (const r of idx.value.resultsByInspection.get(insp.id!) ?? []) {
      const item = r.template_item_id != null ? idx.value.itemById.get(r.template_item_id) : undefined
      if (!item || r.result === "na") continue
      const k = `${insp.asset_id}|${item.id}`
      if (!m.has(k)) m.set(k, { key: k, assetId: insp.asset_id!, itemId: item.id!, question: item.question, critical: item.is_critical, fails: 0, checks: 0 })
      const rep = m.get(k)!
      rep.checks++
      if (r.result === "fail") { rep.fails++; rep.lastFailResultId = r.id }
      if (r.work_order_id) rep.woId = r.work_order_id
    }
  }
  const woOpen = (id?: number) => { const w = id ? woById.value.get(id) : undefined; return !!w && !WO_DONE.includes(w.status) }
  return [...m.values()]
    .filter((r) => r.fails >= INSP_REPEAT_MIN)
    // A fixed problem stops repeating: drop it once its work order is done and it has passed since
    .filter((r) => !(r.woId && !woOpen(r.woId) && r.fails < r.checks))
    .sort((a, b) => Number(b.critical) - Number(a.critical) || b.fails - a.fails)
})
function repeatLine(r: Repeat) {
  const bits = [`Failed ${r.fails} of ${r.checks} checks`]
  if (r.critical) bits.push("Critical")
  const w = r.woId ? woById.value.get(r.woId) : undefined
  bits.push(w ? `WO ${r.woId}, ${(woStatusLabel[w.status] ?? w.status).toLowerCase()}` : "No work order")
  return bits.join(". ")
}

// ── Headline ───────────────────────────────────────────────────
const headline = computed(() => {
  const r = repeats.value[0]
  if (r) {
    const what = inspShortQuestion(r.question).toLowerCase()
    const lead = `${machine(r.assetId)} failed “${what}” in ${r.fails} inspections this month.`
    return r.woId ? lead : `${lead} No work order has been raised for it.`
  }
  if (overdue.value.length) {
    const o = overdue.value[0]
    return overdue.value.length === 1
      ? `${machineAndSite(o.assetId)} hasn't had its ${inspTemplateLower(o.template)} in ${woSpan(o.age)}.`
      : `${overdue.value.length} machines are overdue an inspection.`
  }
  return tracks.value.length ? "Every machine on a checklist is up to date." : "No inspections recorded yet."
})
const subline = computed(() => {
  const parts: string[] = []
  const todays = latest.value.filter((t) => t.checkedToday)
  if (todays.length) {
    const names = [...new Set(todays.map((t) => machine(t.assetId)))]
    parts.push(names.length <= 3 ? `${names.join(" and ")} ${plural(names.length, "was", "were")} checked today.` : `${names.length} machines were checked today.`)
  } else if (tracks.value.length) parts.push("Nothing has been checked today yet.")
  if (repeats.value.length && overdue.value.length) {
    const o = overdue.value
    parts.push(o.length === 1
      ? `${machineAndSite(o[0].assetId)} hasn't been checked since ${shortDate(o[0].last.inspection_date)}.`
      : `${o.length} machines are overdue a check, the longest since ${shortDate(o[0].last.inspection_date)}.`)
  }
  return parts.join(" ")
})

// ── History, by day ────────────────────────────────────────────
const search = ref("")
const machineFilter = ref<string | null>(null)
const machineOptions = computed(() => {
  const ids = [...new Set((inspections.value ?? []).map((i) => i.asset_id).filter(Boolean))] as string[]
  return [{ label: "All machines", value: null as string | null }, ...ids.map((id) => ({ label: machine(id), value: id as string | null })).sort((a, b) => a.label.localeCompare(b.label))]
})
const failed = (i: Inspection) => inspFailedItems(i.id, idx.value)
/** The result the inspector chose; a pass with failed items reads as "items to fix". */
function outcomeOf(i: Inspection): InspOutcome {
  if (i.overall_result === "fail") return "fail"
  if (i.overall_result === "na") return "na"
  return failed(i).length ? "pass_with_fails" : "pass"
}
function tileOf(i: Inspection) {
  if (!i.submitted) return "ring-1 ring-inset ring-ink-2"
  const o = outcomeOf(i)
  return o === "fail" ? "bg-down" : o === "pass_with_fails" ? "bg-attn" : o === "pass" ? "bg-run" : "ring-1 ring-inset ring-ink-2"
}
function matches(i: Inspection) {
  if (machineFilter.value && i.asset_id !== machineFilter.value) return false
  const q = search.value.trim().toLowerCase()
  if (!q) return true
  return [i.inspection_no, machine(i.asset_id), i.asset_id, site(i.asset_id), i.notes, templateById.value.get(i.template_id)?.name, ...failed(i).map((f) => f.question)]
    .some((s) => (s ?? "").toLowerCase().includes(q))
}
const filtering = computed(() => !!search.value.trim() || !!machineFilter.value)
function clearFilters() { search.value = ""; machineFilter.value = null }
const DAYS_SHOWN = 14
const showAllDays = ref(false)
const days = computed(() => {
  const m = new Map<string, Inspection[]>()
  for (const i of inspections.value ?? []) {
    if (!matches(i)) continue
    const d = i.inspection_date
    if (!m.has(d)) m.set(d, [])
    m.get(d)!.push(i)
  }
  return [...m.entries()].sort(([a], [b]) => b.localeCompare(a))
    .map(([d, list]) => ({ d, list: list.sort((a, b) => stamp(b).localeCompare(stamp(a))) }))
})
const shownDays = computed(() => (showAllDays.value || filtering.value ? days.value : days.value.slice(0, DAYS_SHOWN)))
const dayLabel = (d: string) => (d === todayIso ? "Today" : ageDays(d) === 1 ? "Yesterday" : woParseDay(d)!.toLocaleDateString("default", { weekday: "long", month: "short", day: "numeric", ...(d.slice(0, 4) !== todayIso.slice(0, 4) ? { year: "numeric" } : {}) }))
const drafts = computed(() => (inspections.value ?? []).filter((i) => !i.submitted))

function resultLine(i: Inspection) {
  const f = failed(i)
  const tpl = inspTemplateLower(templateById.value.get(i.template_id))
  const when = inspTime(i.inspection_time)
  const lead = [tpl, when].filter(Boolean).join(", ")
  if (!i.submitted) return { lead, text: "Draft, not submitted.", tone: "text-ink-2" }
  if (f.length) {
    const names = f.slice(0, 2).map((x) => inspShortQuestion(x.question).toLowerCase()).join(" and ")
    const more = f.length > 2 ? ` and ${f.length - 2} more` : ""
    const hard = outcomeOf(i) === "fail"
    return { lead, text: `${hard ? "Failed" : "Passed, with items to fix"}: ${names}${more}.`, tone: hard ? "text-down" : "text-attn-ink" }
  }
  if (outcomeOf(i) === "na") return { lead, text: "Marked N/A.", tone: "text-ink-2" }
  return { lead, text: outcomeOf(i) === "fail" ? "Failed." : "Passed.", tone: "text-ink-2" }
}
function trackLine(t: Track) {
  const r = resultLine(t.last)
  const a = assetById.value.get(t.assetId)
  const when = t.checkedToday ? `today${inspTime(t.last.inspection_time) ? ` ${inspTime(t.last.inspection_time)}` : ""}` : shortDate(t.last.inspection_date)
  return { when, text: r.text.replace(/\.$/, "") + (isDown(a) ? ". Machine is down." : "."), tone: r.tone }
}
const trackTile = (t: Track) => tileOf(t.last)

// ── Records ────────────────────────────────────────────────────
const showInsp = ref(false)
const inspMounted = ref(false)
const inspId = ref<number | null>(null)
const inspPrefill = ref<Partial<Inspection> | undefined>()
function openInspection(id: number | null, prefill?: Partial<Inspection>) { inspId.value = id; inspPrefill.value = prefill; inspMounted.value = true; showInsp.value = true }
function start(t?: { assetId: string; template: InspectionTemplate }) { openInspection(null, t ? { asset_id: t.assetId, template_id: t.template.id } : undefined) }
async function onInspSaved() { await Promise.all([refresh(), refreshResults()]) }

const showWo = ref(false)
const woMounted = ref(false)
const woId = ref<number | null>(null)
const woPrefill = ref<Partial<WorkOrder> | undefined>()
const linking = ref<Repeat | null>(null)
const actionError = ref<string | null>(null)
function openWo(id: number) { linking.value = null; woPrefill.value = undefined; woId.value = id; woMounted.value = true; showWo.value = true }
/** A work order for a recurring failure, linked to its latest failed answer once it's saved. */
function makeWorkOrder(r: Repeat) {
  linking.value = r
  woId.value = null
  woPrefill.value = {
    asset_id: r.assetId,
    description: `${inspShortQuestion(r.question)}: failing inspections`,
    notes: `Failed ${r.fails} of the last ${r.checks} inspection checks.`,
    priority: r.critical ? "High" : "Medium",
    typ: "corrective",
    planned: false,
  }
  woMounted.value = true
  showWo.value = true
}
async function onWoSaved(w: WorkOrder) {
  const r = linking.value
  linking.value = null
  const res = r?.lastFailResultId != null ? (allResults.value ?? []).find((x) => x.id === r.lastFailResultId) : undefined
  if (res?.id && w.work_order_id) {
    try { await updateResult(res.id, { ...res, work_order_id: w.work_order_id }) }
    catch { actionError.value = `Work order ${w.work_order_id} was made, but it couldn't be linked to the failed check. Open the inspection to link it.` }
  }
  await Promise.all([refreshResults(), refreshWos()])
}

// Blank checklists to fill in by hand
const blankMenu = computed(() => blankSheets(templates.value ?? []).map((s) => ({
  label: s.label,
  onSelect: () => {
    actionError.value = printBlankSheet(s, allItems.value ?? []) ? null : "The browser blocked the print window. Allow pop-ups for this site and try again."
  },
})))

// /inspections?open=12 opens that inspection; ?new=1 starts one (with &asset=ID to pick the machine).
onMounted(() => {
  const q = route.query
  if (Number(q.open)) openInspection(Number(q.open))
  else if (q.new) openInspection(null, q.asset ? { asset_id: String(q.asset) } : undefined)
  if (q.open || q.new) router.replace({ query: { ...q, open: undefined, new: undefined, asset: undefined } })
})
</script>

<template>
  <div class="mx-auto w-full max-w-5xl text-ink">

    <!-- Headline -->
    <div class="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div class="max-w-3xl">
        <h1 class="font-display text-2xl font-semibold leading-tight sm:text-[1.75rem]">{{ headline }}</h1>
        <p v-if="subline" class="mt-0.5 text-sm text-ink-2">{{ subline }}</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <UDropdownMenu v-if="blankMenu.length" :items="blankMenu" :content="{ align: 'end' }">
          <UButton icon="i-heroicons-printer" variant="outline" color="neutral">Print a blank checklist</UButton>
        </UDropdownMenu>
        <UButton icon="i-heroicons-plus" @click="start()">Start an inspection</UButton>
      </div>
    </div>

    <div class="mb-3 flex gap-5 border-b border-rule" role="tablist" aria-label="View">
      <button
        v-for="t in [{ v: 'machines', l: 'Machines' }, { v: 'history', l: 'History' }]" :key="t.v"
        type="button" role="tab" :aria-selected="view === t.v"
        :class="[tabBase, view === t.v ? 'border-ink text-ink' : 'border-transparent text-ink-2 hover:text-ink']"
        @click="view = t.v as View"
      >{{ t.l }}</button>
    </div>

    <p v-if="actionError" class="mb-3 rounded-[4px] bg-down/10 px-3 py-2 text-sm text-down" role="alert">{{ actionError }}</p>

    <!-- Machines -->
    <div v-if="view === 'machines'" class="rounded-md bg-panel">
      <section v-if="repeats.length" aria-labelledby="insp-repeat">
        <h2 id="insp-repeat" class="px-3 pb-1.5 pt-2.5 text-[13px] text-ink-2">Failing again and again, last {{ INSP_REPEAT_WINDOW_DAYS }} days</h2>
        <ul>
          <li v-for="r in repeats" :key="r.key" class="flex flex-col gap-2 border-t border-rule px-3 py-2.5 sm:flex-row sm:items-center sm:gap-3">
            <div class="flex min-w-0 flex-1 items-start gap-3">
              <span class="mt-1.5 h-3 w-3 shrink-0 rounded-[2px]" :class="r.woId ? 'ring-1 ring-inset ring-ink-2' : r.critical ? 'bg-down' : 'bg-attn'" aria-hidden="true" />
              <span class="min-w-0">
                <span class="block text-[14px]"><span class="font-medium">{{ inspShortQuestion(r.question) }}</span> <span class="text-ink-2">on {{ machine(r.assetId) }}</span></span>
                <span class="block text-[13px] text-ink-2">{{ repeatLine(r) }}.</span>
              </span>
            </div>
            <div class="shrink-0 pl-6 sm:pl-0">
              <UButton v-if="r.woId" size="sm" variant="ghost" color="neutral" @click="openWo(r.woId)">Open WO {{ r.woId }}</UButton>
              <UButton v-else size="sm" variant="outline" color="neutral" @click="makeWorkOrder(r)">Make work order</UButton>
            </div>
          </li>
        </ul>
      </section>

      <section v-if="overdue.length" :class="repeats.length ? 'border-t border-rule' : ''" aria-labelledby="insp-due">
        <h2 id="insp-due" class="px-3 pb-1.5 pt-2.5 text-[13px] text-ink-2">Overdue a check, {{ overdue.length }}</h2>
        <ul>
          <li v-for="t in overdue" :key="t.key" class="flex items-center gap-3 border-t border-rule px-3 py-2.5">
            <span class="h-3 w-3 shrink-0 self-start rounded-[2px] bg-attn mt-1.5" aria-hidden="true" />
            <button type="button" class="min-w-0 flex-1 cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plan" @click="openInspection(t.last.id!)">
              <span class="block text-[14px]"><span class="font-medium">{{ machineAndSite(t.assetId) }}</span> <span class="text-ink-2">{{ inspTemplateLower(t.template) }}</span></span>
              <span class="block text-[13px] text-attn-ink">Last checked {{ shortDate(t.last.inspection_date) }}, {{ woSpan(t.age) }} ago</span>
            </button>
            <UButton size="sm" variant="outline" color="neutral" class="shrink-0" @click="start(t)">Start</UButton>
          </li>
        </ul>
      </section>

      <section :class="repeats.length || overdue.length ? 'border-t border-rule' : ''" aria-labelledby="insp-latest">
        <h2 id="insp-latest" class="px-3 pb-1.5 pt-2.5 text-[13px] text-ink-2">Latest check on each machine</h2>
        <ul v-if="latest.length">
          <li v-for="t in latest" :key="t.key" class="flex items-center gap-3 border-t border-rule px-3 py-2">
            <button type="button" class="flex min-w-0 flex-1 cursor-pointer items-start gap-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plan" @click="openInspection(t.last.id!)">
              <span class="mt-1.5 h-3 w-3 shrink-0 rounded-[2px]" :class="trackTile(t)" aria-hidden="true" />
              <span class="min-w-0">
                <span class="block text-[14px]"><span class="font-medium">{{ machineAndSite(t.assetId) }}</span> <span class="text-ink-2">{{ inspTemplateLower(t.template) }}, {{ trackLine(t).when }}</span></span>
                <span class="block text-[13px]" :class="trackLine(t).tone">{{ trackLine(t).text }}</span>
              </span>
            </button>
            <UButton v-if="!t.checkedToday" size="sm" variant="ghost" color="neutral" class="shrink-0" @click="start(t)">Start</UButton>
          </li>
        </ul>
        <p v-else class="border-t border-rule px-4 py-8 text-center text-sm text-ink-2">No machine has been inspected recently. Start an inspection to put one on a checklist.</p>
      </section>

      <section v-if="neverChecked.length" class="border-t border-rule" aria-labelledby="insp-never">
        <h2 id="insp-never">
          <button
            type="button" :aria-expanded="showNever"
            class="flex w-full cursor-pointer items-center justify-between px-3 py-2.5 text-left text-[13px] text-ink-2 hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan"
            @click="showNever = !showNever"
          >
            <span>Never inspected, {{ neverChecked.length }} machines with a checklist for their kind</span>
            <UIcon :name="showNever ? 'i-heroicons-chevron-up' : 'i-heroicons-chevron-down'" class="h-4 w-4" aria-hidden="true" />
          </button>
        </h2>
        <ul v-if="showNever">
          <li v-for="a in neverChecked" :key="a.asset_id" class="flex items-center gap-3 border-t border-rule px-3 py-1.5 text-[13px]">
            <span class="min-w-0 flex-1 truncate"><span class="text-ink">{{ a.alias || a.asset_id }}</span><span class="text-ink-2">, {{ site(a.asset_id) ?? "no site" }}</span></span>
            <button type="button" class="shrink-0 cursor-pointer text-plan hover:underline" @click="openInspection(null, { asset_id: a.asset_id })">Start</button>
          </li>
        </ul>
      </section>
    </div>

    <!-- History -->
    <div v-else>
      <div class="mb-3 grid grid-cols-1 gap-2 sm:flex">
        <UInput v-model="search" placeholder="Search machine, checklist, failed item or notes" leading-icon="i-heroicons-magnifying-glass" aria-label="Search inspections" class="sm:min-w-64 sm:flex-1" />
        <USelectMenu v-model="machineFilter" :items="machineOptions" value-key="value" aria-label="Machine" class="sm:w-56" />
      </div>
      <p v-if="drafts.length && !filtering" class="mb-3 text-sm text-ink-2">
        {{ drafts.length }} {{ plural(drafts.length, "inspection is", "inspections are") }} still a draft:
        <template v-for="(d, n) in drafts" :key="d.id"><button type="button" class="cursor-pointer text-plan hover:underline" @click="openInspection(d.id!)">{{ machine(d.asset_id) }}, {{ shortDate(d.inspection_date) }}</button>{{ n < drafts.length - 1 ? "; " : "." }}</template>
      </p>
      <div class="rounded-md bg-panel">
        <section v-for="(g, n) in shownDays" :key="g.d" :class="n ? 'border-t border-rule' : ''" :aria-labelledby="`insp-day-${g.d}`">
          <h2 :id="`insp-day-${g.d}`" class="px-3 pb-1.5 pt-2.5 text-[13px] text-ink-2"><span class="font-display text-[15px] font-semibold text-ink">{{ dayLabel(g.d) }}</span>, {{ g.list.length }} {{ plural(g.list.length, "inspection", "inspections") }}</h2>
          <ul>
            <li v-for="i in g.list" :key="i.id" class="border-t border-rule">
              <button type="button" class="flex w-full cursor-pointer items-start gap-3 px-3 py-2 text-left hover:bg-ground/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan" @click="openInspection(i.id!)">
                <span class="mt-1.5 h-3 w-3 shrink-0 rounded-[2px]" :class="tileOf(i)" aria-hidden="true" />
                <span class="min-w-0 flex-1">
                  <span class="block text-[14px]"><span class="font-medium">{{ machine(i.asset_id) }}</span> <span class="text-ink-2">{{ resultLine(i).lead }}</span></span>
                  <span class="block text-[13px]" :class="resultLine(i).tone">{{ resultLine(i).text }}<span v-if="i.notes" class="ml-1 text-ink-2">{{ i.notes }}</span></span>
                </span>
              </button>
            </li>
          </ul>
        </section>
        <div v-if="!shownDays.length" class="px-4 py-8 text-center text-sm text-ink-2">
          <template v-if="filtering">
            No inspections match these filters.
            <button type="button" class="ml-1 cursor-pointer text-plan hover:underline" @click="clearFilters">Clear filters</button>
          </template>
          <template v-else>No inspections yet. Start one from a machine's checklist.</template>
        </div>
        <button
          v-if="!filtering && days.length > DAYS_SHOWN"
          type="button" :aria-expanded="showAllDays"
          class="flex w-full cursor-pointer items-center justify-between border-t border-rule px-3 py-2.5 text-left text-[13px] text-ink-2 hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan"
          @click="showAllDays = !showAllDays"
        >
          <span>{{ showAllDays ? "Show only the last two weeks" : `Earlier days, ${days.length - DAYS_SHOWN}` }}</span>
          <UIcon :name="showAllDays ? 'i-heroicons-chevron-up' : 'i-heroicons-chevron-down'" class="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>

    <InspectionModal v-if="inspMounted" v-model:open="showInsp" :inspection-id="inspId" :prefill="inspPrefill" @saved="onInspSaved" @deleted="onInspSaved" />
    <WorkOrderModal v-if="woMounted" v-model:open="showWo" :work-order-id="woId" :prefill="woPrefill" @saved="onWoSaved" />
  </div>
</template>
