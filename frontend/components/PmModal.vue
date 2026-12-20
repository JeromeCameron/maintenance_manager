<script setup lang="ts">
import type { AssetPM, PmTask, WorkOrder } from "~/types"

/**
 * One record for a PM schedule: pass an id to open it, or null to add one.
 * It answers "when is this due, is anyone on it, what does it involve, when was it done",
 * and records a finished service: the next due date follows from the plan's frequency.
 */
const props = defineProps<{ pmId: number | null }>()
const open = defineModel<boolean>("open", { default: false })
const emit = defineEmits<{
  saved: [pm: AssetPM]
  deleted: [id: number]
  makeWorkOrder: [prefill: Partial<WorkOrder>]
  openWorkOrder: [id: number]
}>()

const { isAdmin } = useAuth()
const { getPM, createPM, updatePM, removePM, getPlans, getTasksByPlan } = useMaintenance()
const { getAll: getAssets } = useAssets()
const { getAll: getLocations } = useLocations()
const { getAll: getWorkOrders, update: updateWorkOrder } = useWorkOrders()

const [{ data: assets }, { data: locations }, { data: plans }, { data: workOrders, refresh: refreshWos }] = await Promise.all([
  useAsyncData("assets", () => getAssets()),
  useAsyncData("locations-select", () => getLocations()),
  useAsyncData("pm-plans", () => getPlans()),
  useAsyncData("work-orders", () => getWorkOrders().catch(() => [] as WorkOrder[])),
])

// ── Lookups ────────────────────────────────────────────────────
const assetById = computed(() => new Map((assets.value ?? []).map((a) => [a.asset_id, a])))
const siteName = computed(() => new Map((locations.value ?? []).map((l) => [l.location_id, l.name])))
const planById = computed(() => new Map((plans.value ?? []).map((p) => [p.pm_id, p])))
const machine = (id?: string) => { const a = assetById.value.get(id ?? ""); return a ? a.alias || a.asset_id : id ?? "" }

const assetOptions = computed(() =>
  [...(assets.value ?? [])]
    .filter((a) => !["retired", "disposed"].includes(a.status as string) || a.asset_id === form.value.asset_id)
    .sort((a, b) => (a.alias || a.asset_id).localeCompare(b.alias || b.asset_id, undefined, { numeric: true }))
    .map((a) => ({ label: a.alias ? `${a.alias} (${a.asset_id})` : a.asset_id, value: a.asset_id })))
// Plans for this machine's type first
const planOptions = computed(() => {
  const cat = assetById.value.get(form.value.asset_id ?? "")?.category
  return [...(plans.value ?? [])]
    .sort((a, b) => Number(b.asset_type === cat) - Number(a.asset_type === cat) || pmPlanTitle(a).localeCompare(pmPlanTitle(b)))
    .map((p) => ({ label: `${pmPlanTitle(p)}, ${pmFrequencyLabel[p.frequency] ?? p.frequency}`, value: p.pm_id }))
})

// ── State ──────────────────────────────────────────────────────
const currentId = ref<number | null>(null)
const isCreate = computed(() => currentId.value == null)
const form = ref<Partial<AssetPM>>({})
const original = ref<Partial<AssetPM>>({})
const loading = ref(false)
const loadError = ref<string | null>(null)
const saving = ref(false)
const error = ref<string | null>(null)
const triedSave = ref(false)
const confirmingDelete = ref(false)
const deleting = ref(false)

async function load(id: number) {
  loading.value = true
  loadError.value = null
  try {
    const pm = await getPM(id)
    form.value = { ...pm }
    original.value = { ...pm }
  } catch {
    loadError.value = "This schedule couldn't be loaded."
  } finally { loading.value = false }
}

watch([open, () => props.pmId], ([isOpen, id]) => {
  if (!isOpen) return
  error.value = null
  triedSave.value = false
  confirmingDelete.value = false
  recording.value = false
  showAllTasks.value = false
  currentId.value = id ?? null
  if (id == null) {
    form.value = { active: true }
    original.value = { ...form.value }
    loading.value = false
  } else {
    load(id)
  }
}, { immediate: true })

// ── Checklist ──────────────────────────────────────────────────
const tasks = ref<PmTask[]>([])
const loadingTasks = ref(false)
const showAllTasks = ref(false)
watch(() => form.value.pm_plan_id, async (planId) => {
  tasks.value = []
  if (!planId) return
  loadingTasks.value = true
  try { tasks.value = (await getTasksByPlan(planId)) ?? [] } catch { tasks.value = [] } finally { loadingTasks.value = false }
}, { immediate: true })
const shownTasks = computed(() => showAllTasks.value ? tasks.value : tasks.value.slice(0, 6))

// ── What it says at the top ────────────────────────────────────
const saved = computed(() => original.value as AssetPM)
const plan = computed(() => planById.value.get(form.value.pm_plan_id ?? ""))
const savedPlan = computed(() => planById.value.get(saved.value.pm_plan_id ?? ""))
const savedAsset = computed(() => assetById.value.get(saved.value.asset_id ?? ""))
const due = computed<PmDue>(() => pmDueState(saved.value, savedAsset.value))
const title = computed(() => isCreate.value ? "Add a PM schedule" : `${machine(saved.value.asset_id)}: ${pmPlanTitle(savedPlan.value)}`)
const subtitle = computed(() => {
  const a = savedAsset.value
  const where = a?.location_id != null ? siteName.value.get(a.location_id) : null
  return [pmPlanCadence(savedPlan.value), where].filter(Boolean).join(". ")
})
const openWo = computed(() => pmOpenWorkOrder(currentId.value ?? undefined, workOrders.value ?? []))
const stateLine = computed<{ text: string; tone: string } | null>(() => {
  if (isCreate.value) return null
  const pm = saved.value
  const a = savedAsset.value
  if (!pm.active) return { text: "Paused. It won't come due until it's resumed.", tone: "text-ink-2" }
  if (a && ["retired", "disposed"].includes(a.status as string)) return { text: `${machine(pm.asset_id)} is ${a.status}. Pause this schedule.`, tone: "text-attn-ink" }
  if (!pm.next_service) return { text: "No due date. Record when it was last done to start the schedule.", tone: "text-attn-ink" }
  const text = pmDueText(pm)
  const late = due.value === "overdue"
  const wo = openWo.value
  const woText = wo ? ` WO ${wo.work_order_id} is ${(woStatusLabel[wo.status] ?? wo.status).toLowerCase()}.` : late ? " No work order yet." : ""
  return { text: `${late ? `Due ${woShortDate(pm.next_service)}, ${text.toLowerCase()}.` : `Next due ${text.startsWith("Due") ? text.slice(4) : text}.`}${woText}`, tone: late ? "text-down" : due.value === "soon" ? "text-attn-ink" : "text-ink-2" }
})

// ── Past services: work orders raised from this schedule ───────
const history = computed(() => (workOrders.value ?? [])
  .filter((w) => w.asset_pm_id === currentId.value && currentId.value != null && w.work_order_id !== openWo.value?.work_order_id)
  .sort((a, b) => (b.date_completed ?? b.issue_date ?? "").localeCompare(a.date_completed ?? a.issue_date ?? "")))
const historyShown = computed(() => history.value.slice(0, 5))
function historyNote(w: WorkOrder) {
  if (w.status === "cancelled") return "cancelled"
  const done = woParseDay(w.date_completed)
  const expected = woParseDay(w.expected_date)
  if (!done) return (woStatusLabel[w.status] ?? w.status).toLowerCase()
  if (!expected) return (woStatusLabel[w.status] ?? w.status).toLowerCase()
  const d = woDaysBetween(expected, done)
  return d > 0 ? `${woSpan(d)} after due` : "on time"
}

// ── Record a finished service ──────────────────────────────────
const recording = ref(false)
const doneOn = ref(woTodayIso())
const closeWo = ref(true)
const nextAfter = computed(() => pmNextFrom(doneOn.value, savedPlan.value?.frequency))
function startRecording() {
  doneOn.value = woTodayIso()
  closeWo.value = !!openWo.value
  recording.value = true
  error.value = null
}
async function recordDone() {
  if (!currentId.value || !doneOn.value) return
  saving.value = true
  error.value = null
  try {
    const wo = openWo.value
    if (closeWo.value && wo?.work_order_id) {
      await updateWorkOrder(wo.work_order_id, { ...wo, status: "completed", date_completed: doneOn.value })
    }
    const updated = await updatePM(currentId.value, { ...(original.value as AssetPM), last_service: doneOn.value })
    form.value = { ...updated }
    original.value = { ...updated }
    recording.value = false
    await refreshWos()
    emit("saved", updated)
  } catch {
    error.value = "The service couldn't be recorded. Try again."
  } finally { saving.value = false }
}

// ── Details ────────────────────────────────────────────────────
// With a last-done date, the server works out the next due date from the plan's frequency.
const nextIsWorkedOut = computed(() => !!form.value.last_service && !!plan.value)
const nextPreview = computed(() => nextIsWorkedOut.value ? pmNextFrom(form.value.last_service!, plan.value!.frequency) : null)
const missing = computed(() => ({ asset: !form.value.asset_id, plan: !form.value.pm_plan_id }))
const dirty = computed(() => JSON.stringify(form.value) !== JSON.stringify(original.value))

async function persist(patch: Partial<AssetPM> = {}): Promise<AssetPM | null> {
  triedSave.value = true
  if (missing.value.asset || missing.value.plan) { error.value = "Choose the machine and the plan."; return null }
  saving.value = true
  error.value = null
  try {
    const body = { ...form.value, ...patch } as AssetPM
    if (nextIsWorkedOut.value) body.next_service = nextPreview.value ?? body.next_service
    const result = isCreate.value ? await createPM(body) : await updatePM(currentId.value!, body)
    form.value = { ...result }
    original.value = { ...result }
    currentId.value = result.id ?? null
    emit("saved", result)
    return result
  } catch (e: unknown) {
    const err = e as { statusCode?: number }
    error.value = err.statusCode === 401 || err.statusCode === 403
      ? "Only an admin can change PM schedules."
      : "The schedule couldn't be saved. Try again."
    return null
  } finally { saving.value = false }
}
async function saveAndClose() {
  if (!isCreate.value && !dirty.value) { open.value = false; return }
  if (await persist()) open.value = false
}
async function togglePaused() {
  await persist({ active: !original.value.active })
}

function makeWorkOrder() {
  const pm = saved.value
  emit("makeWorkOrder", {
    asset_id: pm.asset_id,
    asset_pm_id: currentId.value ?? undefined,
    typ: "preventative",
    planned: true,
    priority: due.value === "overdue" ? "High" : "Medium",
    expected_date: pm.next_service && due.value !== "overdue" ? pm.next_service : woTodayIso(),
    description: pmPlanTitle(savedPlan.value),
  })
  open.value = false
}
function goToWo(id?: number) {
  if (!id) return
  emit("openWorkOrder", id)
  open.value = false
}
async function confirmDelete() {
  if (!currentId.value) return
  deleting.value = true
  try {
    await removePM(currentId.value)
    emit("deleted", currentId.value)
    open.value = false
  } catch {
    error.value = "The schedule couldn't be deleted. Work orders may still point to it; pause it instead."
    confirmingDelete.value = false
  } finally { deleting.value = false }
}
</script>

<template>
  <UModal v-model:open="open" :ui="{ content: 'max-w-2xl' }">
    <template #content>
      <div class="flex max-h-[90vh] w-full flex-col overflow-hidden rounded-lg bg-panel text-ink">

        <header class="shrink-0 border-b border-rule px-5 pb-3 pt-4">
          <div class="flex items-start gap-3">
            <span v-if="!isCreate && !loading" class="mt-2 h-3.5 w-3.5 shrink-0 rounded-[3px]" :class="pmTile[due]" aria-hidden="true" />
            <div class="min-w-0 flex-1">
              <h2 class="font-display text-[1.375rem] font-semibold leading-tight">{{ title }}</h2>
              <template v-if="!isCreate && !loading && !loadError">
                <p class="mt-0.5 text-[13px] text-ink-2">{{ subtitle }}</p>
                <p v-if="stateLine" class="mt-1 text-sm" :class="stateLine.tone">{{ stateLine.text }}</p>
              </template>
              <p v-else-if="isCreate" class="mt-0.5 text-[13px] text-ink-2">Choose a machine and the plan it follows. The due date comes from when it was last done.</p>
            </div>
            <UButton variant="ghost" color="neutral" size="sm" icon="i-heroicons-x-mark" aria-label="Close" class="shrink-0" @click="open = false" />
          </div>

          <div v-if="!isCreate && !loading && !loadError && !recording" class="mt-3 flex flex-wrap gap-2">
            <template v-if="saved.active">
              <UButton v-if="openWo" variant="outline" color="neutral" @click="goToWo(openWo.work_order_id)">Open WO {{ openWo.work_order_id }}</UButton>
              <UButton v-else :variant="due === 'overdue' || due === 'soon' ? 'solid' : 'outline'" :color="due === 'overdue' || due === 'soon' ? 'primary' : 'neutral'" @click="makeWorkOrder">Make work order</UButton>
              <UButton variant="outline" color="neutral" @click="startRecording">Record service done</UButton>
            </template>
            <UButton variant="ghost" color="neutral" :loading="saving" class="sm:ml-auto" @click="togglePaused">{{ saved.active ? "Pause" : "Resume" }}</UButton>
          </div>
        </header>

        <div v-if="loading" class="flex min-h-48 flex-1 items-center justify-center text-sm text-ink-2">Loading schedule…</div>
        <div v-else-if="loadError" class="flex min-h-48 flex-1 flex-col items-center justify-center gap-2 px-6 text-center text-sm">
          <p>{{ loadError }}</p>
          <UButton variant="outline" color="neutral" size="sm" @click="load(currentId!)">Try again</UButton>
        </div>

        <template v-else>
          <!-- Record a finished service -->
          <div v-if="recording" class="shrink-0 border-b border-rule bg-run/10 px-5 py-3">
            <p class="mb-2 text-sm font-medium">When was the service done?</p>
            <div class="flex flex-wrap items-end gap-3">
              <UFormField label="Done on"><UInput v-model="doneOn" type="date" /></UFormField>
              <UCheckbox
                v-if="openWo"
                v-model="closeWo"
                :label="`Mark WO ${openWo.work_order_id} completed on this date`"
                class="pb-2"
              />
              <div class="flex gap-2">
                <UButton :loading="saving" @click="recordDone">Record service</UButton>
                <UButton variant="ghost" color="neutral" @click="recording = false">Cancel</UButton>
              </div>
            </div>
            <p v-if="nextAfter" class="mt-2 text-[13px] text-ink-2">The next one will be due {{ woShortDate(nextAfter, true) }}.</p>
          </div>

          <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <!-- At a glance -->
            <dl v-if="!isCreate" class="mb-5 grid grid-cols-3 gap-3 border-b border-rule pb-3 text-sm">
              <div><dt class="text-[13px] text-ink-2">Last done</dt><dd>{{ saved.last_service ? woShortDate(saved.last_service, true) : "Not recorded" }}</dd></div>
              <div><dt class="text-[13px] text-ink-2">Next due</dt><dd :class="due === 'overdue' ? 'text-down' : ''">{{ saved.next_service ? woShortDate(saved.next_service, true) : "Not set" }}</dd></div>
              <div><dt class="text-[13px] text-ink-2">Work order</dt>
                <dd>
                  <button v-if="openWo" type="button" class="cursor-pointer text-plan hover:underline" @click="goToWo(openWo.work_order_id)">WO {{ openWo.work_order_id }}, {{ (woStatusLabel[openWo.status] ?? openWo.status).toLowerCase() }}</button>
                  <span v-else>None open</span>
                </dd>
              </div>
            </dl>

            <!-- Checklist -->
            <section v-if="form.pm_plan_id" class="mb-5" aria-labelledby="pm-tasks-heading">
              <h3 id="pm-tasks-heading" class="mb-1 font-display text-base font-semibold">Checklist<span v-if="tasks.length" class="font-normal text-ink-2">, {{ tasks.length }} {{ tasks.length === 1 ? "task" : "tasks" }}</span></h3>
              <p v-if="loadingTasks" class="text-sm text-ink-2">Loading tasks…</p>
              <ol v-else-if="tasks.length" class="text-sm">
                <li v-for="t in shownTasks" :key="t.id" class="flex gap-2 border-b border-rule py-1.5 last:border-b-0">
                  <span class="mt-1 h-3 w-3 shrink-0 rounded-[2px] ring-1 ring-inset ring-ink-2" aria-hidden="true" />
                  <span>{{ t.task }}</span>
                </li>
              </ol>
              <p v-else-if="plan?.description" class="whitespace-pre-line text-sm">{{ plan.description }}</p>
              <p v-else class="text-sm text-ink-2">This plan has no tasks yet. Add them in Settings, PM plans.</p>
              <button v-if="tasks.length > 6" type="button" class="mt-1 cursor-pointer text-[13px] text-plan hover:underline" @click="showAllTasks = !showAllTasks">
                {{ showAllTasks ? "Show fewer" : `Show all ${tasks.length}` }}
              </button>
            </section>

            <!-- Past services -->
            <section v-if="!isCreate" class="mb-5" aria-labelledby="pm-history-heading">
              <h3 id="pm-history-heading" class="mb-1 font-display text-base font-semibold">Past services</h3>
              <ul v-if="historyShown.length" class="text-sm">
                <li v-for="w in historyShown" :key="w.work_order_id" class="border-b border-rule last:border-b-0">
                  <button type="button" class="flex w-full cursor-pointer items-baseline gap-2 py-1.5 text-left hover:bg-ground/60" @click="goToWo(w.work_order_id)">
                    <span class="w-24 shrink-0">{{ woShortDate(w.date_completed || w.issue_date, true) }}</span>
                    <span class="text-plan">WO {{ w.work_order_id }}</span>
                    <span class="text-ink-2">{{ historyNote(w) }}</span>
                  </button>
                </li>
              </ul>
              <p v-else class="text-sm text-ink-2">No work orders have been raised from this schedule yet.</p>
              <p v-if="history.length > 5" class="mt-1 text-[13px] text-ink-2">And {{ history.length - 5 }} earlier.</p>
            </section>

            <!-- Details -->
            <section aria-labelledby="pm-details-heading" :class="isCreate ? '' : 'border-t border-rule pt-4'">
              <h3 v-if="!isCreate" id="pm-details-heading" class="mb-3 font-display text-base font-semibold">Details</h3>
              <div class="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
                <UFormField label="Machine" required :error="triedSave && missing.asset ? 'Required' : undefined">
                  <USelectMenu v-model="form.asset_id" :items="assetOptions" value-key="value" placeholder="Search machines" class="w-full" />
                </UFormField>
                <UFormField label="Plan" required :error="triedSave && missing.plan ? 'Required' : undefined" :hint="plan ? pmPlanCadence(plan) : undefined">
                  <USelectMenu v-model="form.pm_plan_id" :items="planOptions" value-key="value" placeholder="Search plans" class="w-full" />
                </UFormField>
                <UFormField label="Last done">
                  <UInput v-model="form.last_service" type="date" class="w-full" />
                </UFormField>
                <UFormField label="Next due" :hint="nextIsWorkedOut ? 'From the last service and the plan' : 'Set a first date, or record the last service'">
                  <UInput v-if="!nextIsWorkedOut" v-model="form.next_service" type="date" class="w-full" />
                  <p v-else class="flex h-8 items-center text-sm">{{ nextPreview ? woShortDate(nextPreview, true) : "" }}</p>
                </UFormField>
              </div>
            </section>

            <p v-if="error" class="mt-4 rounded-[4px] bg-down/10 px-3 py-2 text-sm text-down" role="alert">{{ error }}</p>
          </div>

          <footer v-if="confirmingDelete" class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-rule bg-down/10 px-5 py-3">
            <p class="text-sm">Delete this schedule? It can't be recovered. Pausing keeps its history.</p>
            <div class="flex gap-2">
              <UButton variant="ghost" color="neutral" @click="confirmingDelete = false">Keep it</UButton>
              <UButton color="error" :loading="deleting" @click="confirmDelete">Delete schedule</UButton>
            </div>
          </footer>
          <footer v-else class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-rule px-5 py-3">
            <UButton v-if="!isCreate && isAdmin" variant="ghost" color="error" @click="confirmingDelete = true">Delete</UButton>
            <span v-else />
            <div class="flex gap-2">
              <UButton variant="ghost" color="neutral" @click="open = false">Cancel</UButton>
              <UButton v-if="isCreate" :loading="saving" @click="saveAndClose">Add schedule</UButton>
              <UButton v-else :variant="dirty ? 'solid' : 'outline'" :color="dirty ? 'primary' : 'neutral'" :loading="saving && !recording" @click="saveAndClose">{{ dirty ? "Save changes" : "Done" }}</UButton>
            </div>
          </footer>
        </template>
      </div>
    </template>
  </UModal>
</template>
