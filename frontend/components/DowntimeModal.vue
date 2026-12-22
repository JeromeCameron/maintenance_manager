<script setup lang="ts">
import type { Asset, AssetModel, Downtime, DowntimeFactor, WorkOrder } from "~/types"
import type { CommodityRate } from "~/composables/useCommodityRates"

/**
 * One record for a stoppage: pass an id to open it, or null to log a new one.
 * After logging, the record stays open on the new stoppage so delays can be added.
 */
const props = defineProps<{ downtimeId: number | null }>()
const open = defineModel<boolean>("open", { default: false })
const emit = defineEmits<{ saved: [d: Downtime]; deleted: [id: number] }>()

const { isAdmin } = useAuth()
const { get } = useApi()
const {
  getAll, getOne, create, update, remove, getCauses,
  getFactorTypes, getFactorsByDowntime, createFactor, updateFactor, removeFactor,
} = useDowntime()
const { getAll: getAssets, update: updateAsset } = useAssets()
const { getAll: getLocations } = useLocations()
const { getAll: getCommodityRates } = useCommodityRates()

const [
  { data: allDowntimes }, { data: assets }, { data: locations }, { data: causes },
  { data: factorTypes }, { data: workOrders }, { data: assetModels }, { data: rates },
] = await Promise.all([
  useAsyncData("downtimes", () => getAll()),
  useAsyncData("assets", () => getAssets()),
  useAsyncData("locations-select", () => getLocations()),
  useAsyncData("downtime-causes", () => getCauses()),
  useAsyncData("downtime-factor-types", () => getFactorTypes()),
  useAsyncData("work-orders", () => get<WorkOrder[]>("/work-orders")),
  useAsyncData("downtime-asset-models", () => get<AssetModel[]>("/asset-models").catch(() => [] as AssetModel[])),
  useAsyncData("downtime-commodity-rates", () => getCommodityRates().catch(() => [] as CommodityRate[])),
])

// ── Lookups ────────────────────────────────────────────────────
const assetById = computed(() => new Map((assets.value ?? []).map((a) => [a.asset_id, a])))
const location = (a?: Asset) => (a?.location_id != null ? (locations.value ?? []).find((l) => l.location_id === a.location_id) : undefined)
const causeName = computed(() => new Map((causes.value ?? []).map((c) => [c.cause_id, c.name])))
const factorName = computed(() => new Map((factorTypes.value ?? []).map((t) => [t.factor_type_id, t.name])))
const tileLabels = computed(() => assetTileLabels(groupAssetsBySite(assets.value ?? [])))
const num = (n: number) => n.toFixed(1).replace(/\.0$/, "")
const hrs = (n: number) => `${num(n)} h`
const clock = (t?: string | null) => (t ? t.slice(0, 5) : "")
const when = (d?: string | null, t?: string | null) => [woShortDate(d), clock(t)].filter(Boolean).join(", ")

const assetOptions = computed(() =>
  [...(assets.value ?? [])]
    .filter((a) => !["retired", "disposed"].includes(a.status as string) || a.asset_id === form.value.asset_id)
    .sort((a, b) => (a.alias || a.asset_id).localeCompare(b.alias || b.asset_id, undefined, { numeric: true }))
    .map((a) => ({ label: a.alias ? `${a.alias} (${a.asset_id})` : a.asset_id, value: a.asset_id })))
const causeOptions = computed(() => (causes.value ?? []).filter((c) => c.active !== false || c.cause_id === form.value.cause_id)
  .map((c) => ({ label: c.name, value: c.cause_id })))
const factorTypeOptions = computed(() => (factorTypes.value ?? []).filter((t) => t.active).map((t) => ({ label: t.name, value: t.factor_type_id })))
// Reka's combobox refuses items whose value is "", so "None" uses a sentinel that maps back to "" on the form.
const NO_WORK_ORDER = "none"
// This asset's work orders first, newest first.
const workOrderOptions = computed(() => {
  const mine = (w: WorkOrder) => w.asset_id === form.value.asset_id
  const list = [...(workOrders.value ?? [])].sort((a, b) => Number(mine(b)) - Number(mine(a)) || (b.work_order_id ?? 0) - (a.work_order_id ?? 0))
  return [
    { label: "None", value: NO_WORK_ORDER },
    ...list.map((w) => ({ label: `WO ${w.work_order_id}: ${w.description?.slice(0, 60) ?? ""}`, value: String(w.work_order_id) })),
  ]
})
const workOrderPick = computed({
  get: () => form.value.work_order || NO_WORK_ORDER,
  set: (v: string) => { form.value.work_order = v === NO_WORK_ORDER ? "" : v },
})

// ── State ──────────────────────────────────────────────────────
const currentId = ref<number | null>(null)
const isCreate = computed(() => currentId.value == null)
const form = ref<Partial<Downtime>>({})
const original = ref<Partial<Downtime>>({})
const factors = ref<DowntimeFactor[]>([])
const loading = ref(false)
const loadError = ref<string | null>(null)
const saving = ref(false)
const error = ref<string | null>(null)

function nowTime() {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
}
const defaultForm = (): Partial<Downtime> => ({
  planned: false, shift_asset: false, repeat_failure: false, temporary_fix: false,
  start_date: woTodayIso(), start_time: nowTime(), work_order: "",
})

// When logging, the shift pattern follows the asset's site.
watch(() => form.value.asset_id, (id, old) => {
  if (!isCreate.value || id === old) return
  form.value.shift_asset = !!location(assetById.value.get(id ?? ""))?.shift_depot
})

async function load(id: number) {
  loading.value = true
  loadError.value = null
  const isStale = () => !open.value || currentId.value !== id
  try {
    const [d, fs] = await Promise.all([getOne(id), getFactorsByDowntime(id).catch(() => [])])
    if (isStale()) return
    form.value = { ...d, work_order: d.work_order ?? "" }
    original.value = { ...form.value }
    factors.value = fs ?? []
  } catch (e: unknown) {
    if (isStale()) return
    loadError.value = (e as { message?: string }).message ?? "This stoppage couldn't be loaded."
  } finally {
    if (!isStale()) loading.value = false
  }
}

// ── Header ─────────────────────────────────────────────────────
const asset = computed(() => assetById.value.get(form.value.asset_id ?? ""))
const savedAsset = computed(() => assetById.value.get(original.value.asset_id ?? ""))
const isStopped = computed(() => !original.value.end_date)
const waitingHours = computed(() => factors.value.reduce((s, f) => s + (f.delay_hours ?? 0), 0))
const totalHours = computed(() => original.value.downtime_hours ?? 0)
const repairHours = computed(() => Math.max(0, totalHours.value - waitingHours.value))
const waitingTooLong = computed(() => waitingHours.value > totalHours.value + 0.05)

const title = computed(() => {
  if (isCreate.value) return "Log a stoppage"
  const name = savedAsset.value ? savedAsset.value.alias || savedAsset.value.asset_id : original.value.asset_id
  const at = when(original.value.start_date, original.value.start_time)
  return name ? `${name} stopped ${at}` : `Stoppage ${currentId.value}`
})
const subtitle = computed(() => {
  const o = original.value
  const bits = [
    o.cause_id != null ? causeName.value.get(o.cause_id) : "No cause recorded",
    o.planned ? "planned" : "unplanned",
  ].filter(Boolean).join(", ")
  return [bits, o.work_order ? `WO ${o.work_order}` : null].filter(Boolean).join(". ")
})
const stateLine = computed(() => {
  if (isCreate.value) return null
  const o = original.value
  const waiting = waitingHours.value > 0 ? `, ${num(Math.min(waitingHours.value, totalHours.value))} of them waiting` : ""
  if (isStopped.value) {
    return { text: `Still stopped: ${num(totalHours.value)} production hours${waiting}.`, tone: o.planned ? "text-ink" : "text-down" }
  }
  return { text: `Running again ${when(o.end_date, o.end_time)}. ${num(totalHours.value)} production hours${waiting}.`, tone: "text-ink" }
})

// Same formula as the Reports page: bales lost = hours × 60 / bale_time, valued at the rate in effect on the start date.
const impact = computed(() => {
  const a = savedAsset.value
  if (isCreate.value || a?.category !== "baler" || !totalHours.value) return null
  const model = (assetModels.value ?? []).find((m) => m.model_no === a.model_no)
  if (!model?.bale_time || !model?.bale_weight) return "Set the bale time and weight on this baler's model to see lost production."
  const bales = totalHours.value * (60 / model.bale_time)
  const weight = bales * model.bale_weight
  const day = original.value.start_date ?? woTodayIso()
  const rate = [...(rates.value ?? [])].sort((x, y) => y.effective_date.localeCompare(x.effective_date)).find((r) => r.effective_date <= day)
  const value = rate ? `, worth about $${Math.round(weight * rate.rate_per_lb).toLocaleString()}` : ""
  return `About ${Math.round(bales)} bales (${Math.round(weight).toLocaleString()} lb) not made${isStopped.value ? " so far" : ""}${value}.`
})

// Earlier stoppages of the same asset in the 60 days before this one.
const recentRepeats = computed(() => {
  const id = form.value.asset_id
  const start = woParseDay(form.value.start_date) ?? woToday()
  if (!id) return 0
  return (allDowntimes.value ?? []).filter((d) => {
    if (d.asset_id !== id || d.planned || d.downtime_id === currentId.value) return false
    const s = woParseDay(d.start_date)
    return !!s && s <= start && woDaysBetween(s, start) <= 60
  }).length
})

// ── Running again ──────────────────────────────────────────────
const restarting = ref(false)
const restartDraft = ref({ date: "", time: "", setRunning: true })
function startRestart() {
  restartDraft.value = { date: woTodayIso(), time: nowTime(), setRunning: !!savedAsset.value && savedAsset.value.status !== "operational" }
  restarting.value = true
}
async function finishRestart() {
  form.value.end_date = restartDraft.value.date || woTodayIso()
  form.value.end_time = restartDraft.value.time || nowTime()
  if (!(await persist())) return
  const a = savedAsset.value
  if (restartDraft.value.setRunning && a && a.status !== "operational") {
    try {
      await updateAsset(a.asset_id, { ...a, status: "operational", sub_status: null as unknown as undefined } as Asset)
      await refreshNuxtData("assets")
    } catch (e: unknown) {
      error.value = `The stoppage was ended, but ${a.alias || a.asset_id} couldn't be set to Running: ${(e as { message?: string }).message ?? "try again from the asset record."}`
    }
  }
  restarting.value = false
}

// ── Delays (exacerbating factors) ──────────────────────────────
const factorDraft = ref<Partial<DowntimeFactor>>({ resolved: false })
const editingFactorId = ref<number | null>(null)
const showFactorForm = ref(false)
const savingFactor = ref(false)
const factorError = ref<string | null>(null)
const factorAutoCalc = computed(() => !!(factorDraft.value.start_date && factorDraft.value.start_time))
const sortedFactors = computed(() => [...factors.value].sort((a, b) =>
  `${a.start_date ?? ""}${a.start_time ?? ""}`.localeCompare(`${b.start_date ?? ""}${b.start_time ?? ""}`)))

function resetFactorDraft() {
  factorDraft.value = { resolved: false }
  editingFactorId.value = null
  showFactorForm.value = false
  factorError.value = null
}
function startAddFactor() {
  resetFactorDraft()
  factorDraft.value = { resolved: false, start_date: original.value.start_date, start_time: original.value.start_time }
  showFactorForm.value = true
}
function startEditFactor(f: DowntimeFactor) {
  factorDraft.value = { ...f }
  editingFactorId.value = f.id ?? null
  factorError.value = null
  showFactorForm.value = true
}
async function submitFactor() {
  if (currentId.value == null) return
  if (!factorDraft.value.factor_type_id) { factorError.value = "Choose what the stoppage was waiting on."; return }
  savingFactor.value = true
  factorError.value = null
  try {
    const payload = { ...factorDraft.value, downtime_id: currentId.value } as DowntimeFactor
    if ((payload.delay_hours as unknown) === "") payload.delay_hours = undefined
    if (editingFactorId.value) {
      const updated = await updateFactor(editingFactorId.value, payload)
      factors.value = factors.value.map((f) => (f.id === updated.id ? updated : f))
    } else {
      factors.value = [...factors.value, await createFactor(payload)]
    }
    resetFactorDraft()
    emit("saved", original.value as Downtime)
  } catch (e: unknown) {
    factorError.value = (e as { message?: string }).message ?? "The delay couldn't be saved. Try again."
  } finally {
    savingFactor.value = false
  }
}
async function deleteFactor(id: number) {
  factorError.value = null
  try {
    await removeFactor(id)
    factors.value = factors.value.filter((f) => f.id !== id)
    if (editingFactorId.value === id) resetFactorDraft()
    emit("saved", original.value as Downtime)
  } catch (e: unknown) {
    factorError.value = (e as { message?: string }).message ?? "The delay couldn't be removed. Try again."
  }
}

// ── Save / delete ──────────────────────────────────────────────
async function persist(): Promise<boolean> {
  error.value = null
  if (!form.value.asset_id || !form.value.start_date || !form.value.start_time) {
    error.value = "Choose the asset and when it stopped."
    return false
  }
  if (form.value.end_date && !form.value.end_time) {
    error.value = "Add the time it was running again, or clear the date."
    return false
  }
  saving.value = true
  try {
    const payload = { ...form.value, work_order: form.value.work_order ?? "" } as Downtime
    if (!payload.end_date) { payload.end_date = undefined; payload.end_time = undefined }
    if ((payload.downtime_hours as unknown) === "") payload.downtime_hours = undefined
    if (isCreate.value) {
      const created = await create(payload)
      currentId.value = created.downtime_id ?? null
      emit("saved", created)
      if (currentId.value != null) await load(currentId.value)
    } else {
      const updated = await update(currentId.value!, payload)
      form.value = { ...updated, work_order: updated.work_order ?? "" }
      original.value = { ...form.value }
      emit("saved", updated)
    }
    return true
  } catch (e: unknown) {
    error.value = (e as { message?: string }).message ?? "The stoppage couldn't be saved. Try again."
    return false
  } finally {
    saving.value = false
  }
}
async function saveAndClose() {
  if (await persist()) open.value = false
}

const confirmingDelete = ref(false)
const deleting = ref(false)
async function confirmDelete() {
  if (currentId.value == null) return
  deleting.value = true
  error.value = null
  try {
    await remove(currentId.value)
    emit("deleted", currentId.value)
    open.value = false
  } catch (e: unknown) {
    error.value = (e as { message?: string }).message ?? "This stoppage couldn't be deleted. Try again."
  } finally {
    deleting.value = false
    confirmingDelete.value = false
  }
}

// ── Open ───────────────────────────────────────────────────────
// Kept last: it runs straight away when the window is mounted already open, and resets the state declared above.
watch([open, () => props.downtimeId], ([isOpen, id]) => {
  if (!isOpen) return
  error.value = null
  loadError.value = null
  restarting.value = false
  confirmingDelete.value = false
  resetFactorDraft()
  currentId.value = id ?? null
  if (id == null) {
    form.value = defaultForm()
    original.value = { ...form.value }
    factors.value = []
    loading.value = false
  } else {
    load(id)
  }
}, { immediate: true })

const segBase = "cursor-pointer border-l border-rule px-3 py-1.5 text-sm transition-colors first:border-l-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan"
const segOn = "bg-ink text-panel"
const segOff = "text-ink-2 hover:text-ink"
const barTones = ["bg-attn", "bg-attn/55"]
</script>

<template>
  <UModal v-model:open="open" :ui="{ content: 'max-w-3xl' }">
    <template #content>
      <div class="flex max-h-[90vh] min-h-[min(36rem,90vh)] w-full flex-col overflow-hidden rounded-lg bg-panel text-ink">

        <!-- Header -->
        <header class="shrink-0 border-b border-rule px-5 pb-3 pt-4">
          <div class="flex items-start gap-3">
            <span
              v-if="savedAsset && !isCreate"
              class="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-[4px] font-display text-sm font-semibold"
              :class="assetTileClass[savedAsset.status] ?? assetTileClass.retired"
              aria-hidden="true"
            >{{ tileLabels[savedAsset.asset_id] }}</span>
            <div class="min-w-0 flex-1">
              <h2 class="font-display text-[1.375rem] font-semibold leading-tight">{{ title }}</h2>
              <template v-if="!isCreate && !loading && !loadError">
                <p class="mt-0.5 text-[13px] text-ink-2">{{ subtitle }}</p>
                <p v-if="stateLine" class="mt-1 text-sm" :class="stateLine.tone">{{ stateLine.text }}</p>
                <p v-if="impact" class="text-[13px] text-ink-2">{{ impact }}</p>
                <NuxtLink v-if="model3dForAsset(asset)" :to="model3dLink(model3dForAsset(asset)!, { asset: asset!.asset_id })" class="mt-1 inline-flex items-center gap-1.5 text-sm text-plan hover:underline focus-visible:outline-2 focus-visible:outline-plan" @click="open = false">
                  <UIcon name="i-heroicons-cube-transparent" class="h-4 w-4" />Troubleshoot on the 3D model
                </NuxtLink>
              </template>
            </div>
            <UButton v-if="!isCreate && isStopped && !restarting && !loading && !loadError" class="hidden shrink-0 sm:inline-flex" @click="startRestart">Running again</UButton>
            <UButton variant="ghost" color="neutral" size="sm" icon="i-heroicons-x-mark" aria-label="Close" class="shrink-0" @click="open = false" />
          </div>
          <UButton v-if="!isCreate && isStopped && !restarting && !loading && !loadError" block class="mt-3 sm:hidden" @click="startRestart">Running again</UButton>
        </header>

        <div v-if="loading" class="flex flex-1 items-center justify-center text-sm text-ink-2">Loading stoppage…</div>
        <div v-else-if="loadError" class="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center text-sm">
          <p>{{ loadError }}</p>
          <UButton variant="outline" color="neutral" size="sm" @click="load(currentId!)">Try again</UButton>
        </div>

        <template v-else>
          <!-- Running again -->
          <div v-if="restarting" class="shrink-0 border-b border-rule bg-run/10 px-5 py-3">
            <p class="mb-2 text-sm font-medium">When was it running again?</p>
            <div class="flex flex-wrap items-end gap-3">
              <UFormField label="Date"><UInput v-model="restartDraft.date" type="date" /></UFormField>
              <UFormField label="Time"><UInput v-model="restartDraft.time" type="time" /></UFormField>
              <UCheckbox
                v-if="savedAsset && savedAsset.status !== 'operational'"
                v-model="restartDraft.setRunning"
                :label="`Set ${savedAsset.alias || savedAsset.asset_id} to Running`"
                class="pb-2"
              />
              <div class="flex gap-2">
                <UButton :loading="saving" @click="finishRestart">End stoppage</UButton>
                <UButton variant="ghost" color="neutral" @click="restarting = false">Not yet</UButton>
              </div>
            </div>
          </div>

          <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <div class="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
              <UFormField label="What happened" class="sm:col-span-2">
                <UTextarea v-model="form.details" :rows="2" autoresize placeholder="Hydraulic oil coming from the cylinder cap" class="w-full" />
              </UFormField>
              <UFormField label="Asset" required>
                <USelectMenu v-model="form.asset_id" :items="assetOptions" value-key="value" placeholder="Search assets" class="w-full" />
              </UFormField>
              <UFormField label="Cause">
                <USelect v-model="form.cause_id" :items="causeOptions" placeholder="Not known yet" class="w-full" />
              </UFormField>
              <UFormField label="Stopped at" required>
                <div class="flex gap-2">
                  <UInput v-model="form.start_date" type="date" aria-label="Stopped on date" class="min-w-0 flex-1" />
                  <UInput v-model="form.start_time" type="time" aria-label="Stopped at time" class="w-28" />
                </div>
              </UFormField>
              <UFormField label="Running again at" :hint="!form.end_date ? 'Still stopped' : undefined">
                <div class="flex gap-2">
                  <UInput v-model="form.end_date" type="date" aria-label="Running again date" class="min-w-0 flex-1" />
                  <UInput v-model="form.end_time" type="time" aria-label="Running again time" class="w-28" />
                </div>
              </UFormField>

              <div class="flex flex-wrap items-center gap-x-4 gap-y-2 sm:col-span-2">
                <div class="inline-flex overflow-hidden rounded-[4px] border border-rule" role="radiogroup" aria-label="Planned or unplanned">
                  <button
                    v-for="p in [{ v: false, l: 'Unplanned' }, { v: true, l: 'Planned' }]"
                    :key="p.l" type="button" role="radio" :aria-checked="form.planned === p.v"
                    :class="[segBase, form.planned === p.v ? segOn : segOff]"
                    @click="form.planned = p.v"
                  >{{ p.l }}</button>
                </div>
                <div class="inline-flex overflow-hidden rounded-[4px] border border-rule" role="radiogroup" aria-label="Shift pattern">
                  <button
                    v-for="s in [{ v: false, l: 'One shift' }, { v: true, l: 'Two shifts' }]"
                    :key="s.l" type="button" role="radio" :aria-checked="!!form.shift_asset === s.v"
                    :class="[segBase, !!form.shift_asset === s.v ? segOn : segOff]"
                    @click="form.shift_asset = s.v"
                  >{{ s.l }}</button>
                </div>
                <p class="text-[13px] text-ink-2">
                  Hours count {{ form.shift_asset ? "16" : "8" }} production hours a day and skip holidays<template v-if="location(asset)">; {{ location(asset)!.name }} runs {{ location(asset)!.shift_depot ? "two shifts" : "one shift" }}</template>.
                </p>
              </div>

              <UFormField v-if="!form.start_time" label="Hours" hint="Typed, because there's no start time to count from">
                <UInput v-model.number="form.downtime_hours" type="number" step="0.25" min="0" class="w-full" />
              </UFormField>
              <UFormField label="Component affected" :class="form.start_time ? '' : ''">
                <UInput v-model="form.component_affected" placeholder="Hydraulic main cylinder" class="w-full" />
              </UFormField>
              <UFormField label="Work order">
                <USelectMenu v-model="workOrderPick" :items="workOrderOptions" value-key="value" placeholder="None" class="w-full" />
              </UFormField>
            </div>

            <!-- Where the time went -->
            <section v-if="!isCreate" class="mt-5 border-t border-rule pt-4" aria-labelledby="dt-time-heading">
              <div class="mb-2 flex items-baseline justify-between gap-3">
                <h3 id="dt-time-heading" class="font-display text-base font-semibold">Where the time went</h3>
                <span class="text-[13px] text-ink-2">{{ hrs(totalHours) }}{{ isStopped ? " so far" : "" }}</span>
              </div>
              <div v-if="totalHours > 0" class="flex h-2.5 overflow-hidden rounded-[2px] bg-rule/40" aria-hidden="true">
                <span class="bg-ink" :style="{ width: `${(repairHours / Math.max(totalHours, waitingHours)) * 100}%` }" />
                <span
                  v-for="(f, i) in sortedFactors"
                  :key="f.id"
                  :class="barTones[i % 2]"
                  :style="{ width: `${((f.delay_hours ?? 0) / Math.max(totalHours, waitingHours)) * 100}%` }"
                />
              </div>
              <ul class="mt-2 text-sm">
                <li class="flex justify-between gap-3 py-1"><span>Repair</span><span>{{ hrs(repairHours) }}</span></li>
                <li v-for="f in sortedFactors" :key="f.id" class="flex items-center justify-between gap-3 border-t border-rule/60 py-1">
                  <span class="min-w-0">
                    {{ factorName.get(f.factor_type_id) ?? "Other delay" }}<span v-if="f.notes" class="text-ink-2">: {{ f.notes }}</span>
                    <span v-if="!f.resolved" class="text-attn-ink"> ongoing</span>
                  </span>
                  <span class="flex shrink-0 items-center gap-1">
                    {{ f.delay_hours != null ? hrs(f.delay_hours) : "—" }}
                    <UButton variant="ghost" color="neutral" size="xs" icon="i-heroicons-eye" :aria-label="`Edit ${factorName.get(f.factor_type_id) ?? 'delay'}`" @click="startEditFactor(f)" />
                    <UButton variant="ghost" color="error" size="xs" icon="i-heroicons-trash" :aria-label="`Remove ${factorName.get(f.factor_type_id) ?? 'delay'}`" @click="deleteFactor(f.id!)" />
                  </span>
                </li>
              </ul>
              <p v-if="waitingTooLong" class="mt-1 text-[13px] text-attn-ink">
                The delays add up to {{ hrs(waitingHours) }}, more than the stoppage itself. Check their start and end times.
              </p>

              <button v-if="!showFactorForm" type="button" class="mt-2 cursor-pointer text-sm text-plan hover:underline" @click="startAddFactor">Add a delay</button>
              <div v-else class="mt-3 rounded-md border border-rule p-3">
                <p class="mb-2 text-sm font-medium">{{ editingFactorId ? "Change this delay" : "What was it waiting on?" }}</p>
                <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <UFormField label="Waiting on" class="sm:col-span-2">
                    <USelect v-model="factorDraft.factor_type_id" :items="factorTypeOptions" placeholder="Choose a reason" class="w-full" />
                  </UFormField>
                  <UFormField label="From">
                    <div class="flex gap-2">
                      <UInput v-model="factorDraft.start_date" type="date" aria-label="Delay start date" class="min-w-0 flex-1" />
                      <UInput v-model="factorDraft.start_time" type="time" aria-label="Delay start time" class="w-28" />
                    </div>
                  </UFormField>
                  <UFormField label="Until" :hint="!factorDraft.end_date ? 'Still waiting' : undefined">
                    <div class="flex gap-2">
                      <UInput v-model="factorDraft.end_date" type="date" aria-label="Delay end date" class="min-w-0 flex-1" />
                      <UInput v-model="factorDraft.end_time" type="time" aria-label="Delay end time" class="w-28" />
                    </div>
                  </UFormField>
                  <UFormField v-if="!factorAutoCalc" label="Hours" hint="Typed, because there's no start time">
                    <UInput v-model.number="factorDraft.delay_hours" type="number" step="0.25" min="0" class="w-full" />
                  </UFormField>
                  <UFormField label="Notes" :class="factorAutoCalc ? 'sm:col-span-2' : ''">
                    <UInput v-model="factorDraft.notes" placeholder="Waiting on contractor for back-up o-rings" class="w-full" />
                  </UFormField>
                </div>
                <div class="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <UCheckbox v-model="factorDraft.resolved" label="No longer waiting" />
                  <div class="flex gap-2">
                    <UButton variant="ghost" color="neutral" size="sm" @click="resetFactorDraft">Cancel</UButton>
                    <UButton size="sm" :loading="savingFactor" @click="submitFactor">{{ editingFactorId ? "Update delay" : "Add delay" }}</UButton>
                  </div>
                </div>
                <p v-if="factorAutoCalc" class="mt-2 text-xs text-ink-2">Hours are counted from the times, the same way as the stoppage.</p>
              </div>
              <UAlert v-if="factorError" color="error" variant="soft" :description="factorError" class="mt-3" />
            </section>

            <!-- Investigation -->
            <section class="mt-5 border-t border-rule pt-4" aria-label="Investigation">
              <div class="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
                <UFormField label="Root cause">
                  <UTextarea v-model="form.root_cause" :rows="2" autoresize class="w-full" />
                </UFormField>
                <UFormField label="Corrective action">
                  <UTextarea v-model="form.corrective_action" :rows="2" autoresize class="w-full" />
                </UFormField>
              </div>
              <p v-if="recentRepeats > 0 && !form.planned" class="mt-4 text-[13px] text-attn-ink">
                {{ asset?.alias || form.asset_id }} stopped {{ recentRepeats }} other {{ recentRepeats === 1 ? "time" : "times" }} in the 60 days before this.
              </p>
              <div class="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                <span class="flex items-center gap-2">
                  <span class="text-ink-2">Repeat failure</span>
                  <span class="inline-flex overflow-hidden rounded-[4px] border border-rule" role="radiogroup" aria-label="Repeat failure">
                    <button v-for="o in [{ v: false, l: 'No' }, { v: true, l: 'Yes' }]" :key="o.l" type="button" role="radio"
                      :aria-checked="!!form.repeat_failure === o.v" :class="[segBase, !!form.repeat_failure === o.v ? segOn : segOff]"
                      @click="form.repeat_failure = o.v">{{ o.l }}</button>
                  </span>
                </span>
                <span class="flex items-center gap-2">
                  <span class="text-ink-2">Temporary fix</span>
                  <span class="inline-flex overflow-hidden rounded-[4px] border border-rule" role="radiogroup" aria-label="Temporary fix">
                    <button v-for="o in [{ v: false, l: 'No' }, { v: true, l: 'Yes' }]" :key="o.l" type="button" role="radio"
                      :aria-checked="!!form.temporary_fix === o.v" :class="[segBase, !!form.temporary_fix === o.v ? segOn : segOff]"
                      @click="form.temporary_fix = o.v">{{ o.l }}</button>
                  </span>
                </span>
              </div>
            </section>

            <p v-if="isCreate" class="mt-5 border-t border-rule pt-4 text-[13px] text-ink-2">
              Once it's logged, you can record what the stoppage was waiting on.
            </p>
          </div>

          <div v-if="error" class="shrink-0 px-5 pb-3"><UAlert color="error" variant="soft" :description="error" /></div>

          <footer v-if="confirmingDelete" class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-rule bg-down/10 px-5 py-3">
            <p class="text-sm">Delete this stoppage and its delays? They can't be recovered.</p>
            <div class="flex gap-2">
              <UButton variant="ghost" color="neutral" @click="confirmingDelete = false">Keep it</UButton>
              <UButton color="error" :loading="deleting" @click="confirmDelete">Delete stoppage</UButton>
            </div>
          </footer>
          <footer v-else class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-rule px-5 py-3">
            <UButton v-if="!isCreate && isAdmin" variant="ghost" color="error" @click="confirmingDelete = true">Delete</UButton>
            <span v-else />
            <div class="flex gap-2">
              <UButton variant="ghost" color="neutral" @click="open = false">Cancel</UButton>
              <UButton v-if="isCreate" :loading="saving" @click="persist">Log stoppage</UButton>
              <UButton v-else :loading="saving && !restarting" @click="saveAndClose">Save changes</UButton>
            </div>
          </footer>
        </template>
      </div>
    </template>
  </UModal>
</template>
