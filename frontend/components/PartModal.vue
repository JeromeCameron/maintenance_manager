<script setup lang="ts">
import type { EquipmentPart, Part, PartSupplier, StockTransaction, WorkOrder } from "~/types"

/**
 * One spare part: pass a part number to open it, or null to add one. Stock moves through three plain
 * actions (receive, use on a work order, count and correct); details, the machines it fits and its
 * suppliers sit on the same page.
 */
const props = defineProps<{ partNo: string | null }>()
const open = defineModel<boolean>("open", { default: false })
const emit = defineEmits<{ saved: [p: Part]; deleted: [partNo: string]; moved: [] }>()

const { user, isAdmin } = useAuth()
const {
  getParts, getPart, createPart, updatePart, removePart, getCategories, getStockLevels, getTransactions, createTransaction, removeTransaction,
  getEquipmentParts, createEquipmentPart, updateEquipmentPart, removeEquipmentPart,
  getPartSuppliersByPart, createPartSupplier, removePartSupplier,
} = useInventory()
const { getAll: getWorkOrders, addPart: addWoPart } = useWorkOrders()
const { getAll: getLocations } = useLocations()
const { getAll: getSuppliers } = useSuppliers()
const { getAll: getModels } = useAssetModels()

const [{ data: parts }, { data: categories }, { data: levels, refresh: refreshLevels }, { data: txs, refresh: refreshTxs }, { data: links, refresh: refreshLinks }, { data: workOrders }, { data: locations }, { data: suppliers }, { data: models }] = await Promise.all([
  useAsyncData("parts", () => getParts()),
  useAsyncData("part-cats", () => getCategories()),
  useAsyncData("stock-levels", () => getStockLevels()),
  useAsyncData("stock-tx", () => getTransactions()),
  useAsyncData("all-equipment-parts", () => getEquipmentParts()),
  useAsyncData("work-orders", () => getWorkOrders().catch(() => [] as WorkOrder[])),
  useAsyncData("locations-select", () => getLocations()),
  useAsyncData("suppliers-select", () => getSuppliers()),
  useAsyncData("all-asset-models", () => getModels()),
])

// ── Lookups and choices ────────────────────────────────────────
const siteName = computed(() => new Map((locations.value ?? []).map((l) => [l.location_id, l.name])))
const catName = computed(() => new Map((categories.value ?? []).map((c) => [c.id, c.name])))
const supplierName = computed(() => new Map((suppliers.value ?? []).map((s) => [s.supplier_id, s.name])))
const site = (id?: number | null) => (id == null ? "No site" : siteName.value.get(id) ?? `Site ${id}`)
const idx = computed(() => stockBuildIndex(levels.value ?? [], txs.value ?? []))

const siteOptions = computed(() => [{ label: "No site", value: null as number | null }, ...(locations.value ?? []).map((l) => ({ label: l.name, value: l.location_id ?? null }))])
const categoryOptions = computed(() => [{ label: "No category", value: null as number | null }, ...(categories.value ?? []).map((c) => ({ label: c.name, value: c.id ?? null }))])
const uomOptions = [
  { label: "Each", value: "unit" }, { label: "Pieces", value: "pieces" }, { label: "Pairs", value: "pairs" }, { label: "Boxes", value: "boxes" },
  { label: "Bags", value: "bag" }, { label: "Drums", value: "drums" }, { label: "Gallons", value: "gallons" }, { label: "Quarts", value: "quart" },
  { label: "Litres", value: "liter" }, { label: "Metres", value: "meter" },
]
const openWoOptions = computed(() => [...(workOrders.value ?? [])]
  .filter((w) => !WO_DONE.includes(w.status as string) || w.work_order_id === use.value.work_order_id)
  .sort((a, b) => (b.work_order_id ?? 0) - (a.work_order_id ?? 0))
  .map((w) => ({ label: `WO ${w.work_order_id}${w.asset_id ? `, ${w.asset_id}` : ""}${w.description ? `. ${w.description}` : ""}`, value: w.work_order_id })))
const supplierOptions = computed(() => [...(suppliers.value ?? [])].sort((a, b) => a.name.localeCompare(b.name)).map((s) => ({ label: s.name, value: s.supplier_id })))

// ── State ──────────────────────────────────────────────────────
const currentNo = ref<string | null>(null)
const isCreate = computed(() => currentNo.value == null)
const defaults = (): Partial<Part> => ({ unit_of_measure: "unit", min_level: 1, reorder_level: 1, reorder_qty: 2, max_level: 3, is_critical: false, is_active: true })
const form = ref<Partial<Part>>(defaults())
const original = ref<Partial<Part>>({})
const myLinks = computed(() => (links.value ?? []).filter((e) => e.part_no === currentNo.value))
const mySuppliers = ref<PartSupplier[]>([])
const loading = ref(false)
const loadError = ref<string | null>(null)
const saving = ref(false)
const error = ref<string | null>(null)
const confirmingDelete = ref(false)
const deleting = ref(false)

type Action = "" | "receive" | "use" | "count"
const action = ref<Action>("")
const receive = ref({ quantity: 1, location_id: null as number | null, po_no: "", date: woTodayIso(), notes: "" })
const use = ref({ quantity: 1, location_id: null as number | null, work_order_id: undefined as number | undefined })
const count = ref({ location_id: null as number | null, counted: 0, notes: "" })
const moving = ref(false)
const moveError = ref<string | null>(null)
const moveDone = ref("")
const removingTx = ref<number | null>(null)
const showAllMoves = ref(false)
const linkModel = ref<string | undefined>()
const linkError = ref<string | null>(null)
const newSupplier = ref<PartSupplier | null>(null)
const supplierError = ref<string | null>(null)

// Where this part normally lives: its biggest bin, else the first site
const homeSite = computed(() => {
  const no = currentNo.value ?? ""
  const bins = idx.value.bySite.get(no) ?? []
  const best = [...bins].sort((a, b) => b.quantity - a.quantity)[0]
  if (best && best.quantity > 0) return best.location_id ?? null
  // Nothing on a shelf: where it last moved, else any bin it has, else the first site
  const last = idx.value.movements.get(no)?.[0]
  if (last) return last.location_id ?? null
  return best ? best.location_id ?? null : (locations.value ?? [])[0]?.location_id ?? null
})
const qty = computed(() => idx.value.qty.get(currentNo.value ?? "") ?? 0)
const bins = computed(() => [...(idx.value.bySite.get(currentNo.value ?? "") ?? [])].sort((a, b) => site(a.location_id).localeCompare(site(b.location_id))))
const binQty = (loc: number | null) => bins.value.find((b) => (b.location_id ?? null) === loc)?.quantity ?? 0
const moves = computed(() => idx.value.movements.get(currentNo.value ?? "") ?? [])
const used = computed(() => idx.value.used.get(currentNo.value ?? "") ?? 0)
const suggestion = computed(() => stockSuggestLevels(form.value as Part, used.value))
const suggestionDiffers = computed(() => {
  const s = suggestion.value
  return s.reorder_level !== form.value.reorder_level || s.reorder_qty !== form.value.reorder_qty || s.max_level !== form.value.max_level
})

function resetActions() {
  action.value = ""
  moveError.value = null
  moveDone.value = ""
  receive.value = { quantity: 1, location_id: homeSite.value, po_no: "", date: woTodayIso(), notes: "" }
  use.value = { quantity: 1, location_id: homeSite.value, work_order_id: undefined }
  count.value = { location_id: homeSite.value, counted: Math.max(0, binQty(homeSite.value)), notes: "" }
}

async function load(no: string) {
  loading.value = true
  loadError.value = null
  try {
    const [p, ps] = await Promise.all([getPart(no), getPartSuppliersByPart(no).catch(() => [] as PartSupplier[])])
    form.value = { ...p }
    original.value = { ...p }
    mySuppliers.value = ps ?? []
    resetActions()
  } catch {
    loadError.value = `Part ${no} couldn't be loaded.`
  } finally {
    loading.value = false
  }
}

// Declared after everything it resets
watch([open, () => props.partNo], ([isOpen, no]) => {
  if (!isOpen) return
  error.value = null
  confirmingDelete.value = false
  showAllMoves.value = false
  removingTx.value = null
  linkModel.value = undefined
  newSupplier.value = null
  currentNo.value = no ?? null
  if (no == null) {
    form.value = defaults()
    original.value = { ...form.value }
    mySuppliers.value = []
    resetActions()
  } else {
    load(no)
  }
}, { immediate: true })

// ── Header words ───────────────────────────────────────────────
const qtyText = (n: number) => stockQtyText(n, form.value.unit_of_measure)
const title = computed(() => (isCreate.value ? "New part" : original.value.part_name || currentNo.value || "Part"))
const fitsText = computed(() => {
  const m = [...new Set(myLinks.value.map((e) => e.model_no).filter(Boolean))]
  if (!m.length) return ""
  return m.length <= 2 ? `Fits the ${m.join(" and ")}` : `Fits ${m.length} machine models`
})
const subtitle = computed(() => {
  if (isCreate.value) return "Add a spare to keep count of. Stock is received after it's saved."
  const p = original.value
  const bits = [currentNo.value, p.category_id != null ? catName.value.get(p.category_id) : null, p.manufacturer, fitsText.value, p.is_critical ? "Critical spare" : null, p.is_active === false ? "No longer stocked" : null]
  const text = finSentences(bits)
  return text ? `${text}.` : ""
})
const state = computed(() => (isCreate.value ? null : stockState(original.value as Part, qty.value)))
const stateLine = computed(() => {
  if (!state.value) return { text: "", tone: "" }
  const p = original.value as Part
  const usedBit = used.value ? ` ${used.value} used since ${stockUsageFromMonth()}.` : ""
  const order = stockOrderQty(p, qty.value)
  if (state.value === "out") return { text: `None in stock.${usedBit} Order ${order}.`, tone: "text-down" }
  if (state.value === "low") return { text: `${qtyText(qty.value)} in stock, at or under the reorder point of ${p.reorder_level}.${usedBit} Order ${order}.`, tone: "text-attn-ink" }
  return { text: `${qtyText(qty.value)} in stock.${usedBit}`, tone: "text-ink-2" }
})

// ── Moving stock ───────────────────────────────────────────────
function startAction(a: Action) {
  const same = action.value === a
  resetActions()
  action.value = same ? "" : a
}
watch(() => count.value.location_id, (loc) => { count.value.counted = Math.max(0, binQty(loc)) })
const countDelta = computed(() => count.value.counted - binQty(count.value.location_id))

async function afterMove(done: string) {
  await Promise.all([refreshLevels(), refreshTxs()])
  resetActions()
  moveDone.value = done
  emit("moved")
}
async function doReceive() {
  const r = receive.value
  if (!(r.quantity > 0)) { moveError.value = "Enter how many arrived."; return }
  moving.value = true
  moveError.value = null
  try {
    await createTransaction({
      part_no: currentNo.value!, transaction_type: "receive", quantity: r.quantity, location_id: r.location_id ?? undefined,
      po_no: r.po_no.trim() || undefined, transaction_date: r.date, entered_by: user.value?.user_id, notes: r.notes.trim() || undefined,
    } as StockTransaction)
    await afterMove(`Received ${qtyText(r.quantity)} at ${site(r.location_id)}.`)
  } catch (e) {
    moveError.value = (e as { message?: string }).message ?? "The receipt couldn't be saved."
  } finally { moving.value = false }
}
async function doUse() {
  const u = use.value
  if (!(u.quantity > 0)) { moveError.value = "Enter how many were used."; return }
  if (!u.work_order_id) { moveError.value = "Choose the work order they were used on."; return }
  moving.value = true
  moveError.value = null
  try {
    // Added to the work order, which takes it off the shelf and keeps the cost on the job
    const cost = form.value.last_cost || undefined
    await addWoPart({ work_order_id: u.work_order_id, part_no: currentNo.value!, quantity_used: u.quantity, unit_cost: cost, total_cost: cost ? cost * u.quantity : undefined, location_id: u.location_id ?? undefined })
    await afterMove(`${qtyText(u.quantity)} used on WO ${u.work_order_id}, from ${site(u.location_id)}.`)
  } catch (e) {
    moveError.value = (e as { message?: string }).message ?? "The use couldn't be saved."
  } finally { moving.value = false }
}
async function doCount() {
  const c = count.value
  if (!(c.counted >= 0)) { moveError.value = "Enter the number on the shelf."; return }
  if (countDelta.value === 0) { moveError.value = `That matches the ${binQty(c.location_id)} already recorded at ${site(c.location_id)}.`; return }
  moving.value = true
  moveError.value = null
  try {
    await createTransaction({
      part_no: currentNo.value!, transaction_type: "adjust", quantity: countDelta.value, location_id: c.location_id ?? undefined,
      transaction_date: woTodayIso(), entered_by: user.value?.user_id, notes: c.notes.trim() || `Counted ${c.counted}`,
    } as StockTransaction)
    await afterMove(`${site(c.location_id)} corrected to ${qtyText(c.counted)}.`)
  } catch (e) {
    moveError.value = (e as { message?: string }).message ?? "The count couldn't be saved."
  } finally { moving.value = false }
}
function countBin(loc: number | null) {
  resetActions()
  action.value = "count"
  count.value.location_id = loc
  count.value.counted = Math.max(0, binQty(loc))
}
async function removeMove(id: number) {
  moving.value = true
  try {
    await removeTransaction(id)
    removingTx.value = null
    await afterMove("Movement removed, and the stock put back as it was.")
  } catch (e) {
    moveError.value = (e as { message?: string }).message ?? "The movement couldn't be removed."
  } finally { moving.value = false }
}
const visibleMoves = computed(() => (showAllMoves.value ? moves.value : moves.value.slice(0, 6)))
const moveDate = (t: StockTransaction) => woShortDate(t.transaction_date, !!t.transaction_date && t.transaction_date.slice(0, 4) !== woTodayIso().slice(0, 4))

// ── Machines it fits and suppliers (saved straight away) ────────
const modelOptions = computed(() => [...(models.value ?? [])]
  .filter((m) => !myLinks.value.some((e) => e.model_no === m.model_no))
  .sort((a, b) => a.model_no.localeCompare(b.model_no))
  .map((m) => ({ label: `${m.model_no}, ${m.manufacturer}`, value: m.model_no })))
async function addLink() {
  if (!linkModel.value) return
  linkError.value = null
  try {
    await createEquipmentPart({ part_no: currentNo.value!, model_no: linkModel.value, is_critical: !!form.value.is_critical })
    linkModel.value = undefined
    await refreshLinks()
  } catch (e) { linkError.value = (e as { message?: string }).message ?? "The machine couldn't be linked." }
}
async function toggleLinkCritical(e: EquipmentPart) {
  try { await updateEquipmentPart(e.id!, { ...e, is_critical: !e.is_critical }); await refreshLinks() }
  catch (err) { linkError.value = (err as { message?: string }).message ?? "That change couldn't be saved." }
}
async function unlink(e: EquipmentPart) {
  try { await removeEquipmentPart(e.id!); await refreshLinks() }
  catch (err) { linkError.value = (err as { message?: string }).message ?? "The machine couldn't be unlinked." }
}

async function addSupplier() {
  const s = newSupplier.value
  if (!s?.supplier_id) { supplierError.value = "Choose the supplier."; return }
  supplierError.value = null
  try {
    const made = await createPartSupplier({ ...s, part_no: currentNo.value!, supplier_part_no: s.supplier_part_no?.trim() || undefined })
    mySuppliers.value = [...mySuppliers.value, made]
    newSupplier.value = null
  } catch (e) { supplierError.value = (e as { message?: string }).message ?? "The supplier couldn't be added." }
}
async function dropSupplier(s: PartSupplier) {
  try { await removePartSupplier(s.id!); mySuppliers.value = mySuppliers.value.filter((x) => x.id !== s.id) }
  catch (e) { supplierError.value = (e as { message?: string }).message ?? "The supplier couldn't be removed." }
}
const money = (n?: number) => (n ? finMoney(n) : "")

// ── Saving ─────────────────────────────────────────────────────
const dirty = computed(() => JSON.stringify(form.value) !== JSON.stringify(original.value))
function applySuggestion() { Object.assign(form.value, suggestion.value) }

async function save() {
  error.value = null
  const f = form.value
  if (!f.part_no?.trim()) { error.value = "Add the part number."; return }
  if (!f.part_name?.trim()) { error.value = "Add the part name."; return }
  if (isCreate.value && (parts.value ?? []).some((p) => p.part_no.toLowerCase() === f.part_no!.trim().toLowerCase())) {
    error.value = `Part ${f.part_no.trim()} already exists.`; return
  }
  if ((f.max_level ?? 0) < (f.reorder_level ?? 0)) { error.value = "The most to hold can't be less than the reorder point."; return }
  saving.value = true
  try {
    // The minimum follows the reorder point; the form doesn't ask for both
    const body = { ...f, part_no: f.part_no.trim(), part_name: f.part_name.trim(), min_level: f.reorder_level ?? 0 } as Part
    const saved = isCreate.value ? await createPart(body) : await updatePart(currentNo.value!, body)
    emit("saved", saved)
    if (isCreate.value) {
      // Stay open on the new part so stock can be received straight away
      currentNo.value = saved.part_no
      form.value = { ...saved }
      original.value = { ...saved }
      resetActions()
      action.value = "receive"
    } else {
      open.value = false
    }
  } catch (e) {
    error.value = (e as { message?: string }).message ?? "The part couldn't be saved."
  } finally { saving.value = false }
}
async function confirmDelete() {
  deleting.value = true
  try {
    await removePart(currentNo.value!)
    emit("deleted", currentNo.value!)
    open.value = false
  } catch (e) {
    error.value = (e as { message?: string }).message ?? "The part couldn't be deleted. It may be used on work orders."
    confirmingDelete.value = false
  } finally { deleting.value = false }
}

const segBase = "cursor-pointer rounded-[4px] border px-3 py-1.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plan"
const segOn = "border-ink bg-ink text-panel"
const segOff = "border-rule text-ink hover:bg-ground"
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
            </div>
            <UButton variant="ghost" color="neutral" size="sm" icon="i-heroicons-x-mark" aria-label="Close" class="shrink-0" @click="open = false" />
          </div>
        </header>

        <div v-if="loading" class="flex min-h-48 flex-1 items-center justify-center text-sm text-ink-2">Loading part…</div>
        <div v-else-if="loadError" class="flex min-h-48 flex-1 flex-col items-center justify-center gap-2 px-6 text-center text-sm">
          <p>{{ loadError }}</p>
          <UButton variant="outline" color="neutral" size="sm" @click="load(currentNo!)">Try again</UButton>
        </div>

        <template v-else>
          <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <template v-if="!isCreate">
              <!-- Stock actions -->
              <div class="flex flex-wrap gap-2" role="group" aria-label="Move stock">
                <button
                  v-for="a in [{ v: 'receive', l: 'Receive stock' }, { v: 'use', l: 'Use on a work order' }, { v: 'count', l: 'Count and correct' }]" :key="a.v"
                  type="button" :aria-pressed="action === a.v" :class="[segBase, action === a.v ? segOn : segOff]"
                  @click="startAction(a.v as Action)"
                >{{ a.l }}</button>
              </div>
              <p v-if="moveDone" class="mt-2 text-sm text-run" role="status">{{ moveDone }}</p>

              <div v-if="action" class="mt-3 rounded-[4px] border border-rule p-3">
                <div v-if="action === 'receive'" class="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <UFormField label="How many"><UInput v-model.number="receive.quantity" type="number" min="1" class="w-full" /></UFormField>
                  <UFormField label="At"><USelect v-model="receive.location_id" :items="siteOptions" class="w-full" /></UFormField>
                  <UFormField label="On"><UInput v-model="receive.date" type="date" class="w-full" /></UFormField>
                  <UFormField label="PO" hint="Optional"><UInput v-model="receive.po_no" placeholder="R19517" class="w-full" /></UFormField>
                  <UFormField label="Note" hint="Optional" class="col-span-2 sm:col-span-4"><UInput v-model="receive.notes" class="w-full" /></UFormField>
                </div>
                <div v-else-if="action === 'use'" class="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <UFormField label="Work order" class="col-span-2"><USelectMenu v-model="use.work_order_id" :items="openWoOptions" value-key="value" placeholder="Search open work orders" class="w-full" /></UFormField>
                  <UFormField label="How many"><UInput v-model.number="use.quantity" type="number" min="1" class="w-full" /></UFormField>
                  <UFormField label="From"><USelect v-model="use.location_id" :items="siteOptions" class="w-full" /></UFormField>
                  <p class="col-span-2 text-[13px] text-ink-2 sm:col-span-4">
                    {{ binQty(use.location_id) }} on the shelf at {{ site(use.location_id) }}.
                    <template v-if="form.last_cost">The work order is charged {{ money(form.last_cost * (use.quantity || 0)) }}.</template>
                  </p>
                </div>
                <div v-else class="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <UFormField label="At"><USelect v-model="count.location_id" :items="siteOptions" class="w-full" /></UFormField>
                  <UFormField label="Counted on the shelf"><UInput v-model.number="count.counted" type="number" min="0" class="w-full" /></UFormField>
                  <UFormField label="Note" hint="Optional" class="col-span-2"><UInput v-model="count.notes" placeholder="Monthly count" class="w-full" /></UFormField>
                  <p class="col-span-2 text-[13px] sm:col-span-4" :class="countDelta ? 'text-attn-ink' : 'text-ink-2'">
                    {{ binQty(count.location_id) }} recorded at {{ site(count.location_id) }}.
                    <template v-if="countDelta">Saving corrects it by {{ stockSigned(countDelta) }}.</template>
                  </p>
                </div>
                <p v-if="moveError" class="mt-2 text-sm text-down" role="alert">{{ moveError }}</p>
                <div class="mt-3 flex justify-end gap-2">
                  <UButton variant="ghost" color="neutral" size="sm" @click="resetActions">Cancel</UButton>
                  <UButton v-if="action === 'receive'" size="sm" :loading="moving" @click="doReceive">Receive {{ receive.quantity || "" }}</UButton>
                  <UButton v-else-if="action === 'use'" size="sm" :loading="moving" @click="doUse">Use {{ use.quantity || "" }}</UButton>
                  <UButton v-else size="sm" :loading="moving" @click="doCount">Save the count</UButton>
                </div>
              </div>

              <!-- Where it is -->
              <h3 class="mt-5 text-[13px] text-ink-2">Where it is</h3>
              <ul v-if="bins.length" class="mt-1">
                <li v-for="b in bins" :key="b.id" class="flex items-center gap-3 border-t border-rule py-2 text-sm">
                  <span class="flex-1">{{ site(b.location_id) }}</span>
                  <button v-if="b.quantity < 0" type="button" class="cursor-pointer text-[13px] text-plan hover:underline" @click="countBin(b.location_id ?? null)">Count and correct</button>
                  <span class="w-16 text-right tabular-nums" :class="b.quantity < 0 ? 'font-medium text-down' : ''">{{ b.quantity }}</span>
                </li>
              </ul>
              <p v-else class="mt-1 border-t border-rule py-2 text-sm text-ink-2">Not on any shelf yet. Receive stock to start counting it.</p>

              <!-- Movements -->
              <h3 class="mt-5 text-[13px] text-ink-2">Movements</h3>
              <ul v-if="moves.length" class="mt-1">
                <li v-for="t in visibleMoves" :key="t.id" class="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-rule py-2 text-sm">
                  <span class="min-w-0 flex-1">
                    {{ stockMovementWords(t).what }}
                    <span class="text-ink-2">{{ site(t.location_id) }}, {{ moveDate(t) }}</span>
                    <span v-if="t.notes && !/^Auto-issued/.test(t.notes)" class="block text-[13px] text-ink-2">{{ t.notes }}</span>
                  </span>
                  <template v-if="removingTx === t.id">
                    <span class="text-[13px]">Remove and undo it?</span>
                    <button type="button" class="cursor-pointer text-[13px] text-ink-2 hover:underline" @click="removingTx = null">Keep</button>
                    <button type="button" class="cursor-pointer text-[13px] text-down hover:underline" :disabled="moving" @click="removeMove(t.id!)">Remove</button>
                  </template>
                  <button v-else-if="isAdmin" type="button" class="cursor-pointer text-[13px] text-ink-2 hover:text-down hover:underline" @click="removingTx = t.id!">Remove</button>
                  <span class="w-12 text-right tabular-nums" :class="stockMovementWords(t).signed < 0 ? 'text-ink-2' : ''">{{ stockSigned(stockMovementWords(t).signed) }}</span>
                </li>
              </ul>
              <p v-else class="mt-1 border-t border-rule py-2 text-sm text-ink-2">Nothing received or used yet.</p>
              <button v-if="moves.length > 6" type="button" class="mt-1 cursor-pointer text-[13px] text-plan hover:underline" @click="showAllMoves = !showAllMoves">
                {{ showAllMoves ? "Show fewer" : `Show all ${moves.length}` }}
              </button>
            </template>

            <!-- Details -->
            <h3 class="text-[13px] text-ink-2" :class="isCreate ? '' : 'mt-6 border-t border-ink pt-3'">Details</h3>
            <div class="mt-2 grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
              <UFormField label="Name" required><UInput v-model="form.part_name" placeholder="Relief valve" class="w-full" /></UFormField>
              <UFormField label="Part number" required><UInput v-model="form.part_no" :disabled="!isCreate" placeholder="M42-8721" class="w-full" /></UFormField>
              <UFormField label="Maker"><UInput v-model="form.manufacturer" class="w-full" /></UFormField>
              <UFormField label="Category"><USelect v-model="form.category_id" :items="categoryOptions" class="w-full" /></UFormField>
              <div class="grid grid-cols-2 gap-3">
                <UFormField label="Counted in"><USelect v-model="form.unit_of_measure" :items="uomOptions" class="w-full" /></UFormField>
                <UFormField label="Cost each"><UInput v-model.number="form.last_cost" type="number" min="0" step="0.01" class="w-full" /></UFormField>
              </div>
              <div class="flex flex-col justify-end gap-2 pb-1">
                <UCheckbox v-model="form.is_critical" label="Critical spare: a machine stops without it" />
                <UCheckbox :model-value="form.is_active !== false" label="Still stocked" @update:model-value="(v) => (form.is_active = !!v)" />
              </div>
            </div>

            <div class="mt-4 grid grid-cols-3 gap-3">
              <UFormField label="Reorder at"><UInput v-model.number="form.reorder_level" type="number" min="0" class="w-full" /></UFormField>
              <UFormField label="Order"><UInput v-model.number="form.reorder_qty" type="number" min="1" class="w-full" /></UFormField>
              <UFormField label="Hold at most"><UInput v-model.number="form.max_level" type="number" min="0" class="w-full" /></UFormField>
            </div>
            <p v-if="!isCreate" class="mt-1.5 text-[13px] text-ink-2">
              <template v-if="used">{{ used }} used since {{ stockUsageFromMonth() }}.</template>
              <template v-else>None used since {{ stockUsageFromMonth() }}.</template>
              <template v-if="suggestionDiffers">
                Usage suggests reordering at {{ suggestion.reorder_level }}, ordering {{ suggestion.reorder_qty }} and holding at most {{ suggestion.max_level }}.
                <button type="button" class="cursor-pointer text-plan hover:underline" @click="applySuggestion">Use these</button>
              </template>
            </p>
            <UFormField label="Description" class="mt-3"><UTextarea v-model="form.description" :rows="2" autoresize class="w-full" /></UFormField>

            <!-- Machines it fits -->
            <h3 class="mt-6 text-[13px] text-ink-2">Machines it fits</h3>
            <p v-if="isCreate" class="mt-1 text-sm text-ink-2">Save the part first, then link the machines it fits and who sells it.</p>
            <template v-else>
              <ul class="mt-1">
                <li v-for="e in myLinks" :key="e.id" class="flex items-center gap-3 border-t border-rule py-2 text-sm">
                  <span class="flex-1">{{ e.model_no }}</span>
                  <button type="button" class="cursor-pointer text-[13px] hover:underline" :class="e.is_critical ? 'text-down' : 'text-ink-2'" @click="toggleLinkCritical(e)">
                    {{ e.is_critical ? "Critical for this model" : "Not critical" }}
                  </button>
                  <UButton variant="ghost" color="neutral" size="xs" icon="i-heroicons-x-mark" :aria-label="`Unlink ${e.model_no}`" @click="unlink(e)" />
                </li>
              </ul>
              <div class="flex items-center gap-2 border-t border-rule pt-2">
                <USelectMenu v-model="linkModel" :items="modelOptions" value-key="value" placeholder="Add a machine model" class="min-w-0 flex-1" />
                <UButton size="sm" variant="outline" color="neutral" :disabled="!linkModel" @click="addLink">Link</UButton>
              </div>
              <p v-if="linkError" class="mt-1 text-sm text-down" role="alert">{{ linkError }}</p>

              <!-- Suppliers -->
              <h3 class="mt-6 text-[13px] text-ink-2">Who sells it</h3>
              <ul class="mt-1">
                <li v-for="s in mySuppliers" :key="s.id" class="flex flex-wrap items-center gap-x-3 border-t border-rule py-2 text-sm">
                  <span class="min-w-0 flex-1">
                    {{ supplierName.get(s.supplier_id) ?? `Supplier ${s.supplier_id}` }}
                    <span class="text-ink-2">{{ finSentences([s.supplier_part_no ? `Their number ${s.supplier_part_no}` : "", s.last_cost ? `${money(s.last_cost)} each` : "", s.lead_time_days ? `${s.lead_time_days} days to arrive` : ""].filter(Boolean)) }}</span>
                  </span>
                  <UButton variant="ghost" color="neutral" size="xs" icon="i-heroicons-x-mark" :aria-label="`Remove ${supplierName.get(s.supplier_id)}`" @click="dropSupplier(s)" />
                </li>
              </ul>
              <div v-if="newSupplier" class="grid grid-cols-2 gap-3 border-t border-rule pt-2 sm:grid-cols-4">
                <UFormField label="Supplier" class="col-span-2"><USelectMenu v-model="newSupplier.supplier_id" :items="supplierOptions" value-key="value" placeholder="Search suppliers" class="w-full" /></UFormField>
                <UFormField label="Their part number"><UInput v-model="newSupplier.supplier_part_no" class="w-full" /></UFormField>
                <div class="grid grid-cols-2 gap-2">
                  <UFormField label="Cost"><UInput v-model.number="newSupplier.last_cost" type="number" min="0" class="w-full" /></UFormField>
                  <UFormField label="Days"><UInput v-model.number="newSupplier.lead_time_days" type="number" min="0" class="w-full" /></UFormField>
                </div>
                <div class="col-span-2 flex justify-end gap-2 sm:col-span-4">
                  <UButton variant="ghost" color="neutral" size="sm" @click="newSupplier = null; supplierError = null">Cancel</UButton>
                  <UButton size="sm" @click="addSupplier">Add supplier</UButton>
                </div>
              </div>
              <button v-else type="button" class="mt-1 cursor-pointer border-t border-rule pt-2 text-left text-sm text-plan hover:underline w-full" @click="newSupplier = { supplier_id: undefined, last_cost: form.last_cost || undefined }">Add a supplier</button>
              <p v-if="supplierError" class="mt-1 text-sm text-down" role="alert">{{ supplierError }}</p>
              <p class="mt-3 text-[13px] text-ink-2">Machines and suppliers save as soon as they're changed.</p>
            </template>

            <p v-if="error" class="mt-4 rounded-[4px] bg-down/10 px-3 py-2 text-sm text-down" role="alert">{{ error }}</p>
          </div>

          <footer v-if="confirmingDelete" class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-rule bg-down/10 px-5 py-3">
            <p class="text-sm">Delete this part? Its stock and movements go with it.</p>
            <div class="flex gap-2">
              <UButton variant="ghost" color="neutral" @click="confirmingDelete = false">Keep it</UButton>
              <UButton color="error" :loading="deleting" @click="confirmDelete">Delete part</UButton>
            </div>
          </footer>
          <footer v-else class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-rule px-5 py-3">
            <UButton v-if="!isCreate && isAdmin" variant="ghost" color="error" @click="confirmingDelete = true">Delete</UButton>
            <span v-else />
            <div class="flex gap-2">
              <UButton variant="ghost" color="neutral" @click="open = false">Cancel</UButton>
              <UButton v-if="isCreate" :loading="saving" @click="save">Add part</UButton>
              <UButton v-else :variant="dirty ? 'solid' : 'outline'" :color="dirty ? 'primary' : 'neutral'" :loading="saving" @click="dirty ? save() : (open = false)">{{ dirty ? "Save changes" : "Done" }}</UButton>
            </div>
          </footer>
        </template>
      </div>
    </template>
  </UModal>
</template>
