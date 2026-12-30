<script setup lang="ts">
import type { Attachment, Invoice, WorkOrder, WorkOrderPart, AssetPM, PmPlans } from "~/types"

/**
 * One record for a work order: pass an id to open it, or null to create a new one.
 * After creating, the record stays open on the new work order so parts can be added.
 * `prefill` starts a new work order with values from where it came from (an issue, a PM).
 */
const props = defineProps<{ workOrderId: number | null; prefill?: Partial<WorkOrder> }>()
const open = defineModel<boolean>("open", { default: false })
const emit = defineEmits<{ saved: [wo: WorkOrder]; deleted: [id: number]; invoiceChanged: [] }>()

const { isAdmin, token } = useAuth()
const config = useRuntimeConfig()
const { getOne, create, update, remove, assign, unassign, getPartsByWorkOrder, addPart, updatePart, removePart } = useWorkOrders()
const { getAll: getAssets } = useAssets()
const { getAll: getSuppliers } = useSuppliers()
const { getPMsByAsset, getPlans } = useMaintenance()
const { getParts, getStockLevels } = useInventory()
const { getAll: getLocations } = useLocations()
const { getAll: getUsers } = useUsers()
const { getInvoicesByWorkOrder } = useFinance()

const [{ data: assets }, { data: suppliers }, { data: inventoryParts }, { data: locations }, { data: stockLevels }, { data: pmPlans }, { data: users }] = await Promise.all([
  useAsyncData("wo-modal-assets", () => getAssets()),
  useAsyncData("wo-modal-suppliers", () => getSuppliers()),
  useAsyncData("wo-modal-parts", () => getParts()),
  useAsyncData("wo-modal-locations", () => getLocations()),
  useAsyncData("wo-modal-stock-levels", () => getStockLevels()),
  useAsyncData("wo-modal-pm-plans", () => getPlans().catch(() => [] as PmPlans[])),
  useAsyncData("users-select", () => getUsers()),
])

// ── Lookups ────────────────────────────────────────────────────
const assetById = computed(() => new Map((assets.value ?? []).map((a) => [a.asset_id, a])))
const siteName = computed(() => new Map((locations.value ?? []).map((l) => [l.location_id, l.name])))
const supplierName = computed(() => new Map((suppliers.value ?? []).map((s) => [s.supplier_id, s.name])))
const planName = computed(() => new Map((pmPlans.value ?? []).map((p) => [p.pm_id, p.description || p.pm_id])))
const tileLabels = computed(() => assetTileLabels(groupAssetsBySite(assets.value ?? [])))
const money = (n?: number | null) => n == null ? "" : `$${n.toLocaleString(undefined, { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`

const assetOptions = computed(() =>
  [...(assets.value ?? [])]
    .filter((a) => !["retired", "disposed"].includes(a.status as string) || a.asset_id === form.value.asset_id)
    .sort((a, b) => (a.alias || a.asset_id).localeCompare(b.alias || b.asset_id, undefined, { numeric: true }))
    .map((a) => ({ label: a.alias ? `${a.alias} (${a.asset_id})` : a.asset_id, value: a.asset_id })))
const supplierOptions = computed(() =>
  [{ label: "None", value: null }, ...(suppliers.value ?? []).map((s) => ({ label: s.name, value: s.supplier_id ?? null }))])
const partOptions = computed(() =>
  (inventoryParts.value ?? []).map((p) => ({ label: `${p.part_no}, ${p.part_name}`, value: p.part_no })))
const locationOptions = computed(() =>
  (locations.value ?? []).map((l) => ({ label: l.name, value: l.location_id })))

const typeChoices = Object.entries(woTypeLabel).map(([value, label]) => ({ value, label }))
const priorityChoices = ["Low", "Medium", "High"]
const trackStatuses = ["requested", "scheduled", "in_progress", "completed", "closed"]
const sideStatuses = ["awaiting_parts", "awaiting_po", "on_hold", "cancelled"]

// ── State ──────────────────────────────────────────────────────
const currentId = ref<number | null>(null)
const isCreate = computed(() => currentId.value == null)
const form = ref<Partial<WorkOrder>>({})
const original = ref<Partial<WorkOrder>>({})
const loading = ref(false)
const loadError = ref<string | null>(null)
const saving = ref(false)
const error = ref<string | null>(null)
const tab = ref<"details" | "parts" | "invoices" | "files" | "notes">("details")
const files = ref<Attachment[]>([])
// Declared before the opening watcher below, which resets them
const completing = ref(false)
const completeDraft = ref<{ date: string; hours: number | null }>({ date: "", hours: null })
const confirmingDelete = ref(false)
const deleting = ref(false)

const defaultForm = (): Partial<WorkOrder> => ({
  status: "requested",
  priority: "Medium",
  typ: "corrective",
  planned: false,
  issue_date: woTodayIso(),
})

// PMs for the chosen asset, shown by plan name
const assetPMs = ref<AssetPM[]>([])
const pmOptions = computed(() => [
  { label: "None", value: null },
  ...assetPMs.value.map((p) => ({
    label: `${planName.value.get(p.pm_plan_id ?? "") ?? p.pm_plan_id}${p.next_service ? `, next ${woShortDate(p.next_service)}` : ""}`,
    value: p.id ?? null,
  })),
])
const loadedAssetId = ref<string | undefined>()
watch(() => form.value.asset_id, async (id) => {
  if (id === loadedAssetId.value) return
  if (loadedAssetId.value !== undefined) form.value.asset_pm_id = undefined
  loadedAssetId.value = id
  assetPMs.value = id ? (await getPMsByAsset(id).catch(() => [])) ?? [] : []
})

// ── Who it's assigned to (admins only) ─────────────────────────
// Saved as soon as it's chosen, apart from the other fields. On a new work order it's saved with it.
const assignee = ref<number | null>(null)
const assigning = ref(false)
const userName = computed(() => new Map((users.value ?? []).map((u) => [u.id, `${u.firstname} ${u.lastname}`])))
const canAssign = computed(() => isAdmin.value && (isCreate.value || !WO_DONE.includes(original.value.status ?? "")))
const assigneeText = computed(() => (assignee.value ? userName.value.get(assignee.value) ?? "Someone" : "Nobody"))
const assigneeOptions = computed(() => [{ label: "Nobody", value: null as number | null }, ...(users.value ?? [])
  // Moderators can only view work orders. Whoever has it now stays listed.
  .filter((u) => (u.active !== false && u.role !== "moderator") || u.id === assignee.value)
  .map((u) => ({ label: `${u.firstname} ${u.lastname}`, value: u.id ?? null }))])
async function saveAssignee(id: number | null) {
  const before = assignee.value
  assignee.value = id
  if (currentId.value == null || id === before) return
  const woId = currentId.value
  assigning.value = true
  error.value = null
  try {
    if (id == null) await unassign(woId)
    else await assign(woId, id)
    if (currentId.value !== woId) return
    form.value.assigned_to = id
    original.value.assigned_to = id
    emit("saved", { ...original.value } as WorkOrder)
  } catch (e: unknown) {
    if (currentId.value !== woId) return
    assignee.value = before
    error.value = apiErrorText(e, "The work order couldn't be assigned. Try again.")
  } finally { assigning.value = false }
}

// ── Parts ──────────────────────────────────────────────────────
// Adding a part also issues a matching stock transaction on the server.
const parts = ref<WorkOrderPart[]>([])
const defaultLocationId = computed(() => assetById.value.get(form.value.asset_id ?? "")?.location_id)
const newPart = ref<Partial<WorkOrderPart>>({ quantity_used: 1 })
const addingPart = ref(false)
const editingPart = ref<WorkOrderPart | null>(null)
const partDraft = ref<Partial<WorkOrderPart>>({})
const savingPart = ref(false)
const partError = ref<string | null>(null)
const partsTotal = computed(() => parts.value.reduce((s, p) => s + (p.total_cost ?? (p.unit_cost ?? 0) * p.quantity_used), 0))
const partName = computed(() => new Map((inventoryParts.value ?? []).map((p) => [p.part_no, p.part_name])))

function stockAvailable(partNo?: string, locationId?: number): number | null {
  if (!partNo) return null
  const sl = (stockLevels.value ?? []).find((s) => s.part_no === partNo && (locationId == null ? s.location_id == null : s.location_id === locationId))
  return sl?.quantity ?? 0
}
async function submitPart() {
  if (!currentId.value || !newPart.value.part_no) { partError.value = "Choose a part first."; return }
  addingPart.value = true
  partError.value = null
  try {
    const created = await addPart({ ...newPart.value, work_order_id: currentId.value } as WorkOrderPart)
    parts.value = [...parts.value, created]
    newPart.value = { quantity_used: 1, location_id: defaultLocationId.value }
  } catch (e: unknown) {
    partError.value = (e as { message?: string }).message ?? "The part couldn't be added. Try again."
  } finally { addingPart.value = false }
}
function startEditPart(p: WorkOrderPart) { editingPart.value = p; partDraft.value = { ...p }; partError.value = null }
function cancelEditPart() { editingPart.value = null; partDraft.value = {} }
async function saveEditPart() {
  if (!editingPart.value?.id) return
  savingPart.value = true
  partError.value = null
  try {
    const updated = await updatePart(editingPart.value.id, partDraft.value as WorkOrderPart)
    parts.value = parts.value.map((p) => (p.id === updated.id ? updated : p))
    cancelEditPart()
  } catch (e: unknown) {
    partError.value = (e as { message?: string }).message ?? "The part couldn't be updated. Try again."
  } finally { savingPart.value = false }
}
async function deletePart(id: number) {
  partError.value = null
  try {
    await removePart(id)
    parts.value = parts.value.filter((p) => p.id !== id)
    if (editingPart.value?.id === id) cancelEditPart()
  } catch (e: unknown) {
    partError.value = (e as { message?: string }).message ?? "The part couldn't be removed. Try again."
  }
}

// ── Load ───────────────────────────────────────────────────────
function resetTransient() {
  error.value = null
  loadError.value = null
  completing.value = false
  confirmingDelete.value = false
  cancelEditPart()
  partError.value = null
}

async function load(id: number) {
  loading.value = true
  loadError.value = null
  const isStale = () => !open.value || currentId.value !== id
  try {
    const [full, woParts] = await Promise.all([getOne(id), getPartsByWorkOrder(id).catch(() => [])])
    if (isStale()) return
    form.value = { ...full }
    original.value = { ...full }
    assignee.value = full.assigned_to ?? null
    parts.value = woParts ?? []
    newPart.value = { quantity_used: 1, location_id: defaultLocationId.value }
  } catch (e: unknown) {
    if (isStale()) return
    loadError.value = (e as { message?: string }).message ?? "This work order couldn't be loaded."
  } finally {
    if (!isStale()) loading.value = false
  }
}

watch([open, () => props.workOrderId], ([isOpen, id]) => {
  if (!isOpen) return
  resetTransient()
  tab.value = "details"
  currentId.value = id ?? null
  if (id == null) {
    form.value = { ...defaultForm(), ...(props.prefill ?? {}) }
    // Load this asset's PMs without the asset watcher clearing a prefilled PM
    loadedAssetId.value = form.value.asset_id
    assetPMs.value = []
    if (form.value.asset_id) getPMsByAsset(form.value.asset_id).then((l) => { assetPMs.value = l ?? [] }).catch(() => {})
    original.value = { ...form.value }
    assignee.value = null
    parts.value = []
    loading.value = false
  } else {
    load(id)
  }
}, { immediate: true })

// ── Invoices ───────────────────────────────────────────────────
const invoices = ref<Invoice[]>([])
const invoicesLoading = ref(false)
const invoicesFailed = ref(false)
const invoicesTotal = computed(() => invoices.value.reduce((s, i) => s + (i.subtotal ?? 0), 0))
const attachments = ref<{ openFile: (f: Attachment) => Promise<boolean | void>; reload: () => Promise<void> } | null>(null)
async function loadInvoices() {
  const id = currentId.value
  if (id == null || !open.value) return
  invoicesLoading.value = true
  invoicesFailed.value = false
  try {
    const found = await getInvoicesByWorkOrder(id)
    if (id === currentId.value) invoices.value = found
  } catch { if (id === currentId.value) invoicesFailed.value = true }
  finally { if (id === currentId.value) invoicesLoading.value = false }
}
watch([open, currentId], () => { invoices.value = []; loadInvoices() }, { immediate: true })

const invoice = ref({ mounted: false, open: false, id: null as number | null })
const openInvoice = (id: number) => { invoice.value = { mounted: true, open: true, id } }
// Files save on their own, so bring everything up to date whenever the invoice is closed
watch(() => invoice.value.open, (isOpen) => {
  if (isOpen) return
  loadInvoices()
  attachments.value?.reload()
  refreshNuxtData(["invoices", "invoiced-work-orders"])
  emit("invoiceChanged")
})
async function openInvoiceFile(f: Attachment) {
  // The reason it couldn't be opened is on the files tab
  if (await attachments.value?.openFile(f) === false) tab.value = "files"
}

// ── Header sentence ────────────────────────────────────────────
const asset = computed(() => assetById.value.get(form.value.asset_id ?? ""))
const title = computed(() => {
  if (isCreate.value) return "New work order"
  const d = (original.value.description ?? "").trim()
  return d ? `WO ${currentId.value}: ${d}` : `WO ${currentId.value}`
})
const subtitle = computed(() => {
  const o = original.value
  const a = asset.value
  const where = a ? [a.alias || a.asset_id, a.location_id != null ? siteName.value.get(a.location_id) : null].filter(Boolean).join(", ") : o.asset_id
  const kind = [woTypeLabel[o.typ ?? ""] ?? o.typ, o.planned == null ? null : o.planned ? "planned" : "unplanned", o.priority ? `${o.priority.toLowerCase()} priority` : null]
    .filter(Boolean).join(", ")
  const who = o.supplier_id ? supplierName.value.get(o.supplier_id) : null
  const made = o.auto_created ? "Raised automatically" : null
  return [where, kind && kind.charAt(0).toUpperCase() + kind.slice(1), who, made].filter(Boolean).join(". ")
})
const stateLine = computed<{ text: string; warn: boolean } | null>(() => {
  if (isCreate.value) return null
  const o = original.value
  const today = woToday()
  const label = woStatusLabel[o.status ?? ""] ?? o.status ?? ""
  if (o.status === "cancelled") return { text: "Cancelled.", warn: false }
  if (o.status === "completed" || o.status === "closed") {
    const done = woParseDay(o.date_completed)
    if (!done) return { text: `${label}, but no completion date is recorded.`, warn: true }
    const due = woParseDay(o.expected_date)
    const lateBy = due ? woDaysBetween(due, done) : 0
    return { text: `${label} ${woShortDate(o.date_completed)}${lateBy > 0 ? `, ${woSpan(lateBy)} after the due date` : ""}.`, warn: false }
  }
  const issued = woParseDay(o.issue_date)
  const age = issued ? woDaysBetween(issued, today) : null
  const parts = [`${label}${age != null ? `, opened ${age === 0 ? "today" : `${woSpan(age)} ago`}` : ""}`]
  const due = woParseDay(o.expected_date)
  let warn = age != null && age > 30 && WO_WAITING.includes(o.status ?? "")
  if (due) {
    const d = woDaysBetween(today, due)
    if (d < 0) { parts.push(`${woSpan(d)} past due`); warn = true }
    else parts.push(d === 0 ? "due today" : `due ${woShortDate(o.expected_date)}`)
  }
  return { text: `${parts.join(", ")}.`, warn }
})

// ── Status ─────────────────────────────────────────────────────
function setStatus(s: string) {
  if (form.value.status === s) return
  form.value.status = s as WorkOrder["status"]
  if (s === "completed" || s === "closed") {
    if (!form.value.date_completed) form.value.date_completed = woTodayIso()
  } else {
    form.value.date_completed = undefined
  }
}
const trackIndex = computed(() => trackStatuses.indexOf(form.value.status ?? ""))

function setType(t: string) {
  form.value.typ = t
  const planned = woPlannedForType(t)
  if (planned !== undefined) form.value.planned = planned
}

// Next step for the saved status: one button that moves the job along.
const nextStep = computed<{ label: string; run: () => void } | null>(() => {
  if (isCreate.value) return null
  const s = original.value.status ?? ""
  if (WO_NOT_STARTED.includes(s)) return { label: "Start work", run: () => moveTo("in_progress") }
  if (WO_WAITING.includes(s)) return { label: "Resume work", run: () => moveTo("in_progress") }
  if (s === "in_progress") return { label: "Mark complete", run: startComplete }
  if (s === "completed") return { label: "Close job", run: () => moveTo("closed") }
  return null
})

function startComplete() {
  completeDraft.value = { date: woTodayIso(), hours: form.value.actual_hours ?? null }
  completing.value = true
}
async function finishComplete() {
  form.value.status = "completed"
  form.value.date_completed = completeDraft.value.date || woTodayIso()
  if (completeDraft.value.hours != null && !Number.isNaN(completeDraft.value.hours)) form.value.actual_hours = completeDraft.value.hours
  if (await persist()) completing.value = false
}
async function moveTo(s: string) {
  setStatus(s)
  await persist()
}

// ── Estimate vs actual ─────────────────────────────────────────
const diffHours = computed(() => {
  const { estimated_hours: e, actual_hours: a } = form.value
  if (e == null || a == null || (e as unknown) === "" || (a as unknown) === "") return null
  const d = Number(a) - Number(e)
  return { text: d === 0 ? "On estimate" : `${d > 0 ? "+" : "−"}${Math.abs(d)} h`, warn: d > 0 }
})
const diffCost = computed(() => {
  const { estimated_cost: e, actual_cost: a } = form.value
  if (e == null || a == null || (e as unknown) === "" || (a as unknown) === "") return null
  const d = Number(a) - Number(e)
  return { text: d === 0 ? "On estimate" : `${d > 0 ? "+" : "−"}${money(Math.abs(d))}`, warn: d > 0 }
})
const diffDate = computed(() => {
  const due = woParseDay(form.value.expected_date)
  if (!due) return null
  const done = woParseDay(form.value.date_completed)
  const ref_ = done ?? (WO_DONE.includes(form.value.status ?? "") ? null : woToday())
  if (!ref_) return null
  const d = woDaysBetween(due, ref_)
  if (done) return { text: d > 0 ? `${woSpan(d)} late` : d < 0 ? `${woSpan(d)} early` : "On the day", warn: d > 0 }
  return d > 0 ? { text: `${woSpan(d)} late`, warn: true } : null
})

// ── Save / create / delete ─────────────────────────────────────
async function persist(): Promise<boolean> {
  error.value = null
  if (!form.value.description?.trim()) {
    error.value = "Describe what needs doing."
    tab.value = "details"
    return false
  }
  saving.value = true
  try {
    const payload = { ...form.value } as WorkOrder
    for (const k of ["estimated_hours", "actual_hours", "estimated_cost", "actual_cost"] as const)
      if ((payload[k] as unknown) === "") payload[k] = undefined
    if (isCreate.value) {
      const created = await create(payload)
      emit("saved", created)
      const person = assignee.value
      currentId.value = created.work_order_id ?? null
      if (currentId.value != null) await load(currentId.value)
      if (person != null && isAdmin.value) await saveAssignee(person)
    } else {
      const updated = await update(currentId.value!, payload)
      form.value = { ...updated }
      original.value = { ...updated }
      emit("saved", updated)
    }
    return true
  } catch (e: unknown) {
    error.value = (e as { message?: string }).message ?? "The work order couldn't be saved. Try again."
    return false
  } finally {
    saving.value = false
  }
}
async function saveAndClose() {
  if (await persist()) open.value = false
}

async function confirmDelete() {
  if (currentId.value == null) return
  deleting.value = true
  error.value = null
  try {
    await remove(currentId.value)
    emit("deleted", currentId.value)
    open.value = false
  } catch (e: unknown) {
    error.value = (e as { message?: string }).message ?? "This work order couldn't be deleted. Try again."
  } finally {
    deleting.value = false
    confirmingDelete.value = false
  }
}

// ── Print ──────────────────────────────────────────────────────
const printing = ref(false)
async function printWorkOrder() {
  if (currentId.value == null) return
  printing.value = true
  try {
    const res = await fetch(`${config.public.apiBase}/work-orders/${currentId.value}/print`, {
      headers: { Authorization: `Bearer ${token.value}` },
    })
    if (!res.ok) throw new Error(`The print view couldn't be generated (server error ${res.status}).`)
    const url = URL.createObjectURL(new Blob([await res.text()], { type: "text/html" }))
    const win = window.open(url, "_blank")
    if (win) setTimeout(() => URL.revokeObjectURL(url), 10_000)
  } catch (e: unknown) {
    error.value = (e as { message?: string }).message ?? "The print view couldn't be generated."
  } finally {
    printing.value = false
  }
}

const segBase = "cursor-pointer border-l border-rule px-3 py-1.5 text-sm transition-colors first:border-l-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan"
const segOn = "bg-ink text-panel"
const segOff = "text-ink-2 hover:text-ink"
</script>

<template>
  <UModal v-model:open="open" :ui="{ content: 'max-w-4xl' }">
    <template #content>
      <div class="flex max-h-[90vh] min-h-[min(36rem,90vh)] w-full flex-col overflow-hidden rounded-lg bg-panel text-ink">

        <!-- Header -->
        <header class="shrink-0 border-b border-rule px-5 pb-3 pt-4">
          <div class="flex items-start gap-3">
            <span
              v-if="asset"
              class="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-[4px] font-display text-sm font-semibold"
              :class="assetTileClass[asset.status] ?? assetTileClass.retired"
              aria-hidden="true"
            >{{ tileLabels[asset.asset_id] }}</span>
            <div class="min-w-0 flex-1">
              <h2 class="line-clamp-2 font-display text-[1.375rem] font-semibold leading-tight">{{ title }}</h2>
              <p v-if="subtitle && !isCreate" class="mt-0.5 text-[13px] text-ink-2">{{ subtitle }}</p>
              <p v-if="stateLine" class="mt-1 text-sm" :class="stateLine.warn ? 'text-attn-ink' : 'text-ink'">{{ stateLine.text }}</p>
              <NuxtLink v-if="!isCreate && model3dForAsset(asset)" :to="model3dLink(model3dForAsset(asset)!, { asset: asset!.asset_id })" class="mt-1 inline-flex items-center gap-1.5 text-sm text-plan hover:underline focus-visible:outline-2 focus-visible:outline-plan" @click="open = false">
                <UIcon name="i-heroicons-cube-transparent" class="h-4 w-4" />Troubleshoot on the 3D model
              </NuxtLink>
            </div>
            <UButton v-if="nextStep && !completing && !loading && !loadError" :loading="saving && !completing" class="hidden shrink-0 sm:inline-flex" @click="nextStep.run()">{{ nextStep.label }}</UButton>
            <UButton variant="ghost" color="neutral" size="sm" icon="i-heroicons-x-mark" aria-label="Close" class="shrink-0" @click="open = false" />
          </div>
          <UButton v-if="nextStep && !completing && !loading && !loadError" :loading="saving && !completing" block class="mt-3 sm:hidden" @click="nextStep.run()">{{ nextStep.label }}</UButton>

          <!-- Status track -->
          <div v-if="!loading && !loadError" class="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5" role="radiogroup" aria-label="Status">
            <div class="flex flex-wrap">
              <button
                v-for="(s, i) in trackStatuses"
                :key="s"
                type="button"
                role="radio"
                :aria-checked="form.status === s"
                class="-ml-px cursor-pointer border px-2.5 py-1 text-[13px] transition-colors first:ml-0 first:rounded-l-[4px] last:rounded-r-[4px] focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-plan"
                :class="form.status === s ? 'z-[1] border-ink bg-ink text-panel'
                  : trackIndex > i ? 'border-rule text-ink' : 'border-rule text-ink-2 hover:text-ink'"
                @click="setStatus(s)"
              >{{ woStatusLabel[s] }}</button>
            </div>
            <span class="hidden text-xs text-ink-2 sm:inline">or</span>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="s in sideStatuses"
                :key="s"
                type="button"
                role="radio"
                :aria-checked="form.status === s"
                class="cursor-pointer rounded-[4px] border px-2.5 py-1 text-[13px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-plan"
                :class="form.status === s ? 'border-ink bg-ink text-panel' : 'border-rule text-ink-2 hover:text-ink'"
                @click="setStatus(s)"
              >{{ woStatusLabel[s] }}</button>
            </div>
          </div>
        </header>

        <div v-if="loading" class="flex flex-1 items-center justify-center text-sm text-ink-2">Loading work order…</div>
        <div v-else-if="loadError" class="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center text-sm">
          <p>{{ loadError }}</p>
          <UButton variant="outline" color="neutral" size="sm" @click="load(currentId!)">Try again</UButton>
        </div>

        <template v-else>
          <!-- Mark complete -->
          <div v-if="completing" class="shrink-0 border-b border-rule bg-run/10 px-5 py-3">
            <p class="mb-2 text-sm font-medium">Record how the job finished</p>
            <div class="flex flex-wrap items-end gap-3">
              <UFormField label="Completed on">
                <UInput v-model="completeDraft.date" type="date" />
              </UFormField>
              <UFormField label="Actual hours">
                <UInput v-model.number="completeDraft.hours" type="number" step="0.5" min="0" :placeholder="form.estimated_hours != null ? `Estimate ${form.estimated_hours}` : undefined" class="w-32" />
              </UFormField>
              <div class="flex gap-2">
                <UButton :loading="saving" @click="finishComplete">Complete job</UButton>
                <UButton variant="ghost" color="neutral" @click="completing = false">Not yet</UButton>
              </div>
            </div>
          </div>

          <!-- Tabs -->
          <div class="flex shrink-0 gap-5 overflow-x-auto overflow-y-hidden border-b border-rule px-5 text-sm" role="tablist">
            <button
              v-for="t in [
                { key: 'details', label: 'Details' },
                { key: 'parts', label: parts.length ? `Parts ${parts.length}${partsTotal > 0 ? `, ${money(partsTotal)}` : ''}` : 'Parts' },
                { key: 'invoices', label: invoices.length ? `Invoices ${invoices.length}, ${money(invoicesTotal)}` : 'Invoices' },
                { key: 'files', label: files.length && !isCreate ? `Photos and files ${files.length}` : 'Photos and files' },
                { key: 'notes', label: 'Notes' },
              ]"
              :key="t.key"
              type="button"
              role="tab"
              :aria-selected="tab === t.key"
              class="cursor-pointer whitespace-nowrap border-b-2 py-2.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plan"
              :class="tab === t.key ? 'border-ink text-ink' : 'border-transparent text-ink-2 hover:text-ink'"
              @click="tab = t.key as typeof tab"
            >{{ t.label }}</button>
          </div>

          <!-- Photos and files (kept loaded, so the tab can show how many there are) -->
          <div v-if="!isCreate" v-show="tab === 'files'" class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <Attachments :id="currentId" ref="attachments" v-model:files="files" owner="work_order_id" />
          </div>
          <p v-else-if="tab === 'files'" class="px-5 py-12 text-center text-sm text-ink-2">Create the work order first, then add its photos and files.</p>

          <!-- Details -->
          <div v-if="tab === 'details'" class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <div class="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
              <UFormField label="What needs doing" required class="sm:col-span-2">
                <UTextarea v-model="form.description" :rows="3" autoresize placeholder="Replace the piston cap seals to stop the hydraulic oil leak" class="w-full" />
              </UFormField>

              <UFormField label="Asset">
                <USelectMenu
                  v-model="form.asset_id"
                  :items="assetOptions"
                  value-key="value"
                  placeholder="Search assets"
                  :search-input="{ placeholder: 'Type a name or ID' }"
                  class="w-full"
                />
              </UFormField>
              <UFormField label="From planned maintenance">
                <USelect v-model="form.asset_pm_id" :items="pmOptions" :disabled="!form.asset_id" :placeholder="form.asset_id ? 'None' : 'Choose an asset first'" class="w-full" />
              </UFormField>

              <fieldset class="sm:col-span-2">
                <legend class="mb-1.5 text-sm font-medium">Type</legend>
                <div class="inline-flex flex-wrap overflow-hidden rounded-[4px] border border-rule" role="radiogroup" aria-label="Type">
                  <button
                    v-for="t in typeChoices"
                    :key="t.value"
                    type="button"
                    role="radio"
                    :aria-checked="form.typ === t.value"
                    :class="[segBase, form.typ === t.value ? segOn : segOff]"
                    @click="setType(t.value)"
                  >{{ t.label }}</button>
                </div>
              </fieldset>

              <fieldset>
                <legend class="mb-1.5 text-sm font-medium">Priority</legend>
                <div class="inline-flex overflow-hidden rounded-[4px] border border-rule" role="radiogroup" aria-label="Priority">
                  <button
                    v-for="p in priorityChoices"
                    :key="p"
                    type="button"
                    role="radio"
                    :aria-checked="form.priority === p"
                    :class="[segBase, form.priority === p ? segOn : segOff]"
                    @click="form.priority = p"
                  >{{ p }}</button>
                </div>
              </fieldset>
              <fieldset>
                <legend class="mb-1.5 text-sm font-medium">Planned or unplanned</legend>
                <div class="inline-flex overflow-hidden rounded-[4px] border border-rule" role="radiogroup" aria-label="Planned or unplanned">
                  <button
                    v-for="p in [{ v: true, l: 'Planned' }, { v: false, l: 'Unplanned' }]"
                    :key="p.l"
                    type="button"
                    role="radio"
                    :aria-checked="form.planned === p.v"
                    :class="[segBase, form.planned === p.v ? segOn : segOff]"
                    @click="form.planned = p.v"
                  >{{ p.l }}</button>
                </div>
              </fieldset>

              <UFormField label="Supplier">
                <USelect v-model="form.supplier_id" :items="supplierOptions" placeholder="None" class="w-full" />
              </UFormField>
              <UFormField label="Assigned to" :hint="canAssign && !isCreate ? 'Saves straight away' : undefined">
                <USelect v-if="canAssign" :model-value="assignee" :items="assigneeOptions" :loading="assigning" :disabled="assigning" class="w-full" @update:model-value="saveAssignee($event as number | null)" />
                <p v-else class="flex h-8 items-center text-sm" :class="assignee ? '' : 'text-ink-2'">{{ assigneeText }}</p>
              </UFormField>
              <UFormField label="Opened on">
                <UInput v-model="form.issue_date" type="date" class="w-full" />
              </UFormField>

              <UFormField v-if="isCreate" label="Notes" class="sm:col-span-2">
                <UTextarea v-model="form.notes" :rows="2" autoresize class="w-full" />
              </UFormField>
            </div>

            <!-- Estimate vs actual -->
            <div class="mt-5 border-t border-rule pt-4">
              <div class="grid grid-cols-[4.5rem_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.8fr)] items-center gap-x-3 gap-y-2 text-sm">
                <span />
                <span class="text-[13px] text-ink-2">Estimate</span>
                <span class="text-[13px] text-ink-2">{{ isCreate ? '' : 'Actual' }}</span>
                <span class="text-[13px] text-ink-2">{{ isCreate ? '' : 'Difference' }}</span>

                <span class="text-ink-2">Hours</span>
                <UInput v-model.number="form.estimated_hours" type="number" step="0.5" min="0" aria-label="Estimated hours" />
                <UInput v-if="!isCreate" v-model.number="form.actual_hours" type="number" step="0.5" min="0" aria-label="Actual hours" />
                <span v-else />
                <span :class="diffHours?.warn ? 'text-attn-ink' : 'text-ink-2'">{{ isCreate ? '' : diffHours?.text ?? '—' }}</span>

                <span class="text-ink-2">Cost</span>
                <UInput v-model.number="form.estimated_cost" type="number" step="0.01" min="0" aria-label="Estimated cost" icon="i-heroicons-currency-dollar" />
                <div v-if="!isCreate">
                  <UInput v-model.number="form.actual_cost" type="number" step="0.01" min="0" aria-label="Actual cost" icon="i-heroicons-currency-dollar" class="w-full" />
                </div>
                <span v-else />
                <span :class="diffCost?.warn ? 'text-attn-ink' : 'text-ink-2'">{{ isCreate ? '' : diffCost?.text ?? '—' }}</span>
                <template v-if="!isCreate && partsTotal > 0">
                  <span /><span /><span class="-mt-1 text-xs text-ink-2">Parts so far {{ money(partsTotal) }}</span><span />
                </template>

                <span class="text-ink-2">Finish</span>
                <UInput v-model="form.expected_date" type="date" aria-label="Due date" />
                <UInput v-if="!isCreate" v-model="form.date_completed" type="date" aria-label="Completed on" />
                <span v-else />
                <span :class="diffDate?.warn ? 'text-attn-ink' : 'text-ink-2'">{{ isCreate ? '' : diffDate?.text ?? '—' }}</span>
              </div>
            </div>
          </div>

          <!-- Parts -->
          <div v-else-if="tab === 'parts'" class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <p v-if="isCreate" class="py-8 text-center text-sm text-ink-2">Create the work order first, then add the parts it uses.</p>
            <template v-else>
              <ul v-if="parts.length" class="mb-4 text-sm" aria-label="Parts used">
                <li class="hidden grid-cols-[minmax(0,1fr)_3rem_5.5rem_5.5rem_7rem_3.5rem] gap-3 pb-1.5 text-[12px] text-ink-2 sm:grid" aria-hidden="true">
                  <span>Part</span><span class="text-right">Qty</span><span class="text-right">Unit cost</span><span class="text-right">Total</span><span>Issued from</span><span />
                </li>
                <li
                  v-for="p in parts"
                  :key="p.id"
                  class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 border-t border-rule py-2 sm:grid-cols-[minmax(0,1fr)_3rem_5.5rem_5.5rem_7rem_3.5rem]"
                  :class="editingPart?.id === p.id ? 'bg-plan/5' : ''"
                >
                  <span class="min-w-0">
                    <span class="block truncate">{{ partName.get(p.part_no ?? '') ?? p.part_no }}</span>
                    <span class="block text-xs text-ink-2">{{ p.part_no }}<span class="sm:hidden">, {{ p.quantity_used }} × {{ money(p.unit_cost) || '—' }}</span></span>
                  </span>
                  <span class="hidden text-right sm:block">{{ p.quantity_used }}</span>
                  <span class="hidden text-right sm:block">{{ money(p.unit_cost) || '—' }}</span>
                  <span class="text-right">{{ money(p.total_cost ?? (p.unit_cost ?? 0) * p.quantity_used) }}</span>
                  <span class="hidden truncate text-ink-2 sm:block">{{ p.location_id != null ? siteName.get(p.location_id) ?? p.location_id : '—' }}</span>
                  <span class="col-span-2 flex justify-end gap-0.5 sm:col-span-1">
                    <UButton variant="ghost" color="neutral" size="xs" icon="i-heroicons-eye" :aria-label="`Edit ${p.part_no}`" @click="startEditPart(p)" />
                    <UButton v-if="isAdmin" variant="ghost" color="error" size="xs" icon="i-heroicons-trash" :aria-label="`Remove ${p.part_no}`" @click="deletePart(p.id!)" />
                  </span>
                </li>
                <li class="flex justify-between border-t border-rule pt-2 font-medium">
                  <span>Parts total</span><span>{{ money(partsTotal) }}</span>
                </li>
              </ul>
              <p v-else class="mb-4 text-sm text-ink-2">No parts used yet.</p>

              <div class="rounded-md border border-rule p-3">
                <p class="mb-2 text-sm font-medium">{{ editingPart ? `Change ${editingPart.part_no}` : 'Add a part' }}</p>
                <div v-if="editingPart" class="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,2fr)_5rem_7rem_minmax(0,1.2fr)]">
                  <UFormField label="Part" class="col-span-2 sm:col-span-1">
                    <USelectMenu v-model="partDraft.part_no" :items="partOptions" value-key="value" placeholder="Search parts" class="w-full" />
                  </UFormField>
                  <UFormField label="Qty"><UInput v-model.number="partDraft.quantity_used" type="number" min="1" class="w-full" /></UFormField>
                  <UFormField label="Unit cost"><UInput v-model.number="partDraft.unit_cost" type="number" step="0.01" class="w-full" /></UFormField>
                  <UFormField label="Issue from" :hint="partDraft.part_no ? `${stockAvailable(partDraft.part_no, partDraft.location_id)} in stock` : undefined" class="col-span-2 sm:col-span-1">
                    <USelect v-model="partDraft.location_id" :items="locationOptions" placeholder="Location" class="w-full" />
                  </UFormField>
                </div>
                <div v-else class="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,2fr)_5rem_7rem_minmax(0,1.2fr)]">
                  <UFormField label="Part" class="col-span-2 sm:col-span-1">
                    <USelectMenu v-model="newPart.part_no" :items="partOptions" value-key="value" placeholder="Search parts" class="w-full" />
                  </UFormField>
                  <UFormField label="Qty"><UInput v-model.number="newPart.quantity_used" type="number" min="1" class="w-full" /></UFormField>
                  <UFormField label="Unit cost"><UInput v-model.number="newPart.unit_cost" type="number" step="0.01" class="w-full" /></UFormField>
                  <UFormField label="Issue from" :hint="newPart.part_no ? `${stockAvailable(newPart.part_no, newPart.location_id)} in stock` : undefined" class="col-span-2 sm:col-span-1">
                    <USelect v-model="newPart.location_id" :items="locationOptions" placeholder="Location" class="w-full" />
                  </UFormField>
                </div>
                <div class="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <p class="text-xs text-ink-2">Parts are taken out of stock as soon as they're added.</p>
                  <div v-if="editingPart" class="flex gap-2">
                    <UButton variant="ghost" color="neutral" size="sm" @click="cancelEditPart">Cancel</UButton>
                    <UButton size="sm" :loading="savingPart" @click="saveEditPart">Update part</UButton>
                  </div>
                  <UButton v-else size="sm" :loading="addingPart" @click="submitPart">Add part</UButton>
                </div>
                <UAlert v-if="partError" color="error" variant="soft" :description="partError" class="mt-3" />
              </div>
            </template>
          </div>

          <!-- Invoices -->
          <div v-else-if="tab === 'invoices'" class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <p v-if="isCreate" class="py-8 text-center text-sm text-ink-2">Create the work order first. Its invoices show here once they're entered.</p>
            <WorkOrderInvoices
              v-else :invoices="invoices" :files="files" :supplier-name="supplierName" :loading="invoicesLoading" :failed="invoicesFailed"
              @open="openInvoice" @open-file="openInvoiceFile" @retry="loadInvoices"
            />
          </div>

          <!-- Notes -->
          <div v-else-if="tab === 'notes'" class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <UFormField label="Notes">
              <UTextarea v-model="form.notes" :rows="10" autoresize placeholder="What was found, what was done, anything the next person should know" class="w-full" />
            </UFormField>
          </div>

          <div v-if="error" class="shrink-0 px-5 pb-3"><UAlert color="error" variant="soft" :description="error" /></div>

          <!-- Footer -->
          <footer v-if="confirmingDelete" class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-rule bg-down/10 px-5 py-3">
            <p class="text-sm">Delete WO {{ currentId }}? It can't be recovered, and its photos and files go with it.</p>
            <div class="flex gap-2">
              <UButton variant="ghost" color="neutral" @click="confirmingDelete = false">Keep it</UButton>
              <UButton color="error" :loading="deleting" @click="confirmDelete">Delete work order</UButton>
            </div>
          </footer>
          <footer v-else class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-rule px-5 py-3">
            <div class="flex gap-1">
              <UButton v-if="!isCreate" variant="ghost" color="neutral" icon="i-heroicons-printer" :loading="printing" @click="printWorkOrder">Print</UButton>
              <UButton v-if="!isCreate && isAdmin" variant="ghost" color="error" @click="confirmingDelete = true">Delete</UButton>
            </div>
            <div class="flex gap-2">
              <UButton variant="ghost" color="neutral" @click="open = false">Cancel</UButton>
              <UButton v-if="isCreate" :loading="saving" @click="persist">Create work order</UButton>
              <UButton v-else :loading="saving && !completing" @click="saveAndClose">Save changes</UButton>
            </div>
          </footer>
        </template>
      </div>
    </template>
  </UModal>

  <InvoiceModal v-if="invoice.mounted" v-model:open="invoice.open" :invoice-id="invoice.id" hide-links />
</template>
