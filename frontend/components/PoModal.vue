<script setup lang="ts">
import type { Invoice, PurchaseOrder } from "~/types"

/**
 * One record for a purchase order: pass a PO number to open it, or null to raise a new one.
 * The top says how much has been invoiced against it and what's left (or how far over it is);
 * its invoices are listed below, and "Add an invoice" starts one already linked to this PO.
 */
const props = defineProps<{ poNo: string | null }>()
const open = defineModel<boolean>("open", { default: false })
const emit = defineEmits<{
  saved: [po: PurchaseOrder]
  deleted: [poNo: string]
  openInvoice: [id: number]
  newInvoice: [prefill: Partial<Invoice>]
}>()

const { isAdmin } = useAuth()
const { getPO, createPO, updatePO, removePO, getInvoices, getCostCentres } = useFinance()
const { getAll: getAssets } = useAssets()
const { getAll: getSuppliers } = useSuppliers()
const { getAll: getLocations } = useLocations()

const [{ data: invoices }, { data: costCentres }, { data: assets }, { data: suppliers }, { data: locations }] = await Promise.all([
  useAsyncData("invoices", () => getInvoices()),
  useAsyncData("cost-centres", () => getCostCentres()),
  useAsyncData("assets", () => getAssets()),
  useAsyncData("suppliers-select", () => getSuppliers()),
  useAsyncData("locations-select", () => getLocations()),
])

// ── Lookups and choices ────────────────────────────────────────
const supplierName = computed(() => new Map((suppliers.value ?? []).map((s) => [s.supplier_id, s.name])))
const siteName = computed(() => new Map((locations.value ?? []).map((l) => [l.location_id, l.name])))
const assetById = computed(() => new Map((assets.value ?? []).map((a) => [a.asset_id, a])))
const ccName = computed(() => new Map((costCentres.value ?? []).map((c) => [c.gl_code, finCcName(c, c.location_id != null ? siteName.value.get(c.location_id) : undefined)])))

const supplierOptions = computed(() => [{ label: "None", value: null as number | null }, ...[...(suppliers.value ?? [])]
  .sort((a, b) => a.name.localeCompare(b.name)).map((s) => ({ label: s.name, value: s.supplier_id ?? null }))])
const assetOptions = computed(() => [{ label: "None", value: null as string | null }, ...[...(assets.value ?? [])]
  .filter((a) => !["retired", "disposed"].includes(a.status as string) || a.asset_id === form.value.asset_id)
  .sort((a, b) => (a.alias || a.asset_id).localeCompare(b.alias || b.asset_id, undefined, { numeric: true }))
  .map((a) => ({ label: a.alias ? `${a.alias} (${a.asset_id})` : a.asset_id, value: a.asset_id as string | null }))])
const siteOptions = computed(() => [{ label: "None", value: null as number | null }, ...(locations.value ?? []).map((l) => ({ label: l.name, value: l.location_id ?? null }))])
const ccOptions = computed(() => [{ label: "None", value: null as string | null }, ...(costCentres.value ?? [])
  .map((c) => ({ label: `${c.gl_code}, ${ccName.value.get(c.gl_code)}`, value: c.gl_code as string | null }))])
const typeChoices = Object.entries(poTypeLabel).map(([value, label]) => ({ value, label }))

// ── State ──────────────────────────────────────────────────────
const currentNo = ref<string | null>(null)
const isCreate = computed(() => currentNo.value == null)
const form = ref<Partial<PurchaseOrder>>({})
const original = ref<Partial<PurchaseOrder>>({})
const loading = ref(false)
const loadError = ref<string | null>(null)
const saving = ref(false)
const error = ref<string | null>(null)
const triedSave = ref(false)
const confirmingDelete = ref(false)
const deleting = ref(false)

async function load(no: string) {
  loading.value = true
  loadError.value = null
  try {
    const po = await getPO(no)
    form.value = { ...po }
    original.value = { ...po }
  } catch {
    loadError.value = `PO ${no} couldn't be loaded.`
  } finally { loading.value = false }
}

watch([open, () => props.poNo], ([isOpen, no]) => {
  if (!isOpen) return
  error.value = null
  triedSave.value = false
  confirmingDelete.value = false
  currentNo.value = no ?? null
  if (no == null) {
    form.value = { po_type: "corrective", po_date: woTodayIso() }
    original.value = { ...form.value }
    loading.value = false
  } else {
    load(no)
  }
}, { immediate: true })

// Choosing a machine fills in its site when none is set
watch(() => form.value.asset_id, (id) => {
  if (id === original.value.asset_id) return
  const a = assetById.value.get(id ?? "")
  if (a?.location_id != null && form.value.location_id == null) form.value.location_id = a.location_id
})

// ── Invoiced against it ────────────────────────────────────────
const saved = computed(() => original.value as PurchaseOrder)
const poInvoices = computed(() => (invoices.value ?? []).filter((i) => i.po_no === currentNo.value && currentNo.value != null)
  .sort((a, b) => (finInvoiceDate(a) ?? "").localeCompare(finInvoiceDate(b) ?? "")))
const tally = computed(() => finPoTally({ ...saved.value, po_no: currentNo.value ?? "" }, invoices.value ?? []))
const pct = computed(() => saved.value.subtotal ? Math.min(100, (tally.value.invoiced / saved.value.subtotal) * 100) : 0)

const title = computed(() => isCreate.value ? "New purchase order" : `PO ${currentNo.value}`)
const subtitle = computed(() => {
  const p = saved.value
  const a = assetById.value.get(p.asset_id ?? "")
  const bits = [
    (p.description ?? "").split("\n")[0],
    p.supplier_id ? supplierName.value.get(p.supplier_id) : null,
    a ? a.alias || a.asset_id : null,
    p.location_id != null ? siteName.value.get(p.location_id) : null,
    [poTypeLabel[p.po_type] ?? p.po_type, p.po_date ? `raised ${woShortDate(p.po_date, true)}` : null].filter(Boolean).join(", "),
  ]
  return finSentences(bits)
})
const stateLine = computed(() => {
  if (isCreate.value) return null
  const t = tally.value
  const value = saved.value.subtotal ?? 0
  if (t.state === "over") return { text: `Invoiced ${finMoney(t.invoiced)} against ${finMoney(value)}: ${finMoney(-t.left)} over.`, tone: "text-down" }
  if (t.state === "done") return { text: `Fully invoiced: ${finMoney(t.invoiced)} across ${t.count} ${t.count === 1 ? "invoice" : "invoices"}.`, tone: "text-ink-2" }
  if (!t.count) {
    const raised = woParseDay(saved.value.po_date)
    const age = raised ? woDaysBetween(raised, woToday()) : 0
    return { text: `Nothing invoiced yet${age > 30 ? ` in ${woSpan(age)}` : ""}. ${finMoney(t.left)} to come.`, tone: age > 30 ? "text-attn-ink" : "text-ink-2" }
  }
  return { text: `${finMoney(t.invoiced)} invoiced, ${finMoney(t.left)} left to invoice.`, tone: "text-ink-2" }
})
const budgetLine = computed(() => {
  const gl = saved.value.cost_centre_id
  if (!gl) return { text: "No budget line. Its invoices won't count against a budget unless they have their own.", tone: "text-attn-ink" }
  return { text: `Counts against ${gl}${ccName.value.get(gl) ? `, ${ccName.value.get(gl)}` : ""}.`, tone: "text-ink-2" }
})

// ── Saving ─────────────────────────────────────────────────────
const missing = computed(() => ({
  no: !(form.value.po_no ?? "").trim(),
  value: form.value.subtotal == null || Number.isNaN(Number(form.value.subtotal)),
}))
const duplicateNo = computed(() => isCreate.value && !!(form.value.po_no ?? "").trim()
  && (useNuxtData<PurchaseOrder[]>("pos").data.value ?? []).some((p) => p.po_no.toLowerCase() === form.value.po_no!.trim().toLowerCase()))
const dirty = computed(() => JSON.stringify(form.value) !== JSON.stringify(original.value))

async function persist(): Promise<PurchaseOrder | null> {
  triedSave.value = true
  if (missing.value.no || missing.value.value) { error.value = "Add the PO number and its value."; return null }
  if (duplicateNo.value) { error.value = `PO ${form.value.po_no} already exists. Open it from the list instead.`; return null }
  saving.value = true
  error.value = null
  try {
    const body = { ...form.value, po_no: form.value.po_no!.trim() } as PurchaseOrder
    const result = isCreate.value ? await createPO(body) : await updatePO(currentNo.value!, body)
    form.value = { ...result }
    original.value = { ...result }
    currentNo.value = result.po_no
    emit("saved", result)
    return result
  } catch (e: unknown) {
    const err = e as { statusCode?: number }
    error.value = err.statusCode === 401 || err.statusCode === 403
      ? "You don't have permission to change purchase orders."
      : "The purchase order couldn't be saved. Check the details and try again."
    return null
  } finally { saving.value = false }
}
async function saveAndClose() {
  if (!isCreate.value && !dirty.value) { open.value = false; return }
  if (await persist()) open.value = false
}
function addInvoice() {
  const p = saved.value
  emit("newInvoice", {
    po_no: currentNo.value ?? undefined,
    supplier_id: p.supplier_id,
    asset_id: p.asset_id,
    location_id: p.location_id,
    cost_centre_id: undefined,
    description: (p.description ?? "").split("\n")[0] || undefined,
  })
  open.value = false
}
function goToInvoice(id?: number) {
  if (id == null) return
  emit("openInvoice", id)
  open.value = false
}
async function confirmDelete() {
  if (!currentNo.value) return
  deleting.value = true
  try {
    await removePO(currentNo.value)
    emit("deleted", currentNo.value)
    open.value = false
  } catch {
    error.value = "The purchase order couldn't be deleted. Invoices may still point to it."
    confirmingDelete.value = false
  } finally { deleting.value = false }
}

const segBase = "cursor-pointer border-l border-rule px-2.5 py-1.5 text-sm transition-colors first:border-l-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan"
const segOn = "bg-ink text-panel"
const segOff = "text-ink-2 hover:text-ink"
</script>

<template>
  <UModal v-model:open="open" :ui="{ content: 'max-w-2xl' }">
    <template #content>
      <div class="flex max-h-[90vh] w-full flex-col overflow-hidden rounded-lg bg-panel text-ink">

        <header class="shrink-0 border-b border-rule px-5 pb-3 pt-4">
          <div class="flex items-start gap-3">
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-baseline gap-x-3">
                <h2 class="font-display text-[1.375rem] font-semibold leading-tight">{{ title }}</h2>
                <span v-if="!isCreate && !loading && !loadError" class="font-display text-lg tabular-nums">{{ finMoney(saved.subtotal) }}</span>
              </div>
              <template v-if="!isCreate && !loading && !loadError">
                <p class="mt-0.5 text-[13px] text-ink-2">{{ subtitle }}</p>
                <p v-if="stateLine" class="mt-1 text-sm" :class="stateLine.tone">{{ stateLine.text }}</p>
              </template>
              <p v-else-if="isCreate" class="mt-0.5 text-[13px] text-ink-2">Record a PO as it was raised. Invoices are matched to it as they arrive.</p>
            </div>
            <UButton variant="ghost" color="neutral" size="sm" icon="i-heroicons-x-mark" aria-label="Close" class="shrink-0" @click="open = false" />
          </div>
          <div v-if="!isCreate && !loading && !loadError" class="mt-3">
            <div class="h-2 overflow-hidden rounded-[2px] bg-rule/60" role="img" :aria-label="`${Math.round(pct)}% invoiced`">
              <div class="h-full" :class="tally.state === 'over' ? 'bg-down' : 'bg-plan'" :style="{ width: `${pct}%` }" />
            </div>
            <p class="mt-1.5 text-[13px]" :class="budgetLine.tone">{{ budgetLine.text }}</p>
          </div>
        </header>

        <div v-if="loading" class="flex min-h-48 flex-1 items-center justify-center text-sm text-ink-2">Loading purchase order…</div>
        <div v-else-if="loadError" class="flex min-h-48 flex-1 flex-col items-center justify-center gap-2 px-6 text-center text-sm">
          <p>{{ loadError }}</p>
          <UButton variant="outline" color="neutral" size="sm" @click="load(currentNo!)">Try again</UButton>
        </div>

        <template v-else>
          <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <!-- Invoices against it -->
            <section v-if="!isCreate" class="mb-5" aria-labelledby="po-inv-heading">
              <div class="mb-1 flex items-baseline justify-between gap-3">
                <h3 id="po-inv-heading" class="font-display text-base font-semibold">Invoices<span class="font-normal text-ink-2">, {{ poInvoices.length }}</span></h3>
                <UButton size="sm" variant="outline" color="neutral" icon="i-heroicons-plus" @click="addInvoice">Add an invoice</UButton>
              </div>
              <ul v-if="poInvoices.length" class="text-sm">
                <li v-for="i in poInvoices" :key="i.id" class="border-b border-rule last:border-b-0">
                  <button type="button" class="grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 py-1.5 text-left hover:bg-ground/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan" @click="goToInvoice(i.id)">
                    <span class="min-w-0 truncate"><span class="text-plan">{{ i.invoice_no }}</span> <span class="text-ink-2">{{ woShortDate(finInvoiceDate(i), true) }}<template v-if="i.description">, {{ i.description }}</template></span></span>
                    <span class="tabular-nums">{{ finMoney(i.subtotal) }}</span>
                  </button>
                </li>
                <li class="grid grid-cols-[minmax(0,1fr)_auto] gap-3 pt-1.5 text-ink-2">
                  <span>{{ tally.state === 'over' ? "Over the PO by" : "Left to invoice" }}</span>
                  <span class="tabular-nums" :class="tally.state === 'over' ? 'text-down' : ''">{{ finMoney(Math.abs(tally.left)) }}</span>
                </li>
              </ul>
              <p v-else class="text-sm text-ink-2">No invoices are matched to this PO yet.</p>
            </section>

            <!-- Details -->
            <section aria-labelledby="po-details-heading" :class="isCreate ? '' : 'border-t border-rule pt-4'">
              <h3 v-if="!isCreate" id="po-details-heading" class="mb-3 font-display text-base font-semibold">Details</h3>
              <div class="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
                <UFormField label="PO number" required :error="triedSave && missing.no ? 'Required' : duplicateNo ? 'Already exists' : undefined">
                  <UInput v-model="form.po_no" placeholder="R19601" :disabled="!isCreate" class="w-full" />
                </UFormField>
                <UFormField label="Raised on">
                  <UInput v-model="form.po_date" type="date" class="w-full" />
                </UFormField>
                <UFormField label="What it's for" class="sm:col-span-2">
                  <UTextarea v-model="form.description" :rows="2" autoresize placeholder="Engine oil, coolant and degreaser for Naggo Head" class="w-full" />
                </UFormField>
                <UFormField label="Supplier">
                  <USelectMenu v-model="form.supplier_id" :items="supplierOptions" value-key="value" placeholder="Search suppliers" class="w-full" />
                </UFormField>
                <UFormField label="Value" required :error="triedSave && missing.value ? 'Required' : undefined" hint="Before tax">
                  <UInput v-model.number="form.subtotal" type="number" step="0.01" min="0" class="w-full">
                    <template #leading><span class="select-none text-sm text-ink-2">$</span></template>
                  </UInput>
                </UFormField>
                <UFormField label="Machine">
                  <USelectMenu v-model="form.asset_id" :items="assetOptions" value-key="value" placeholder="Search machines" class="w-full" />
                </UFormField>
                <UFormField label="Site">
                  <USelect v-model="form.location_id" :items="siteOptions" class="w-full" />
                </UFormField>
                <UFormField label="Budget line" class="sm:col-span-2" hint="Its invoices count against this unless they name their own">
                  <USelectMenu v-model="form.cost_centre_id" :items="ccOptions" value-key="value" placeholder="Search cost centres" class="w-full" />
                </UFormField>
                <UFormField label="Type" class="sm:col-span-2">
                  <div class="inline-flex flex-wrap overflow-hidden rounded-[4px] border border-rule" role="radiogroup" aria-label="PO type">
                    <button
                      v-for="t in typeChoices" :key="t.value" type="button" role="radio" :aria-checked="form.po_type === t.value"
                      :class="[segBase, form.po_type === t.value ? segOn : segOff]"
                      @click="form.po_type = t.value as PurchaseOrder['po_type']"
                    >{{ t.label }}</button>
                  </div>
                </UFormField>
              </div>
            </section>

            <p v-if="error" class="mt-4 rounded-[4px] bg-down/10 px-3 py-2 text-sm text-down" role="alert">{{ error }}</p>
          </div>

          <footer v-if="confirmingDelete" class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-rule bg-down/10 px-5 py-3">
            <p class="text-sm">Delete PO {{ currentNo }}? It can't be recovered.<template v-if="poInvoices.length"> Its {{ poInvoices.length }} invoices will lose their PO.</template></p>
            <div class="flex gap-2">
              <UButton variant="ghost" color="neutral" @click="confirmingDelete = false">Keep it</UButton>
              <UButton color="error" :loading="deleting" @click="confirmDelete">Delete PO</UButton>
            </div>
          </footer>
          <footer v-else class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-rule px-5 py-3">
            <UButton v-if="!isCreate && isAdmin" variant="ghost" color="error" @click="confirmingDelete = true">Delete</UButton>
            <span v-else />
            <div class="flex gap-2">
              <UButton variant="ghost" color="neutral" @click="open = false">Cancel</UButton>
              <UButton v-if="isCreate" :loading="saving" @click="saveAndClose">Add PO</UButton>
              <UButton v-else :variant="dirty ? 'solid' : 'outline'" :color="dirty ? 'primary' : 'neutral'" :loading="saving" @click="saveAndClose">{{ dirty ? "Save changes" : "Done" }}</UButton>
            </div>
          </footer>
        </template>
      </div>
    </template>
  </UModal>
</template>
