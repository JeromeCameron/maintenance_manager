<script setup lang="ts">
import type { Asset, Attachment, AssetModel, AssetScores, AssetPM, PmPlans, WorkOrder, Downtime, Inspection, Issue, Invoice } from "~/types"

const props = defineProps<{ assetId: string | null }>()
const open = defineModel<boolean>("open", { default: false })
const emit = defineEmits<{ saved: [asset: Asset]; deleted: [assetId: string] }>()

const { isAdmin } = useAuth()
const { getOne, update, remove, getScoreByAsset, createScore, updateScore, getWorkOrders, getDowntimes, getInspections, getAvailability30d } = useAssets()
const { getOne: getModelOne } = useAssetModels()
const { getByAsset: getIssuesByAsset, update: updateIssue } = useIssues()
const { getAll: getLocations } = useLocations()
const { getPMsByAsset, getPlans } = useMaintenance()
const { criticalityTotal, getCriticalityTier, getRiskFlag } = useCriticality()

const { data: locations } = await useAsyncData("locations-select", () => getLocations())
const locationOptions = computed(() => (locations.value ?? []).map((l) => ({ label: l.name, value: l.location_id })))

// ── Vocabulary ─────────────────────────────────────────────────
const statusChoices = [
  { value: "operational", label: "Running" },
  { value: "maintenance", label: "In maintenance" },
  { value: "out_of_service", label: "Out of service" },
  { value: "retired", label: "Retired" },
  { value: "disposed", label: "Disposed" },
] as const
const statusLabel = (s?: string) => statusChoices.find((c) => c.value === s)?.label ?? (s ?? "").replace(/_/g, " ")
const humanize = (s?: string | null) => (s ? s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " ") : "")

const tileClass: Record<string, string> = {
  operational: "bg-run text-white",
  maintenance: "bg-attn text-[#3A2800]",
  out_of_service: "bg-down text-white outline-2 outline-offset-2 outline-down",
}
const typeLetter: Record<string, string> = { baler: "B", forklift: "F", scale: "S", conveyor: "C", bobcat: "K" }

const categoryOptions = ["baler", "conveyor", "bobcat", "forklift", "scale"].map((c) => ({ label: humanize(c), value: c }))
const ownershipOptions = ["owned", "rented", "leased"].map((o) => ({ label: humanize(o), value: o }))
const validSubStatuses: Record<string, string[]> = {
  operational:    ["watch_list", "limited_duty", "pending_inspection"],
  maintenance:    ["in_repair", "awaiting_parts", "pending_inspection"],
  out_of_service: ["in_repair", "awaiting_parts", "pending_inspection"],
}

// ── Criticality reference ──────────────────────────────────────
const scoreFields = [
  { key: "safety_score" as const, label: "Safety and compliance", question: "Could failure cause injury, environmental harm or a regulatory breach?",
    levels: ["No safety or compliance impact", "Minor safety risk, manageable", "Significant risk requiring controls", "Severe safety, environmental or regulatory risk"] },
  { key: "operational_score" as const, label: "Operational impact", question: "Does failure stop or severely limit operations?",
    levels: ["Minimal impact", "Reduced efficiency", "Partial stoppage", "Full stoppage"] },
  { key: "backup_score" as const, label: "Backup availability", question: "Is there a spare or workaround?",
    levels: ["Immediate backup available", "Limited or shared backup", "No backup available"] },
  { key: "repair_score" as const, label: "Repair complexity", question: "Does repair take long or need specialised parts or skills?",
    levels: ["Quick repair, under 4 hours", "Moderate repair, same day", "Long repair, multi-day or specialist"] },
  { key: "usage_score" as const, label: "Equipment usage", question: "How hard and how often is it used?",
    levels: ["Low, under 100 h a month", "Medium, 100–200 h a month", "High, over 200 h a month"] },
]

// ── State ──────────────────────────────────────────────────────
const original = ref<Asset | null>(null)
const form = ref<Partial<Asset>>({})
const activeTab = ref<"overview" | "performance" | "history" | "files" | "criticality">("overview")
const files = ref<Attachment[]>([])
const loadingAsset = ref(false)
const loadError = ref<string | null>(null)

const editing = ref(false)
const savingEdit = ref(false)
const editError = ref<string | null>(null)

const modelData = ref<AssetModel | null>(null)
const scoresData = ref<AssetScores | null>(null)
const editingScores = ref(false)
const scoresForm = ref<Partial<AssetScores>>({})
const savingScores = ref(false)
const scoresError = ref<string | null>(null)

const workOrdersData = ref<WorkOrder[]>([])
const downtimeData = ref<Downtime[]>([])
const inspectionsData = ref<Inspection[]>([])
const issuesData = ref<Issue[]>([])
const pmsData = ref<AssetPM[]>([])
const planNames = ref<Record<string, string>>({})
const availability30d = ref<number | null>(null)
const recordError = ref<string | null>(null)

// ── Dates ──────────────────────────────────────────────────────
function parseDay(v?: string | null): Date | null {
  if (!v) return null
  const [y, m, d] = v.slice(0, 10).split("-").map(Number)
  return y && m && d ? new Date(y, m - 1, d) : null
}
const fmtDay = (v?: string | null) => parseDay(v)?.toLocaleDateString("default", { day: "numeric", month: "short" }) ?? "—"
const fmtDayYear = (v?: string | null) => parseDay(v)?.toLocaleDateString("default", { day: "numeric", month: "short", year: "numeric" }) ?? "Not recorded"
const daysSince = (d: Date) => Math.floor((Date.now() - d.getTime()) / 86_400_000)
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

// ── Derived: header ────────────────────────────────────────────
const closedStatuses = ["completed", "cancelled", "closed"]
const priorityRank: Record<string, number> = { High: 0, Medium: 1, Low: 2 }
const openWorkOrders = computed(() =>
  workOrdersData.value
    .filter((w) => !closedStatuses.includes(w.status))
    .sort((a, b) => (priorityRank[a.priority] ?? 3) - (priorityRank[b.priority] ?? 3)))

const upcomingPMs = computed(() =>
  pmsData.value
    .filter((p) => p.active && p.next_service)
    .sort((a, b) => (a.next_service ?? "").localeCompare(b.next_service ?? ""))
    .slice(0, 3))

const openDowntime = computed(() =>
  downtimeData.value
    .filter((d) => !d.end_date && d.start_date)
    .sort((a, b) => (b.start_date ?? "").localeCompare(a.start_date ?? ""))[0] ?? null)

const model3d = computed(() => model3dForAsset(original.value))
const displayName = computed(() => original.value?.alias || original.value?.asset_id || "")
const subtitle = computed(() => {
  const a = original.value
  if (!a) return ""
  const loc = (locations.value ?? []).find((l) => l.location_id === a.location_id)?.name
  return [a.alias ? a.asset_id : null, [a.manufacturer, a.model_no].filter(Boolean).join(" "), loc].filter(Boolean).join(", ")
})
const tileLabel = computed(() => {
  const a = original.value
  if (!a) return ""
  return `${typeLetter[a.category] ?? a.category.charAt(0).toUpperCase()}${a.alias?.match(/(\d+)\s*$/)?.[1] ?? ""}`
})

const statusSentence = computed(() => {
  const a = original.value
  if (!a) return { lead: "", rest: "", tone: "" }
  const wo = openWorkOrders.value[0]
  const reason = wo?.description || openDowntime.value?.details || ""
  const sub = a.sub_status ? humanize(a.sub_status).toLowerCase() : ""
  const rest = [reason, sub].filter(Boolean).join(", ")
  if (a.status === "out_of_service" || a.status === "maintenance") {
    const start = parseDay(openDowntime.value?.start_date)
    const word = a.status === "maintenance" ? "In maintenance" : "Down"
    const lead = start ? `${word} ${daysSince(start)} ${plural(daysSince(start), "day", "days")}.` : `${statusLabel(a.status)}.`
    return { lead, rest, tone: a.status === "maintenance" ? "text-attn-ink" : "text-down" }
  }
  if (a.status === "operational") {
    const pm = upcomingPMs.value[0]
    const next = pm ? `Next service: ${planNames.value[pm.pm_plan_id ?? ""] ?? pm.pm_plan_id}, due ${fmtDay(pm.next_service)}.` : ""
    return { lead: "Running.", rest: [sub && humanize(sub), next].filter(Boolean).join(". "), tone: "text-run" }
  }
  return { lead: `${statusLabel(a.status)}.`, rest: "", tone: "text-ink-2" }
})

// ── Derived: stats ─────────────────────────────────────────────
const failures6m = computed(() => {
  const since = new Date()
  since.setMonth(since.getMonth() - 6)
  return downtimeData.value.filter((d) => !d.planned && (parseDay(d.start_date) ?? new Date(0)) >= since).length
})
const scoreTotal = computed(() => (scoresData.value ? criticalityTotal(scoresData.value) : null))
const tier = computed(() => (scoreTotal.value == null ? null : getCriticalityTier(scoreTotal.value)))

// ── Derived: history timeline ──────────────────────────────────
type EventKind = "wo" | "downtime" | "inspection" | "issue"
interface TimelineEvent { key: string; id: number; date: string; kind: EventKind; dot: string; text: string; meta?: string }

const timeline = computed<TimelineEvent[]>(() => {
  const ev: TimelineEvent[] = []
  for (const w of workOrdersData.value) {
    const done = closedStatuses.includes(w.status)
    ev.push({
      key: `wo-${w.work_order_id}`, id: w.work_order_id!, kind: "wo",
      date: (done ? w.date_completed : w.issue_date) ?? w.issue_date ?? "",
      dot: done ? "bg-plan" : "ring-[1.5px] ring-inset ring-plan",
      text: `WO ${w.work_order_id} ${done ? humanize(w.status).toLowerCase() : "opened"}: ${w.description || humanize(w.typ)}`,
      meta: done ? undefined : `${w.priority} priority, ${humanize(w.status).toLowerCase()}`,
    })
  }
  for (const d of downtimeData.value) {
    ev.push({
      key: `dt-${d.downtime_id}`, id: d.downtime_id!, kind: "downtime", date: d.start_date ?? "",
      dot: d.planned ? "bg-ink-2" : "bg-down",
      text: `${d.planned ? "Planned stop" : "Stopped"}${d.details ? `: ${d.details}` : ""}`,
      meta: [d.downtime_hours != null ? `${d.downtime_hours.toFixed(1)} h${d.end_date ? "" : " so far"}` : null,
        d.component_affected, d.repeat_failure ? "repeat failure" : null, d.temporary_fix ? "temporary fix" : null].filter(Boolean).join(", "),
    })
  }
  for (const i of inspectionsData.value) {
    ev.push({
      key: `in-${i.id}`, id: i.id!, kind: "inspection", date: i.inspection_date,
      dot: i.overall_result === "fail" ? "bg-down" : "ring-[1.5px] ring-inset ring-ink-2",
      text: `Inspection ${i.overall_result === "pass" ? "passed" : i.overall_result === "fail" ? "failed" : "recorded"}: ${i.inspection_no}`,
    })
  }
  for (const s of issuesData.value) {
    ev.push({
      key: `is-${s.id}`, id: s.id!, kind: "issue", date: s.reported_at ?? "",
      dot: "bg-attn",
      text: `Issue reported: ${s.description}`,
      meta: `${humanize(s.severity)} severity, ${humanize(s.status).toLowerCase()}`,
    })
  }
  return ev.filter((e) => e.date).sort((a, b) => b.date.localeCompare(a.date))
})

const historyFilter = ref<"all" | EventKind>("all")
const historyFilters = computed(() => [
  { value: "all" as const, label: "All", count: timeline.value.length },
  { value: "wo" as const, label: "Work orders", count: workOrdersData.value.length },
  { value: "downtime" as const, label: "Downtime", count: downtimeData.value.length },
  { value: "inspection" as const, label: "Inspections", count: inspectionsData.value.length },
  { value: "issue" as const, label: "Issues", count: issuesData.value.length },
].filter((f) => f.value === "all" || f.count > 0))
const filteredTimeline = computed(() =>
  historyFilter.value === "all" ? timeline.value : timeline.value.filter((e) => e.kind === historyFilter.value))

// ── Spec sheet rows ────────────────────────────────────────────
const specRows = computed(() => {
  const a = original.value
  if (!a) return []
  const m = modelData.value
  const rows: [string, string][] = [
    ["Status", [statusLabel(a.status), a.sub_status ? humanize(a.sub_status).toLowerCase() : ""].filter(Boolean).join(", ")],
    ["Type", humanize(a.category)],
    ["Model", [a.manufacturer, a.model_no].filter(Boolean).join(" ") + (a.yr ? `, ${a.yr}` : "")],
    ["Serial", a.serial_no || "Not recorded"],
    ["In service", fmtDayYear(a.date_in_service)],
    ["Ownership", humanize(a.owned)],
  ]
  if (m) {
    if (m.baler_type || m.baler_size) rows.push(["Baler", [humanize(m.baler_type), m.baler_size].filter(Boolean).join(", ")])
    if (m.bale_weight || m.bale_time) rows.push(["Bale", [m.bale_weight ? `${m.bale_weight.toLocaleString()} lb` : null, m.bale_time ? `${m.bale_time} min` : null].filter(Boolean).join(" in ")])
    if (m.bale_size) rows.push(["Bale size", m.bale_size])
    if (m.ram_force) rows.push(["Ram force", `${m.ram_force} kN`])
  }
  return rows
})

// ── Load ───────────────────────────────────────────────────────
/** Everything recorded against the asset */
async function fetchRecords(asset: Asset) {
  const id = asset.asset_id
  const [scores, wos, downtimes, inspections, issues, model, avail, pms, plans] = await Promise.all([
    getScoreByAsset(id).catch(() => null),
    getWorkOrders(id).catch(() => []),
    getDowntimes(id).catch(() => []),
    getInspections(id).catch(() => []),
    getIssuesByAsset(id).catch(() => []),
    (asset.category === "baler" && asset.model_no) ? getModelOne(asset.model_no).catch(() => null) : Promise.resolve(null),
    getAvailability30d(id).catch(() => null),
    getPMsByAsset(id).catch(() => [] as AssetPM[]),
    getPlans().catch(() => [] as PmPlans[]),
  ])

  scoresData.value = scores
  workOrdersData.value = wos ?? []
  downtimeData.value = downtimes ?? []
  inspectionsData.value = inspections ?? []
  issuesData.value = issues ?? []
  modelData.value = model
  availability30d.value = avail?.availability ?? null
  pmsData.value = pms ?? []
  planNames.value = Object.fromEntries((plans ?? []).map((p) => [p.pm_id, p.description || p.pm_id]))
}

async function load(id: string) {
  loadingAsset.value = true
  loadError.value = null
  activeTab.value = "overview"
  historyFilter.value = "all"
  editing.value = false
  editError.value = null
  editingScores.value = false
  recordError.value = null
  try {
    const asset = await getOne(id)
    original.value = asset
    form.value = { ...asset }
    await fetchRecords(asset)
  } catch (e: unknown) {
    loadError.value = (e as { message?: string }).message ?? "This asset couldn't be loaded."
  } finally {
    loadingAsset.value = false
  }
}

watch(
  () => [open.value, props.assetId] as const,
  ([isOpen, id]) => { if (isOpen && id) load(id) },
  { immediate: true },
)

// ── Records opened from the history ────────────────────────────
// Each record window is only mounted the first time one of its kind is opened.
const record = reactive({
  wo:         { mounted: false, open: false, id: null as number | null },
  downtime:   { mounted: false, open: false, id: null as number | null },
  inspection: { mounted: false, open: false, id: null as number | null },
  issue:      { mounted: false, open: false, id: null as number | null },
  invoice:    { mounted: false, open: false, id: null as number | null },
  po:         { mounted: false, open: false, id: null as string | null },
})
const invoicePrefill = ref<Partial<Invoice> | undefined>()
/** Goes up each time the records are refreshed, so the Performance tab follows */
const recordsVersion = ref(0)
const woPrefill = ref<Partial<WorkOrder> | undefined>()
const linkingIssue = ref<Issue | null>(null)

let openedFrom: HTMLElement | null = null

function openRecord(kind: keyof typeof record, id: number | string | null) {
  recordError.value = null
  // From a row, not from a button inside another record
  if (!Object.values(record).some((r) => r.open)) openedFrom = document.activeElement as HTMLElement | null
  if (kind === "wo") { woPrefill.value = undefined; linkingIssue.value = null }
  if (kind === "invoice") invoicePrefill.value = undefined
  Object.assign(record[kind], { id, mounted: true, open: true })
}
/** A new work order filled from the issue; once it's saved, the issue is linked to it. */
function makeWorkOrder(i: Issue) {
  openRecord("wo", null)
  linkingIssue.value = i
  woPrefill.value = workOrderFromIssue(i)
}
function addInvoice(prefill: Partial<Invoice>) {
  openRecord("invoice", null)
  invoicePrefill.value = prefill
}
async function onWoSaved(w: WorkOrder) {
  recordsChanged = true
  const i = linkingIssue.value
  linkingIssue.value = null
  if (!i?.id || !w.work_order_id) return
  try { await updateIssue(i.id, { ...i, status: "converted", work_order_id: w.work_order_id }) }
  catch { recordError.value = `Work order ${w.work_order_id} was made, but the issue couldn't be linked to it. Open the issue and try again.` }
  await refreshRecords()
}

// Once a changed record is closed, bring the asset up to date without losing the tab, filter or scroll position.
// Waiting for the close matters: ending a stoppage can also set the asset running, after its own save.
let recordsChanged = false
const onRecordChanged = () => { recordsChanged = true }
watch(() => Object.values(record).some((r) => r.open), (anyOpen) => {
  if (anyOpen) return
  if (recordsChanged) refreshRecords()
  // Put the keyboard back on the row, once the closing window has let go of focus
  setTimeout(() => { if (document.activeElement === document.body) openedFrom?.focus({ preventScroll: true }) }, 300)
})
async function refreshRecords() {
  recordsChanged = false
  const id = props.assetId
  if (!id || !open.value) return
  try {
    const asset = await getOne(id)
    if (props.assetId !== id) return
    original.value = asset
    if (!editing.value) form.value = { ...asset }
    await fetchRecords(asset)
    recordsVersion.value++
    emit("saved", asset)
    // The page underneath may list these too
    await refreshNuxtData(["work-orders", "downtimes", "inspections", "issues"])
  } catch {
    recordError.value = "The change was saved, but this asset couldn't be refreshed. Close the asset and open it again."
  }
}

const recordRow = "group -mx-2 grid w-[calc(100%+1rem)] cursor-pointer rounded-[4px] px-2 py-2 text-left text-[13px] transition-colors hover:bg-ground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan"
const recordEye = "mt-0.5 h-4 w-4 text-ink-2/60 group-hover:text-ink group-focus-visible:text-ink"

// ── Edit details ───────────────────────────────────────────────
const subStatusOptions = computed(() => [
  { label: "None", value: null },
  ...(validSubStatuses[form.value.status ?? ""] ?? []).map((s) => ({ label: humanize(s), value: s })),
])

function startEdit() {
  form.value = { ...original.value }
  editError.value = null
  triedSave.value = false
  confirmingDelete.value = false
  editing.value = true
}
function cancelEdit() {
  form.value = { ...original.value }
  confirmingDelete.value = false
  editing.value = false
}

// ── Delete (admins, from edit mode, with confirmation) ─────────
const confirmingDelete = ref(false)
const deleting = ref(false)
async function confirmDelete() {
  if (!props.assetId) return
  deleting.value = true
  editError.value = null
  try {
    await remove(props.assetId)
    emit("deleted", props.assetId)
    open.value = false
  } catch (e: unknown) {
    editError.value = (e as { message?: string }).message ?? "This asset couldn't be deleted. Try again."
  } finally {
    deleting.value = false
    confirmingDelete.value = false
  }
}
function setStatus(s: string) {
  if (form.value.status === s) return
  form.value.status = s as Asset["status"]
  form.value.sub_status = null as unknown as undefined
}

const triedSave = ref(false)
const manufacturerMissing = computed(() => triedSave.value && !form.value.manufacturer?.trim())
const editErrorEl = ref<HTMLElement | null>(null)

function showEditError(msg: string) {
  editError.value = msg
  nextTick(() => editErrorEl.value?.scrollIntoView({ behavior: "smooth", block: "nearest" }))
}

function saveErrorMessage(e: unknown) {
  const err = e as { statusCode?: number; data?: { detail?: unknown } }
  const detail = err.data?.detail
  if (typeof detail === "string") return detail
  if (Array.isArray(detail)) return detail.map((d: { msg?: string }) => d.msg).filter(Boolean).join(" ") || "Some details aren't valid. Check the fields and try again."
  if (err.statusCode === 401 || err.statusCode === 403) return "Only an admin can change asset details."
  return "The server couldn't save these changes. Check the required fields and try again."
}

async function saveEdit() {
  if (!props.assetId) return
  triedSave.value = true
  if (!form.value.manufacturer?.trim()) {
    showEditError("Add the manufacturer. The asset can't be saved without one.")
    return
  }
  savingEdit.value = true
  editError.value = null
  try {
    const saved = (await update(props.assetId, form.value as Asset)) ?? (form.value as Asset)
    original.value = { ...saved }
    form.value = { ...saved }
    editing.value = false
    emit("saved", saved)
  } catch (e: unknown) {
    showEditError(saveErrorMessage(e))
  } finally {
    savingEdit.value = false
  }
}

// ── Criticality scores ─────────────────────────────────────────
function startScores() {
  scoresForm.value = scoresData.value ? { ...scoresData.value } : { asset_id: props.assetId ?? undefined }
  scoresError.value = null
  editingScores.value = true
}

async function saveScores() {
  if (!props.assetId) return
  savingScores.value = true
  scoresError.value = null
  try {
    scoresData.value = scoresData.value?.score_id
      ? await updateScore(scoresData.value.score_id, scoresForm.value as AssetScores)
      : await createScore({ ...scoresForm.value, asset_id: props.assetId } as AssetScores)
    editingScores.value = false
  } catch (e: unknown) {
    scoresError.value = (e as { message?: string }).message ?? "Scores couldn't be saved. Try again."
  } finally {
    savingScores.value = false
  }
}

const shownScores = computed<Partial<AssetScores>>(() => (editingScores.value ? scoresForm.value : scoresData.value ?? {}))
</script>

<template>
  <UModal v-model:open="open" :ui="{ content: 'max-w-4xl' }">
    <template #content>
      <div class="flex max-h-[88vh] min-h-[min(34rem,88vh)] w-full flex-col overflow-hidden rounded-lg bg-panel text-ink">

        <!-- Loading / error -->
        <div v-if="loadingAsset" class="flex h-72 items-center justify-center">
          <UIcon name="i-heroicons-arrow-path" class="h-6 w-6 animate-spin text-ink-2" />
          <span class="sr-only">Loading asset</span>
        </div>
        <div v-else-if="loadError" class="flex h-72 flex-col items-center justify-center gap-3 px-6 text-center">
          <p class="text-sm text-ink">{{ loadError }}</p>
          <UButton variant="outline" color="neutral" @click="assetId && load(assetId)">Try again</UButton>
        </div>

        <template v-else-if="original">
          <!-- Header -->
          <header class="flex shrink-0 flex-wrap items-start gap-x-4 gap-y-2 border-b border-rule px-5 py-4">
            <div
              class="flex h-11 w-11 shrink-0 items-center justify-center rounded-[4px] font-display text-[15px] font-semibold"
              :class="tileClass[original.status] ?? 'text-ink-2 ring-1 ring-inset ring-rule'"
              aria-hidden="true"
            >{{ tileLabel }}</div>
            <div class="min-w-0 flex-1">
              <h2 class="break-words font-display text-[1.375rem] sm:truncate font-semibold leading-tight">{{ displayName }}</h2>
              <p class="break-words text-[13px] text-ink-2 sm:truncate">{{ subtitle }}</p>
            </div>
            <!-- Below the status on phones, so the name keeps the width -->
            <div v-if="!editing" class="order-last flex basis-full items-center gap-1.5 sm:order-none sm:-mr-2.5 sm:shrink-0 sm:basis-auto">
              <UButton
                v-if="model3d" :to="model3dLink(model3d, { asset: original.asset_id })" variant="outline" color="neutral" size="sm"
                icon="i-heroicons-cube-transparent" @click="open = false"
              >3D model</UButton>
              <UButton variant="outline" color="neutral" size="sm" @click="startEdit">Edit details</UButton>
            </div>
            <UButton variant="ghost" color="neutral" size="sm" icon="i-heroicons-x-mark" aria-label="Close" class="shrink-0" @click="open = false" />
            <!-- Full width on phones, aligned under the name from sm up -->
            <p class="basis-full text-sm sm:-mt-1 sm:pl-15">
              <span class="font-medium" :class="statusSentence.tone">{{ statusSentence.lead }}</span>
              {{ statusSentence.rest }}
            </p>
          </header>

          <!-- Edit details -->
          <template v-if="editing">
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
                <UFormField label="Reason">
                  <USelect v-model="form.sub_status" :items="subStatusOptions" :disabled="!validSubStatuses[form.status ?? '']" placeholder="None" class="w-full" />
                </UFormField>
                <UFormField label="Location">
                  <USelect v-model="form.location_id" :items="locationOptions" placeholder="Select a location" class="w-full" />
                </UFormField>
                <UFormField label="Alias">
                  <UInput v-model="form.alias" placeholder="Nag-Baler 4" class="w-full" />
                </UFormField>
                <UFormField label="Type">
                  <USelect v-model="form.category" :items="categoryOptions" class="w-full" />
                </UFormField>
                <UFormField label="Manufacturer" required :error="manufacturerMissing ? 'Required' : undefined">
                  <UInput v-model="form.manufacturer" class="w-full" />
                </UFormField>
                <UFormField label="Model number">
                  <UInput v-model="form.model_no" class="w-full" />
                </UFormField>
                <UFormField label="Serial number">
                  <UInput v-model="form.serial_no" class="w-full" />
                </UFormField>
                <UFormField label="Year">
                  <UInput v-model.number="form.yr" type="number" placeholder="2019" class="w-full" />
                </UFormField>
                <UFormField label="In service since">
                  <UInput v-model="form.date_in_service" type="date" class="w-full" />
                </UFormField>
                <UFormField label="Ownership">
                  <USelect v-model="form.owned" :items="ownershipOptions" class="w-full" />
                </UFormField>
                <UFormField label="Notes" class="sm:col-span-2">
                  <UTextarea v-model="form.notes" :rows="3" class="w-full" />
                </UFormField>
              </div>
              <p class="mt-4 text-xs text-ink-2">Asset ID {{ original.asset_id }} can't be changed.</p>
              <div v-if="editError" ref="editErrorEl" class="mt-4">
                <UAlert color="error" variant="soft" :description="editError" />
              </div>
            </div>
            <footer v-if="confirmingDelete" class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-rule bg-down/10 px-5 py-3">
              <p class="text-sm">Delete {{ original.asset_id }}? Its record can't be recovered, and its photos and files go with it.</p>
              <div class="flex gap-2">
                <UButton variant="ghost" color="neutral" @click="confirmingDelete = false">Keep asset</UButton>
                <UButton color="error" :loading="deleting" @click="confirmDelete">Delete asset</UButton>
              </div>
            </footer>
            <footer v-else class="flex shrink-0 items-center justify-between gap-2 border-t border-rule px-5 py-3">
              <UButton v-if="isAdmin" variant="ghost" color="error" @click="confirmingDelete = true">Delete asset</UButton>
              <span v-else />
              <div class="flex gap-2">
                <UButton variant="ghost" color="neutral" @click="cancelEdit">Cancel</UButton>
                <UButton :loading="savingEdit" @click="saveEdit">Save changes</UButton>
              </div>
            </footer>
          </template>

          <template v-else>
            <!-- Tabs -->
            <nav class="flex shrink-0 gap-5 overflow-x-auto border-b border-rule px-5 text-sm" role="tablist">
              <button
                v-for="t in [
                  { value: 'overview', label: 'Overview', meta: '' },
                  { value: 'performance', label: 'Performance', meta: '' },
                  { value: 'history', label: 'History', meta: String(timeline.length) },
                  { value: 'files', label: 'Photos and files', meta: files.length ? String(files.length) : '' },
                  { value: 'criticality', label: 'Criticality', meta: scoreTotal == null ? 'Not scored' : `${scoreTotal} of 12` },
                ] as const"
                :key="t.value"
                type="button"
                role="tab"
                :aria-selected="activeTab === t.value"
                class="-mb-px cursor-pointer whitespace-nowrap border-b-2 py-2.5 transition-colors"
                :class="activeTab === t.value ? 'border-ink font-medium text-ink' : 'border-transparent text-ink-2 hover:text-ink'"
                @click="activeTab = t.value"
              >{{ t.label }} <span v-if="t.meta" class="font-normal text-ink-2">{{ t.meta }}</span></button>
            </nav>

            <p v-if="recordError" class="shrink-0 bg-down/10 px-5 py-2 text-[13px] text-down" role="alert">{{ recordError }}</p>

            <div class="min-h-0 flex-1 overflow-y-auto">

              <!-- Photos and files (kept loaded, so the tab can show how many there are) -->
              <div v-show="activeTab === 'files'" class="px-5 py-4">
                <Attachments :id="original.asset_id ?? null" v-model:files="files" owner="asset_id" />
              </div>

              <!-- Overview -->
              <div v-if="activeTab === 'overview'" class="grid grid-cols-1 gap-x-7 gap-y-6 px-5 py-5 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
                <div>
                  <h3 class="mb-1 font-display text-base font-semibold">Open now</h3>
                  <ul v-if="openWorkOrders.length || upcomingPMs.length">
                    <li v-for="w in openWorkOrders" :key="`wo-${w.work_order_id}`" class="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 border-t border-rule py-2 text-[13px]">
                      <span class="truncate">WO {{ w.work_order_id }}: {{ w.description || humanize(w.typ) }}</span>
                      <span class="whitespace-nowrap" :class="w.priority === 'High' ? 'text-attn-ink' : 'text-ink-2'">{{ w.priority }}, {{ humanize(w.status).toLowerCase() }}</span>
                      <span class="text-ink-2">Opened {{ fmtDay(w.issue_date) }}<template v-if="w.expected_date">, expected {{ fmtDay(w.expected_date) }}</template></span>
                    </li>
                    <li v-for="p in upcomingPMs" :key="`pm-${p.id}`" class="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 border-t border-rule py-2 text-[13px]">
                      <span class="truncate">{{ planNames[p.pm_plan_id ?? ''] ?? p.pm_plan_id }}</span>
                      <span
                        class="whitespace-nowrap"
                        :class="(parseDay(p.next_service)?.getTime() ?? Infinity) < Date.now() ? 'text-attn-ink' : 'text-ink-2'"
                      >{{ (parseDay(p.next_service)?.getTime() ?? Infinity) < Date.now() ? 'Overdue since' : 'Due' }} {{ fmtDay(p.next_service) }}</span>
                    </li>
                  </ul>
                  <p v-else class="border-t border-rule py-3 text-[13px] text-ink-2">No open work orders or scheduled services.</p>

                  <h3 class="mb-1 mt-5 font-display text-base font-semibold">Recent</h3>
                  <ul v-if="timeline.length">
                    <li v-for="e in timeline.slice(0, 4)" :key="e.key" class="border-t border-rule">
                      <button type="button" class="grid-cols-[3.25rem_0.5rem_minmax(0,1fr)_1rem] gap-x-2.5" :class="recordRow" @click="openRecord(e.kind, e.id)">
                        <span class="text-ink-2">{{ fmtDay(e.date) }}</span>
                        <span class="mt-1.5 h-2 w-2 rounded-full" :class="e.dot" aria-hidden="true" />
                        <span class="min-w-0">
                          <span class="block truncate" :title="e.text">{{ e.text }}</span>
                          <span v-if="e.meta" class="block truncate text-ink-2">{{ e.meta }}</span>
                        </span>
                        <UIcon name="i-heroicons-eye" :class="recordEye" />
                      </button>
                    </li>
                  </ul>
                  <p v-else class="border-t border-rule py-3 text-[13px] text-ink-2">Nothing recorded for this asset yet.</p>
                  <button v-if="timeline.length > 4" type="button" class="mt-1.5 cursor-pointer text-[13px] text-plan hover:underline" @click="activeTab = 'history'">
                    Full history
                  </button>
                </div>

                <div>
                  <dl class="mb-5 grid grid-cols-3 gap-3">
                    <div class="flex flex-col-reverse">
                      <dt class="mt-1 text-[11px] text-ink-2">Available, 30 days</dt>
                      <dd class="font-display text-[1.375rem] font-semibold leading-none">{{ availability30d == null ? "—" : `${Math.round(availability30d)}%` }}</dd>
                    </div>
                    <div class="flex flex-col-reverse">
                      <dt class="mt-1 text-[11px] text-ink-2">{{ plural(failures6m, "Failure", "Failures") }}, 6 months</dt>
                      <dd class="font-display text-[1.375rem] font-semibold leading-none">{{ failures6m }}</dd>
                    </div>
                    <div class="flex flex-col-reverse">
                      <dt class="mt-1 text-[11px] text-ink-2">Criticality</dt>
                      <dd class="font-display text-[1.375rem] font-semibold leading-none" :class="tier && scoreTotal! >= 7 ? 'text-attn-ink' : ''">{{ tier?.label ?? "—" }}</dd>
                    </div>
                  </dl>

                  <h3 class="mb-1.5 font-display text-base font-semibold">Spec sheet</h3>
                  <dl class="grid grid-cols-[6rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[13px]">
                    <template v-for="[label, value] in specRows" :key="label">
                      <dt class="text-ink-2">{{ label }}</dt>
                      <dd>{{ value }}</dd>
                    </template>
                  </dl>
                  <p v-if="original.notes" class="mt-4 whitespace-pre-line border-t border-rule pt-3 text-[13px] text-ink-2">{{ original.notes }}</p>
                </div>
              </div>

              <!-- Performance -->
              <AssetPerformance
                v-else-if="activeTab === 'performance'" :asset-id="original.asset_id" :version="recordsVersion"
                @open-invoice="openRecord('invoice', $event)"
              />

              <!-- History -->
              <div v-else-if="activeTab === 'history'" class="px-5 py-4">
                <div class="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Filter history">
                  <button
                    v-for="f in historyFilters"
                    :key="f.value"
                    type="button"
                    :aria-pressed="historyFilter === f.value"
                    class="cursor-pointer rounded-[4px] border px-2.5 py-1 text-[13px] transition-colors"
                    :class="historyFilter === f.value ? 'border-ink bg-ink text-panel' : 'border-rule text-ink-2 hover:text-ink'"
                    @click="historyFilter = f.value"
                  >{{ f.label }} {{ f.count }}</button>
                </div>
                <ul v-if="filteredTimeline.length">
                  <li v-for="e in filteredTimeline" :key="e.key" class="border-t border-rule">
                    <button type="button" class="grid-cols-[5.5rem_0.5rem_minmax(0,1fr)_1rem] gap-x-3" :class="recordRow" @click="openRecord(e.kind, e.id)">
                      <span class="text-ink-2">{{ fmtDayYear(e.date) }}</span>
                      <span class="mt-1.5 h-2 w-2 rounded-full" :class="e.dot" aria-hidden="true" />
                      <span class="min-w-0">
                        <span class="block">{{ e.text }}</span>
                        <span v-if="e.meta" class="block text-ink-2">{{ e.meta }}</span>
                      </span>
                      <UIcon name="i-heroicons-eye" :class="recordEye" />
                    </button>
                  </li>
                </ul>
                <p v-else class="border-t border-rule py-3 text-[13px] text-ink-2">Nothing recorded for this asset yet.</p>
              </div>

              <!-- Criticality -->
              <div v-else-if="activeTab === 'criticality'" class="px-5 py-5">
                <div class="mb-5 flex flex-wrap items-end justify-between gap-4">
                  <div v-if="scoresData || editingScores" class="flex items-end gap-6">
                    <div>
                      <p class="font-display text-3xl font-semibold leading-none">
                        {{ criticalityTotal(shownScores as AssetScores) }}<span class="text-lg text-ink-2"> of 12</span>
                      </p>
                      <p class="mt-1 text-xs text-ink-2">{{ getCriticalityTier(criticalityTotal(shownScores as AssetScores)).label }} criticality</p>
                    </div>
                    <div>
                      <p class="font-display text-lg font-semibold leading-none">{{ getRiskFlag(shownScores).label }}</p>
                      <p class="mt-1 text-xs text-ink-2">From usage and operational impact</p>
                    </div>
                  </div>
                  <p v-else class="text-sm text-ink-2">This asset hasn't been scored yet. Scoring shows how much a failure would hurt.</p>
                  <UButton v-if="!editingScores" variant="outline" color="neutral" size="sm" @click="startScores">
                    {{ scoresData ? "Edit scores" : "Score this asset" }}
                  </UButton>
                </div>

                <div v-if="scoresData || editingScores" class="space-y-4">
                  <fieldset v-for="f in scoreFields" :key="f.key">
                    <legend class="text-sm">
                      <span class="font-medium">{{ f.label }}</span>
                      <span class="ml-1.5 text-ink-2">{{ f.question }}</span>
                    </legend>
                    <div class="mt-1.5 grid gap-1" :style="{ gridTemplateColumns: `repeat(${f.levels.length}, minmax(0, 1fr))` }" role="radiogroup" :aria-label="f.label">
                      <component
                        :is="editingScores ? 'button' : 'div'"
                        v-for="(level, i) in f.levels"
                        :key="i"
                        :type="editingScores ? 'button' : undefined"
                        role="radio"
                        :aria-checked="shownScores[f.key] === i"
                        class="rounded-[4px] border px-2 py-1.5 text-left text-xs leading-snug transition-colors"
                        :class="[
                          shownScores[f.key] === i ? 'border-ink bg-ink text-panel' : 'border-rule text-ink-2',
                          editingScores ? 'cursor-pointer hover:border-ink-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plan' : '',
                        ]"
                        @click="editingScores && ((scoresForm as Record<string, number>)[f.key] = i)"
                      ><span class="font-display font-semibold">{{ i }}</span> {{ level }}</component>
                    </div>
                  </fieldset>
                </div>

                <UAlert v-if="scoresError" color="error" variant="soft" :description="scoresError" class="mt-4" />
                <div v-if="editingScores" class="mt-5 flex justify-end gap-2 border-t border-rule pt-3">
                  <UButton variant="ghost" color="neutral" @click="editingScores = false">Cancel</UButton>
                  <UButton :loading="savingScores" @click="saveScores">Save scores</UButton>
                </div>
              </div>
            </div>
          </template>
        </template>
      </div>
    </template>
  </UModal>

  <WorkOrderModal v-if="record.wo.mounted" v-model:open="record.wo.open" :work-order-id="record.wo.id" :prefill="woPrefill" @saved="onWoSaved" @deleted="onRecordChanged" @invoice-changed="onRecordChanged" />
  <DowntimeModal v-if="record.downtime.mounted" v-model:open="record.downtime.open" :downtime-id="record.downtime.id" @saved="onRecordChanged" @deleted="onRecordChanged" />
  <InspectionModal v-if="record.inspection.mounted" v-model:open="record.inspection.open" :inspection-id="record.inspection.id" @saved="onRecordChanged" @deleted="onRecordChanged" />
  <IssueModal
    v-if="record.issue.mounted" v-model:open="record.issue.open" :issue-id="record.issue.id"
    @saved="onRecordChanged" @deleted="onRecordChanged" @make-work-order="makeWorkOrder" @open-work-order="openRecord('wo', $event)"
  />
  <InvoiceModal
    v-if="record.invoice.mounted" v-model:open="record.invoice.open" :invoice-id="record.invoice.id" :prefill="invoicePrefill"
    @saved="onRecordChanged" @deleted="onRecordChanged" @open-po="openRecord('po', $event)" @open-work-order="openRecord('wo', $event)"
  />
  <PoModal
    v-if="record.po.mounted" v-model:open="record.po.open" :po-no="record.po.id"
    @saved="onRecordChanged" @deleted="onRecordChanged" @open-invoice="openRecord('invoice', $event)" @new-invoice="addInvoice"
  />
</template>
