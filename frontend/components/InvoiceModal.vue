<script setup lang="ts">
import type { Invoice, PurchaseOrder, WorkOrder } from "~/types"

/**
 * One record for a supplier invoice: pass an id to open it, or null to enter a new one
 * (`prefill` starts it from a PO; `hideLinks` leaves out the buttons to its PO and work order). The top says what it does to its PO and which budget it counts against.
 */
const props = defineProps<{ invoiceId: number | null; prefill?: Partial<Invoice>; hideLinks?: boolean }>()
const open = defineModel<boolean>("open", { default: false })
const emit = defineEmits<{
  saved: [i: Invoice]
  deleted: [id: number]
  openPo: [poNo: string]
  openWorkOrder: [id: number]
}>()

const { isAdmin } = useAuth()
const { getInvoice, createInvoice, updateInvoice, removeInvoice, getInvoices, getPOs, getCostCentres } = useFinance()
const { getAll: getAssets } = useAssets()
const { getAll: getSuppliers } = useSuppliers()
const { getAll: getLocations } = useLocations()
const { getAll: getWorkOrders } = useWorkOrders()

const [{ data: invoices }, { data: pos }, { data: costCentres }, { data: assets }, { data: suppliers }, { data: locations }, { data: workOrders }] = await Promise.all([
  useAsyncData("invoices", () => getInvoices()),
  useAsyncData("pos", () => getPOs()),
  useAsyncData("cost-centres", () => getCostCentres()),
  useAsyncData("assets", () => getAssets()),
  useAsyncData("suppliers-select", () => getSuppliers()),
  useAsyncData("locations-select", () => getLocations()),
  useAsyncData("work-orders", () => getWorkOrders().catch(() => [] as WorkOrder[])),
])

// ── Lookups and choices ────────────────────────────────────────
const supplierName = computed(() => new Map((suppliers.value ?? []).map((s) => [s.supplier_id, s.name])))
const assetById = computed(() => new Map((assets.value ?? []).map((a) => [a.asset_id, a])))
const siteName = computed(() => new Map((locations.value ?? []).map((l) => [l.location_id, l.name])))
const ccName = computed(() => new Map((costCentres.value ?? []).map((c) => [c.gl_code, finCcName(c, c.location_id != null ? siteName.value.get(c.location_id) : undefined)])))
const poByNo = computed(() => new Map((pos.value ?? []).map((p) => [p.po_no, p])))
const poGl = computed(() => new Map((pos.value ?? []).map((p) => [p.po_no, p.cost_centre_id])))

const supplierOptions = computed(() => [{ label: "None", value: null as number | null }, ...[...(suppliers.value ?? [])]
  .sort((a, b) => a.name.localeCompare(b.name)).map((s) => ({ label: s.name, value: s.supplier_id ?? null }))])
const assetOptions = computed(() => [{ label: "None", value: null as string | null }, ...[...(assets.value ?? [])]
  .filter((a) => !["retired", "disposed"].includes(a.status as string) || a.asset_id === form.value.asset_id)
  .sort((a, b) => (a.alias || a.asset_id).localeCompare(b.alias || b.asset_id, undefined, { numeric: true }))
  .map((a) => ({ label: a.alias ? `${a.alias} (${a.asset_id})` : a.asset_id, value: a.asset_id as string | null }))])
const siteOptions = computed(() => [{ label: "None", value: null as number | null }, ...(locations.value ?? []).map((l) => ({ label: l.name, value: l.location_id ?? null }))])
const ccOptions = computed(() => [{ label: "None", value: null as string | null }, ...(costCentres.value ?? [])
  .map((c) => ({ label: `${c.gl_code}, ${ccName.value.get(c.gl_code)}`, value: c.gl_code as string | null }))])
// POs with money left first (this supplier's first), each showing what's left
const poOptions = computed(() => {
  const list = (pos.value ?? []).map((p) => ({ p, t: finPoTally(p, invoices.value ?? []) }))
  const sup = form.value.supplier_id
  list.sort((a, b) => Number(b.p.supplier_id === sup) - Number(a.p.supplier_id === sup)
    || Number(b.t.state === "open") - Number(a.t.state === "open") || (b.p.po_date ?? "").localeCompare(a.p.po_date ?? ""))
  return [{ label: "None", value: null as string | null }, ...list.map(({ p, t }) => ({
    label: `${p.po_no}${p.supplier_id ? `, ${supplierName.value.get(p.supplier_id) ?? ""}` : ""}${t.state === "open" ? `, ${finMoney(t.left)} left` : t.state === "over" ? ", over" : ", fully invoiced"}`,
    value: p.po_no as string | null,
  }))]
})
const woOptions = computed(() => {
  const mine = (w: WorkOrder) => !!form.value.asset_id && w.asset_id === form.value.asset_id
  const list = [...(workOrders.value ?? [])].sort((a, b) => Number(mine(b)) - Number(mine(a)) || (b.work_order_id ?? 0) - (a.work_order_id ?? 0))
  return [{ label: "None", value: null as number | null }, ...list.map((w) => ({ label: `WO ${w.work_order_id}${w.description ? `, ${w.description}` : ""}`, value: w.work_order_id ?? null }))]
})
const typeChoices = Object.entries(invoiceTypeLabel).map(([value, label]) => ({ value, label }))
const statusChoices = Object.entries(invoiceStatusLabel).map(([value, label]) => ({ value, label }))

// ── State ──────────────────────────────────────────────────────
const currentId = ref<number | null>(null)
const isCreate = computed(() => currentId.value == null)
const form = ref<Partial<Invoice>>({})
const original = ref<Partial<Invoice>>({})
const loading = ref(false)
const loadError = ref<string | null>(null)
const saving = ref(false)
const error = ref<string | null>(null)
const triedSave = ref(false)
const confirmingDelete = ref(false)
const deleting = ref(false)
const showMore = ref(false)

async function load(id: number) {
  loading.value = true
  loadError.value = null
  try {
    const i = await getInvoice(id)
    form.value = { ...i }
    original.value = { ...i }
  } catch {
    loadError.value = "This invoice couldn't be loaded."
  } finally { loading.value = false }
}

watch([open, () => props.invoiceId], ([isOpen, id]) => {
  if (!isOpen) return
  error.value = null
  triedSave.value = false
  confirmingDelete.value = false
  showMore.value = false
  currentId.value = id ?? null
  if (id == null) {
    form.value = { status: "submitted", invoice_type: "parts_and_labour", tax_cert: false, invoice_date: woTodayIso(), rec_date: woTodayIso(), ...(props.prefill ?? {}) }
    original.value = { ...form.value }
    loading.value = false
  } else {
    load(id)
  }
}, { immediate: true })

// Choosing a PO fills in its supplier, machine and site where they're empty
watch(() => form.value.po_no, (no) => {
  if (!no || no === original.value.po_no) return
  const p = poByNo.value.get(no)
  if (!p) return
  if (form.value.supplier_id == null && p.supplier_id != null) form.value.supplier_id = p.supplier_id
  if (!form.value.asset_id && p.asset_id) form.value.asset_id = p.asset_id
  if (form.value.location_id == null && p.location_id != null) form.value.location_id = p.location_id
})

// ── What it does to its PO, and which budget it counts against ─
const saved = computed(() => original.value as Invoice)
const po = computed<PurchaseOrder | undefined>(() => poByNo.value.get(form.value.po_no ?? ""))
const poEffect = computed(() => {
  const p = po.value
  if (!p) return null
  // Every other invoice on this PO, plus this one as it stands in the form
  const others = (invoices.value ?? []).filter((i) => i.po_no === p.po_no && i.id !== currentId.value)
  const before = (p.subtotal ?? 0) - others.reduce((s, i) => s + (i.subtotal ?? 0), 0)
  const noAmount = form.value.subtotal == null || String(form.value.subtotal) === ""
  if (noAmount) {
    if (before < -FIN_ROUNDING) return { text: `PO ${p.po_no} is already ${finMoney(-before)} over its ${finMoney(p.subtotal)}.`, tone: "text-down" }
    if (before <= FIN_ROUNDING) return { text: `PO ${p.po_no} is already fully invoiced.`, tone: "text-attn-ink" }
    return { text: `PO ${p.po_no} has ${finMoney(before)} left to invoice.`, tone: "text-ink-2" }
  }
  const left = before - Number(form.value.subtotal)
  if (left < -FIN_ROUNDING) return { text: `Takes PO ${p.po_no} ${finMoney(-left)} over its ${finMoney(p.subtotal)}.`, tone: "text-down" }
  if (left <= FIN_ROUNDING) return { text: `Completes PO ${p.po_no}: ${finMoney(p.subtotal)} fully invoiced.`, tone: "text-ink-2" }
  return { text: `Leaves ${finMoney(left)} to invoice on PO ${p.po_no}.`, tone: "text-ink-2" }
})
const glNow = computed(() => finInvoiceGl(form.value as Invoice, poGl.value))
const budgetLine = computed(() => {
  const { gl, fromPo } = glNow.value
  if (!gl) return { text: "Counts against no budget. Choose a budget line, or a PO that has one.", tone: "text-attn-ink" }
  return { text: `Counts against ${gl}${ccName.value.get(gl) ? `, ${ccName.value.get(gl)}` : ""}${fromPo ? ` (from PO ${form.value.po_no})` : ""}.`, tone: "text-ink-2" }
})

const title = computed(() => isCreate.value ? "New invoice" : `Invoice ${saved.value.invoice_no}`)
const subtitle = computed(() => {
  const i = saved.value
  const a = assetById.value.get(i.asset_id ?? "")
  return finSentences([
    i.supplier_id ? supplierName.value.get(i.supplier_id) : "No supplier",
    finInvoiceDate(i) ? `dated ${woShortDate(finInvoiceDate(i), true)}` : null,
    invoiceTypeLabel[i.invoice_type] ?? i.invoice_type,
    a ? a.alias || a.asset_id : null,
  ])
})
const ccHint = computed(() => {
  const g = po.value?.cost_centre_id
  return g && !form.value.cost_centre_id ? `Leave empty to use the PO's, ${g}` : "Set it here when there's no PO, or to override the PO's"
})

// ── Saving ─────────────────────────────────────────────────────
const missing = computed(() => ({
  no: !(form.value.invoice_no ?? "").trim(),
  amount: form.value.subtotal == null || Number.isNaN(Number(form.value.subtotal)) || String(form.value.subtotal) === "",
}))
const dirty = computed(() => JSON.stringify(form.value) !== JSON.stringify(original.value))

async function persist(): Promise<Invoice | null> {
  triedSave.value = true
  if (missing.value.no || missing.value.amount) { error.value = "Add the invoice number and amount."; return null }
  saving.value = true
  error.value = null
  try {
    const body = { ...form.value, invoice_no: form.value.invoice_no!.trim() } as Invoice
    const result = isCreate.value ? await createInvoice(body) : await updateInvoice(currentId.value!, body)
    form.value = { ...result }
    original.value = { ...result }
    currentId.value = result.id ?? null
    emit("saved", result)
    return result
  } catch (e: unknown) {
    const err = e as { statusCode?: number }
    error.value = err.statusCode === 401 || err.statusCode === 403
      ? "You don't have permission to change invoices."
      : "The invoice couldn't be saved. Check the details and try again."
    return null
  } finally { saving.value = false }
}
const attachments = ref<{ sendWaiting: (id: number) => Promise<boolean> } | null>(null)
const sending = ref(false)
async function saveAndClose() {
  if (!isCreate.value && !dirty.value) { open.value = false; return }
  const result = await persist()
  if (!result) return
  sending.value = true
  // If a file couldn't be added, stay open so its message can be read
  const sent = await attachments.value?.sendWaiting(result.id!).finally(() => { sending.value = false })
  if (sent !== false) open.value = false
}
function goToPo() {
  if (!form.value.po_no) return
  emit("openPo", form.value.po_no)
  open.value = false
}
function goToWo() {
  if (!form.value.work_order_id) return
  emit("openWorkOrder", form.value.work_order_id)
  open.value = false
}
async function confirmDelete() {
  if (!currentId.value) return
  deleting.value = true
  try {
    await removeInvoice(currentId.value)
    emit("deleted", currentId.value)
    open.value = false
  } catch {
    error.value = "The invoice couldn't be deleted. Try again."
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
                <span v-if="!loading && !loadError && form.subtotal != null && String(form.subtotal) !== ''" class="font-display text-lg tabular-nums">{{ finMoney(Number(form.subtotal)) }}</span>
              </div>
              <p v-if="!isCreate && !loading && !loadError" class="mt-0.5 text-[13px] text-ink-2">{{ subtitle }}</p>
              <p v-else-if="isCreate" class="mt-0.5 text-[13px] text-ink-2">Enter it as it reads on the supplier's invoice. Match it to a PO when there is one.</p>
              <template v-if="!loading && !loadError">
                <p v-if="poEffect" class="mt-1 text-sm" :class="poEffect.tone">{{ poEffect.text }}</p>
                <p class="mt-0.5 text-[13px]" :class="budgetLine.tone">{{ budgetLine.text }}</p>
              </template>
            </div>
            <UButton variant="ghost" color="neutral" size="sm" icon="i-heroicons-x-mark" aria-label="Close" class="shrink-0" @click="open = false" />
          </div>
          <div v-if="!hideLinks && !isCreate && !loading && !loadError && (saved.po_no || saved.work_order_id)" class="mt-2 flex flex-wrap gap-2">
            <UButton v-if="saved.po_no" size="sm" variant="outline" color="neutral" @click="goToPo">Open PO {{ saved.po_no }}</UButton>
            <UButton v-if="saved.work_order_id" size="sm" variant="outline" color="neutral" @click="goToWo">Open WO {{ saved.work_order_id }}</UButton>
          </div>
        </header>

        <div v-if="loading" class="flex min-h-48 flex-1 items-center justify-center text-sm text-ink-2">Loading invoice…</div>
        <div v-else-if="loadError" class="flex min-h-48 flex-1 flex-col items-center justify-center gap-2 px-6 text-center text-sm">
          <p>{{ loadError }}</p>
          <UButton variant="outline" color="neutral" size="sm" @click="load(currentId!)">Try again</UButton>
        </div>

        <template v-else>
          <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <div class="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
              <UFormField label="Invoice number" required :error="triedSave && missing.no ? 'Required' : undefined">
                <UInput v-model="form.invoice_no" placeholder="INV-4471" class="w-full" />
              </UFormField>
              <UFormField label="Amount" required :error="triedSave && missing.amount ? 'Required' : undefined" hint="Before tax">
                <UInput v-model.number="form.subtotal" type="number" step="0.01" class="w-full">
                  <template #leading><span class="select-none text-sm text-ink-2">$</span></template>
                </UInput>
              </UFormField>
              <UFormField label="Supplier">
                <USelectMenu v-model="form.supplier_id" :items="supplierOptions" value-key="value" placeholder="Search suppliers" class="w-full" />
              </UFormField>
              <UFormField label="Invoice date">
                <UInput v-model="form.invoice_date" type="date" class="w-full" />
              </UFormField>
              <UFormField label="Purchase order" class="sm:col-span-2">
                <USelectMenu v-model="form.po_no" :items="poOptions" value-key="value" placeholder="Search POs" class="w-full" />
              </UFormField>
              <UFormField label="Budget line" class="sm:col-span-2" :hint="ccHint">
                <USelectMenu v-model="form.cost_centre_id" :items="ccOptions" value-key="value" :placeholder="po?.cost_centre_id ? `From the PO: ${po.cost_centre_id}` : 'Search cost centres'" class="w-full" />
              </UFormField>
              <UFormField label="What it's for" class="sm:col-span-2">
                <UTextarea v-model="form.description" :rows="2" autoresize placeholder="Replace piston cap seals on Nag-Baler 1" class="w-full" />
              </UFormField>
              <UFormField label="Machine">
                <USelectMenu v-model="form.asset_id" :items="assetOptions" value-key="value" placeholder="Search machines" class="w-full" />
              </UFormField>
              <UFormField label="Site">
                <USelect v-model="form.location_id" :items="siteOptions" class="w-full" />
              </UFormField>
              <UFormField label="Work order" class="sm:col-span-2">
                <USelectMenu v-model="form.work_order_id" :items="woOptions" value-key="value" placeholder="Search work orders" class="w-full" />
              </UFormField>
              <UFormField label="What was billed" class="sm:col-span-2">
                <div class="inline-flex flex-wrap overflow-hidden rounded-[4px] border border-rule" role="radiogroup" aria-label="Invoice type">
                  <button
                    v-for="t in typeChoices" :key="t.value" type="button" role="radio" :aria-checked="form.invoice_type === t.value"
                    :class="[segBase, form.invoice_type === t.value ? segOn : segOff]"
                    @click="form.invoice_type = t.value as Invoice['invoice_type']"
                  >{{ t.label }}</button>
                </div>
              </UFormField>
            </div>

            <!-- Less used -->
            <button
              type="button" :aria-expanded="showMore"
              class="mt-4 flex cursor-pointer items-center gap-1 text-[13px] text-plan hover:underline"
              @click="showMore = !showMore"
            >
              <UIcon :name="showMore ? 'i-heroicons-chevron-up' : 'i-heroicons-chevron-down'" class="h-4 w-4" aria-hidden="true" />
              {{ showMore ? "Fewer details" : "Received date, job date, status and tax certificate" }}
            </button>
            <div v-if="showMore" class="mt-3 grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
              <UFormField label="Received on">
                <UInput v-model="form.rec_date" type="date" class="w-full" />
              </UFormField>
              <UFormField label="Job done on">
                <UInput v-model="form.job_date" type="date" class="w-full" />
              </UFormField>
              <UFormField label="Status">
                <div class="inline-flex overflow-hidden rounded-[4px] border border-rule" role="radiogroup" aria-label="Status">
                  <button
                    v-for="s in statusChoices" :key="s.value" type="button" role="radio" :aria-checked="form.status === s.value"
                    :class="[segBase, form.status === s.value ? segOn : segOff]"
                    @click="form.status = s.value as Invoice['status']"
                  >{{ s.label }}</button>
                </div>
              </UFormField>
              <UFormField label="Tax certificate">
                <UCheckbox v-model="form.tax_cert" label="Supplier's tax certificate is on file" class="pt-1.5" />
              </UFormField>
            </div>

            <section class="mt-5 border-t border-rule pt-3" aria-labelledby="inv-files-heading">
              <h3 id="inv-files-heading" class="mb-2 text-[13px] text-ink-2">Photos and files</h3>
              <Attachments :id="currentId" ref="attachments" owner="invoice_id" />
            </section>

            <p v-if="error" class="mt-4 rounded-[4px] bg-down/10 px-3 py-2 text-sm text-down" role="alert">{{ error }}</p>
          </div>

          <footer v-if="confirmingDelete" class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-rule bg-down/10 px-5 py-3">
            <p class="text-sm">Delete invoice {{ saved.invoice_no }}? It and its files can't be recovered, and its spend leaves the budget.</p>
            <div class="flex gap-2">
              <UButton variant="ghost" color="neutral" @click="confirmingDelete = false">Keep it</UButton>
              <UButton color="error" :loading="deleting" @click="confirmDelete">Delete invoice</UButton>
            </div>
          </footer>
          <footer v-else class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-rule px-5 py-3">
            <UButton v-if="!isCreate && isAdmin" variant="ghost" color="error" @click="confirmingDelete = true">Delete</UButton>
            <span v-else />
            <div class="flex gap-2">
              <UButton variant="ghost" color="neutral" @click="open = false">Cancel</UButton>
              <UButton v-if="isCreate" :loading="saving || sending" @click="saveAndClose">Add invoice</UButton>
              <UButton v-else :variant="dirty ? 'solid' : 'outline'" :color="dirty ? 'primary' : 'neutral'" :loading="saving || sending" @click="saveAndClose">{{ dirty ? "Save changes" : "Done" }}</UButton>
            </div>
          </footer>
        </template>
      </div>
    </template>
  </UModal>
</template>
