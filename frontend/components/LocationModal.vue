<script setup lang="ts">
import type { Asset, Location, WorkOrder } from "~/types"

/**
 * One site on a single page: what's running there, what it can bale in a shift, and its details.
 * Pass an id to open it, or null to add one. Clicking a machine asks the page to open it.
 */
const props = defineProps<{ locationId: number | null }>()
const open = defineModel<boolean>("open", { default: false })
const emit = defineEmits<{ saved: [l: Location]; deleted: [id: number]; openAsset: [id: string] }>()

const { isAdmin } = useAuth()
const { getAll, getOne, create, update, remove } = useLocations()
const { getAll: getAssets, getAllScores } = useAssets()
const { getAll: getModels } = useAssetModels()
const { getAll: getWorkOrders } = useWorkOrders()

const [{ data: locations }, { data: assets }, { data: models }, { data: scores }, { data: workOrders }] = await Promise.all([
  useAsyncData("locations-select", () => getAll()),
  useAsyncData("assets", () => getAssets()),
  useAsyncData("all-asset-models", () => getModels()),
  useAsyncData("all-asset-scores", () => getAllScores()),
  useAsyncData("work-orders", () => getWorkOrders().catch(() => [] as WorkOrder[])),
])

// ── State ──────────────────────────────────────────────────────
const currentId = ref<number | null>(null)
const isCreate = computed(() => currentId.value == null)
const defaults = (): Partial<Location> => ({ typ: "depot", shift_depot: false, shift_length: 8 })
const form = ref<Partial<Location>>(defaults())
const original = ref<Partial<Location>>({})
const loading = ref(false)
const loadError = ref<string | null>(null)
const saving = ref(false)
const error = ref<string | null>(null)
const confirmingDelete = ref(false)
const deleting = ref(false)
const showRetired = ref(false)

async function load(id: number) {
  loading.value = true
  loadError.value = null
  try {
    const l = await getOne(id)
    form.value = { ...l }
    original.value = { ...l }
  } catch {
    loadError.value = "This site couldn't be loaded."
  } finally { loading.value = false }
}

watch([open, () => props.locationId], ([isOpen, id]) => {
  if (!isOpen) return
  error.value = null
  confirmingDelete.value = false
  showRetired.value = false
  currentId.value = id ?? null
  if (id == null) { form.value = defaults(); original.value = { ...form.value } }
  else load(id)
}, { immediate: true })

// ── What's here ────────────────────────────────────────────────
const here = computed(() => (assets.value ?? []).filter((a) => a.location_id === currentId.value && currentId.value != null)
  .sort((a, b) => a.asset_id.localeCompare(b.asset_id, undefined, { numeric: true })))
const inService = computed(() => here.value.filter(siteInService))
const retired = computed(() => here.value.filter((a) => !siteInService(a)))
// Labelled from machines in service only, as the page and dashboard do
const labels = computed(() => assetTileLabels([inService.value]))
const name = (a: Asset) => a.alias || a.asset_id
const openWos = computed(() => {
  const ids = new Set(here.value.map((a) => a.asset_id))
  return (workOrders.value ?? []).filter((w) => w.asset_id && ids.has(w.asset_id) && !WO_DONE.includes(w.status as string))
})
const wosFor = (a: Asset) => openWos.value.filter((w) => w.asset_id === a.asset_id).length

// ── Baling capacity, baler by baler ────────────────────────────
const shiftHours = computed(() => form.value.shift_length || 8)
const shiftWords = computed(() => `${[8, 11, 18].includes(shiftHours.value) ? "an" : "a"} ${shiftHours.value}-hour shift`)
interface BalerRow { a: Asset; model?: string; spec: string; bales: number | null; lb: number | null; running: boolean }
const balerRows = computed<BalerRow[]>(() => inService.value.filter((a) => a.category === "baler").map((a) => {
  const m = (models.value ?? []).find((x) => x.model_no === a.model_no)
  const ok = !!(m?.bale_time && m.bale_weight)
  const bales = ok ? Math.floor((shiftHours.value * 60) / m!.bale_time!) : null
  const kind = m?.baler_type ? `${m.baler_type.charAt(0).toUpperCase()}${m.baler_type.slice(1)}` : ""
  const spec = ok
    ? finSentences([kind, `${m!.bale_weight!.toLocaleString()} lb bales${m!.bale_size ? `, ${m!.bale_size}` : ""}, one every ${m!.bale_time} minutes`])
    : !m || /^unknown$/i.test(m.model_no) ? "Model not recorded, so it isn't counted"
      : `Not counted: the ${m.model_no} model has no ${m.bale_time ? "bale weight" : "bale time"} yet`
  return { a, model: m?.model_no, spec, bales, lb: bales != null ? bales * m!.bale_weight! : null, running: a.status === "operational" }
}).sort((x, y) => (y.lb ?? -1) - (x.lb ?? -1)))
const potentialLb = computed(() => balerRows.value.reduce((t, r) => t + (r.lb ?? 0), 0))
const runningLb = computed(() => balerRows.value.filter((r) => r.running).reduce((t, r) => t + (r.lb ?? 0), 0))
const runningBales = computed(() => balerRows.value.filter((r) => r.running).reduce((t, r) => t + (r.bales ?? 0), 0))
const lostRows = computed(() => balerRows.value.filter((r) => !r.running && r.lb))
const tonnes = (lb: number) => (lb / 2204.6).toLocaleString(undefined, { maximumFractionDigits: 1 })
const capacityLine = computed(() => {
  if (!potentialLb.value) return ""
  if (!lostRows.value.length) return `All balers running: about ${siteLb(runningLb.value)} (${tonnes(runningLb.value)} tonnes) in ${runningBales.value} bales over ${shiftWords.value}.`
  const pct = Math.round((runningLb.value / potentialLb.value) * 100)
  return `Baling about ${siteLb(runningLb.value)} of a possible ${siteLb(potentialLb.value)} in ${shiftWords.value}, ${pct}% of capacity.`
})
const lostLine = computed(() => {
  const l = lostRows.value
  if (!l.length) return ""
  const lb = l.reduce((t, r) => t + (r.lb ?? 0), 0)
  const names = siteListNames(l.map((r) => name(r.a)))
  return `${names} being ${l.every((r) => r.a.status === "maintenance") ? "in maintenance" : "down"} costs about ${siteLb(lb)} a shift, ${siteLb(lb * 5)} over a five-shift week.`
})
const barTone = (r: BalerRow) => (r.running ? "bg-run" : r.a.status === "maintenance" ? "bg-attn" : "bg-down")
const scoreOf = (a: Asset) => siteCriticality((scores.value ?? []).find((s) => s.asset_id === a.asset_id))

const kindOrder = ["baler", "conveyor", "scale", "forklift", "bobcat"]
const byKind = computed(() => {
  const m = new Map<string, Asset[]>()
  for (const a of inService.value) {
    const k = String(a.category ?? "other")
    // Balers are listed under baling capacity
    if (k === "baler") continue
    if (!m.has(k)) m.set(k, [])
    m.get(k)!.push(a)
  }
  for (const list of m.values()) list.sort((x, y) => (labels.value[x.asset_id] ?? "").localeCompare(labels.value[y.asset_id] ?? "", undefined, { numeric: true }))
  return [...m.entries()].sort((a, b) => (kindOrder.indexOf(a[0]) + 99) % 99 - (kindOrder.indexOf(b[0]) + 99) % 99)
})
const kindPlural: Record<string, string> = { baler: "Balers", conveyor: "Conveyors", scale: "Scales", forklift: "Forklifts", bobcat: "Bobcats" }

// ── Header words ───────────────────────────────────────────────
const title = computed(() => (isCreate.value ? "New site" : original.value.name || "Site"))
const subtitle = computed(() => {
  if (isCreate.value) return "Add a depot or redemption centre. Machines are placed here from their own records."
  const o = original.value
  return `${finSentences([o.parish, o.typ ? siteTypeLabel[o.typ] : "", o.shift_depot ? `Shift depot, ${o.shift_length || 8} hours` : ""])}.`
})
const stateLine = computed(() => {
  if (isCreate.value) return { text: "", tone: "" }
  const s = inService.value
  if (!s.length) return { text: "No machines here.", tone: "text-ink-2" }
  const down = s.filter((a) => a.status === "out_of_service")
  const maint = s.filter((a) => a.status === "maintenance")
  const wo = openWos.value.length ? ` ${openWos.value.length} open ${openWos.value.length === 1 ? "work order" : "work orders"}.` : ""
  if (down.length) return { text: `${down.length} of ${s.length} machines down: ${siteListNames(down.map(name))}.${wo}`, tone: "text-down" }
  if (maint.length) return { text: `${maint.length} of ${s.length} in maintenance: ${siteListNames(maint.map(name))}.${wo}`, tone: "text-attn-ink" }
  return { text: `All ${s.length} machines running.${wo}`, tone: "text-run" }
})
const criticalLine = computed(() => {
  const crit = inService.value.filter((a) => (scoreOf(a) ?? 0) >= 10)
  if (!crit.length) return ""
  const down = crit.filter((a) => a.status !== "operational")
  const what = `${crit.length} critical ${crit.length === 1 ? "machine" : "machines"}`
  if (!down.length) return `${what}, ${crit.length === 1 ? "running" : "all running"}.`
  return `${what}, ${down.length === crit.length ? (crit.length === 1 ? "and it's not running" : "none running") : `${down.length} not running`}.`
})

// ── Saving ─────────────────────────────────────────────────────
const dirty = computed(() => JSON.stringify(form.value) !== JSON.stringify(original.value))
async function save() {
  error.value = null
  const f = form.value
  if (!f.name?.trim()) { error.value = "Add the site's name."; return }
  if (!f.parish?.trim()) { error.value = "Add the parish."; return }
  if (!f.supervisor?.trim()) { error.value = "Add the supervisor."; return }
  if (!f.contact_no?.trim()) { error.value = "Add a contact number."; return }
  if (isCreate.value && (locations.value ?? []).some((l) => l.name.trim().toLowerCase() === f.name!.trim().toLowerCase())) {
    error.value = `There's already a site called ${f.name.trim()}.`; return
  }
  saving.value = true
  try {
    const body = { ...f, name: f.name.trim(), parish: f.parish.trim(), supervisor: f.supervisor.trim(), contact_no: f.contact_no.trim(), latitude: f.latitude?.trim() || undefined, longitude: f.longitude?.trim() || undefined } as Location
    const saved = isCreate.value ? await create(body) : await update(currentId.value!, body)
    emit("saved", saved)
    open.value = false
  } catch (e) {
    error.value = (e as { message?: string }).message ?? "The site couldn't be saved."
  } finally { saving.value = false }
}
async function confirmDelete() {
  deleting.value = true
  try {
    await remove(currentId.value!)
    emit("deleted", currentId.value!)
    open.value = false
  } catch (e) {
    error.value = (e as { message?: string }).message ?? "The site couldn't be deleted. Move its machines elsewhere first."
    confirmingDelete.value = false
  } finally { deleting.value = false }
}
const parishes = ["Kingston & St. Andrew", "St. Thomas", "Portland", "St. Mary", "St. Ann", "Trelawny", "St. James", "Hanover", "Westmoreland", "St. Elizabeth", "Manchester", "Clarendon", "St. Catherine"]
const segBase = "cursor-pointer border-l border-rule px-3 py-1 text-sm transition-colors first:border-l-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan"
</script>

<template>
  <UModal v-model:open="open" :ui="{ content: 'max-w-2xl' }">
    <template #content>
      <div class="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-lg bg-panel text-ink">
        <header class="shrink-0 border-b border-rule px-5 pb-3 pt-4">
          <div class="flex items-start gap-3">
            <div class="min-w-0 flex-1">
              <h2 class="font-display text-[1.375rem] font-semibold leading-tight">{{ title }}</h2>
              <p v-if="!loading && !loadError" class="mt-0.5 text-[13px] text-ink-2">{{ subtitle }}</p>
              <p v-if="!loading && !loadError && stateLine.text" class="mt-1 text-sm" :class="stateLine.tone">{{ stateLine.text }}</p>
              <NuxtLink v-if="!isCreate && model3dForSite(currentId)" :to="model3dLink(model3dForSite(currentId)!, { site: currentId! })" class="mt-1 inline-flex items-center gap-1.5 text-sm text-plan hover:underline focus-visible:outline-2 focus-visible:outline-plan" @click="open = false">
                <UIcon name="i-heroicons-cube-transparent" class="h-4 w-4" />{{ model3dForSite(currentId)!.title }}, 3D model
              </NuxtLink>
            </div>
            <UButton variant="ghost" color="neutral" size="sm" icon="i-heroicons-x-mark" aria-label="Close" class="shrink-0" @click="open = false" />
          </div>
        </header>

        <div v-if="loading" class="flex min-h-48 flex-1 items-center justify-center text-sm text-ink-2">Loading site…</div>
        <div v-else-if="loadError" class="flex min-h-48 flex-1 flex-col items-center justify-center gap-2 px-6 text-center text-sm">
          <p>{{ loadError }}</p>
          <UButton variant="outline" color="neutral" size="sm" @click="load(currentId!)">Try again</UButton>
        </div>

        <template v-else>
          <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <template v-if="!isCreate">
              <section v-if="balerRows.length" aria-labelledby="site-baling">
                <h3 id="site-baling" class="font-display text-base font-semibold">Baling capacity</h3>
                <p v-if="capacityLine" class="mt-0.5 text-sm">{{ capacityLine }}</p>
                <p v-if="lostLine" class="text-sm text-down">{{ lostLine }}</p>
                <p v-if="!potentialLb" class="mt-0.5 text-sm text-ink-2">None of these balers' models has a bale time and weight yet, so capacity can't be worked out. Add them under asset models.</p>
                <!-- Each baler's share of a full shift, coloured by whether it's running -->
                <div v-if="potentialLb" class="mt-2 flex h-3 gap-[2px] overflow-hidden rounded-[2px]" aria-hidden="true">
                  <span v-for="r in balerRows.filter((x) => x.lb)" :key="r.a.asset_id" :class="barTone(r)" :style="{ flexGrow: r.lb! }" />
                </div>
                <ul class="mt-2">
                  <li v-for="r in balerRows" :key="r.a.asset_id" class="border-t border-rule">
                    <button
                      type="button"
                      class="flex w-full cursor-pointer items-center gap-3 py-2 text-left hover:bg-ground/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan"
                      @click="emit('openAsset', r.a.asset_id)"
                    >
                    <span class="flex h-6 w-8 shrink-0 items-center justify-center rounded-[3px] font-display text-[12px] font-semibold" :class="assetTileClass[r.a.status as string]">{{ labels[r.a.asset_id] }}</span>
                    <span class="min-w-0 flex-1">
                      <span class="block text-[14px]"><span class="font-medium">{{ name(r.a) }}</span> <span class="text-ink-2">{{ r.model }}</span></span>
                      <span class="block text-[13px] text-ink-2">{{ r.spec }}<template v-if="wosFor(r.a)">. {{ wosFor(r.a) }} open WO</template></span>
                    </span>
                    <span v-if="r.lb != null" class="shrink-0 text-right">
                      <span class="block tabular-nums" :class="r.running ? 'font-medium' : 'text-ink-2 line-through'">{{ siteLb(r.lb) }}</span>
                      <span class="block text-[12px]" :class="r.running ? 'text-ink-2' : 'text-down'">{{ r.running ? `${r.bales} ${r.bales === 1 ? "bale" : "bales"} a shift` : `${assetStatusLabel[r.a.status as string]}, ${r.bales} bales lost` }}</span>
                    </span>
                    <span v-else class="shrink-0 text-[13px]" :class="r.running ? 'text-ink-2' : 'text-down'">{{ assetStatusLabel[r.a.status as string] }}</span>
                    </button>
                  </li>
                </ul>
                <p class="mt-1 text-[12px] text-ink-2">Worked out from each model's bale time and weight over the shift hours set below.</p>
              </section>
              <p v-if="criticalLine" class="mt-3 text-sm text-ink-2">{{ criticalLine }}</p>

              <section v-for="[kind, list] in byKind" :key="kind" class="mt-5">
                <h3 class="text-[13px] text-ink-2">{{ kindPlural[kind] ?? kind }}, {{ list.length }}</h3>
                <ul class="mt-1">
                  <li v-for="a in list" :key="a.asset_id" class="border-t border-rule">
                    <button
                      type="button"
                      class="flex w-full cursor-pointer items-center gap-3 py-2 text-left hover:bg-ground/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan"
                      @click="emit('openAsset', a.asset_id)"
                    >
                      <span class="flex h-6 w-8 shrink-0 items-center justify-center rounded-[3px] font-display text-[12px] font-semibold" :class="assetTileClass[a.status as string]">{{ labels[a.asset_id] }}</span>
                      <span class="min-w-0 flex-1 text-[14px]">
                        <span class="font-medium">{{ name(a) }}</span>
                        <span class="ml-1.5 text-ink-2">{{ finSentences([a.alias ? a.asset_id : "", a.model_no]) }}</span>
                      </span>
                      <span class="shrink-0 text-right text-[13px]" :class="a.status === 'out_of_service' ? 'text-down' : a.status === 'maintenance' ? 'text-attn-ink' : 'text-ink-2'">
                        {{ assetStatusLabel[a.status as string] }}<template v-if="wosFor(a)">, {{ wosFor(a) }} open WO</template>
                      </span>
                    </button>
                  </li>
                </ul>
              </section>
              <p v-if="!inService.length" class="text-sm text-ink-2">No machines are placed here. Set a machine's site from its own record.</p>
              <button v-if="retired.length" type="button" class="mt-2 cursor-pointer text-[13px] text-plan hover:underline" :aria-expanded="showRetired" @click="showRetired = !showRetired">
                {{ showRetired ? "Hide" : "Show" }} {{ retired.length }} retired
              </button>
              <ul v-if="showRetired" class="mt-1">
                <li v-for="a in retired" :key="a.asset_id" class="border-t border-rule">
                  <button type="button" class="w-full cursor-pointer py-2 text-left text-[14px] text-ink-2 hover:bg-ground/60" @click="emit('openAsset', a.asset_id)">{{ name(a) }} <span class="ml-1">{{ assetStatusLabel[a.status as string] }}</span></button>
                </li>
              </ul>
            </template>

            <!-- Details -->
            <h3 class="text-[13px] text-ink-2" :class="isCreate ? '' : 'mt-6 border-t border-ink pt-3'">Details</h3>
            <div class="mt-2 grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
              <UFormField label="Name" required><UInput v-model="form.name" placeholder="Morant Bay" class="w-full" /></UFormField>
              <UFormField label="Kind of site">
                <div class="inline-flex overflow-hidden rounded-[4px] border border-rule" role="radiogroup" aria-label="Kind of site">
                  <button
                    v-for="t in ['depot', 'redemption_centre']" :key="t" type="button" role="radio" :aria-checked="form.typ === t"
                    :class="[segBase, form.typ === t ? 'bg-ink text-panel' : 'text-ink-2 hover:text-ink']"
                    @click="form.typ = t as Location['typ']"
                  >{{ siteTypeLabel[t] }}</button>
                </div>
              </UFormField>
              <UFormField label="Parish" required><USelectMenu v-model="form.parish" :items="parishes" create-item placeholder="Choose a parish" class="w-full" @create="(v: string) => (form.parish = v)" /></UFormField>
              <UFormField label="Supervisor" required><UInput v-model="form.supervisor" class="w-full" /></UFormField>
              <UFormField label="Contact number" required><UInput v-model="form.contact_no" type="tel" placeholder="1-876-000-0000" class="w-full" /></UFormField>
              <div class="grid grid-cols-2 items-end gap-3">
                <UFormField label="Shift hours"><UInput v-model.number="form.shift_length" type="number" min="1" max="24" class="w-full" /></UFormField>
                <UCheckbox v-model="form.shift_depot" label="Runs shifts" class="pb-2" />
              </div>
              <UFormField label="Latitude" hint="Optional"><UInput v-model="form.latitude" placeholder="17.9971" class="w-full" /></UFormField>
              <UFormField label="Longitude" hint="Optional"><UInput v-model="form.longitude" placeholder="-76.7936" class="w-full" /></UFormField>
            </div>

            <p v-if="error" class="mt-4 rounded-[4px] bg-down/10 px-3 py-2 text-sm text-down" role="alert">{{ error }}</p>
          </div>

          <footer v-if="confirmingDelete" class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-rule bg-down/10 px-5 py-3">
            <p class="text-sm">{{ here.length ? `Delete this site? Its ${here.length} machines will have no site.` : "Delete this site? It can't be recovered." }}</p>
            <div class="flex gap-2">
              <UButton variant="ghost" color="neutral" @click="confirmingDelete = false">Keep it</UButton>
              <UButton color="error" :loading="deleting" @click="confirmDelete">Delete site</UButton>
            </div>
          </footer>
          <footer v-else class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-rule px-5 py-3">
            <UButton v-if="!isCreate && isAdmin" variant="ghost" color="error" @click="confirmingDelete = true">Delete</UButton>
            <span v-else />
            <div class="flex gap-2">
              <UButton variant="ghost" color="neutral" @click="open = false">Cancel</UButton>
              <UButton v-if="isCreate" :loading="saving" @click="save">Add site</UButton>
              <UButton v-else :variant="dirty ? 'solid' : 'outline'" :color="dirty ? 'primary' : 'neutral'" :loading="saving" @click="dirty ? save() : (open = false)">{{ dirty ? "Save changes" : "Done" }}</UButton>
            </div>
          </footer>
        </template>
      </div>
    </template>
  </UModal>
</template>
