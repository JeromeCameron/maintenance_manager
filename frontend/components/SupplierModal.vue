<script setup lang="ts">
import type { Supplier, WorkOrder } from "~/types"

/**
 * One supplier on a single page: what they've been paid, what's still open with them,
 * how to reach them, and their details. Pass an id to open it, or null to add one.
 */
const props = defineProps<{ supplierId: number | null }>()
const open = defineModel<boolean>("open", { default: false })
const emit = defineEmits<{ saved: [s: Supplier]; deleted: [id: number] }>()

const { isAdmin } = useAuth()
const { getAll, getOne, create, update, remove } = useSuppliers()
const { getPOs, getInvoices } = useFinance()
const { getAll: getWorkOrders } = useWorkOrders()
const { getAll: getAssets } = useAssets()

const [{ data: suppliers }, { data: pos }, { data: invoices }, { data: workOrders }, { data: assets }] = await Promise.all([
  useAsyncData("suppliers-select", () => getAll()),
  useAsyncData("pos", () => getPOs()),
  useAsyncData("invoices", () => getInvoices()),
  useAsyncData("work-orders", () => getWorkOrders().catch(() => [] as WorkOrder[])),
  useAsyncData("assets", () => getAssets()),
])

// ── State ──────────────────────────────────────────────────────
const currentId = ref<number | null>(null)
const isCreate = computed(() => currentId.value == null)
const form = ref<Partial<Supplier>>({ categories: [] })
const original = ref<Partial<Supplier>>({})
const loading = ref(false)
const loadError = ref<string | null>(null)
const saving = ref(false)
const error = ref<string | null>(null)
const confirmingDelete = ref(false)
const deleting = ref(false)
const showAllInvoices = ref(false)

async function load(id: number) {
  loading.value = true
  loadError.value = null
  try {
    const s = await getOne(id)
    form.value = { ...s, categories: [...(s.categories ?? [])] }
    original.value = { ...s, categories: [...(s.categories ?? [])] }
  } catch {
    loadError.value = "This supplier couldn't be loaded."
  } finally { loading.value = false }
}

watch([open, () => props.supplierId], ([isOpen, id]) => {
  if (!isOpen) return
  error.value = null
  confirmingDelete.value = false
  showAllInvoices.value = false
  currentId.value = id ?? null
  if (id == null) { form.value = { categories: [] }; original.value = { categories: [] } }
  else load(id)
}, { immediate: true })

// ── Their record with us ───────────────────────────────────────
const tally = computed(() => (currentId.value == null ? undefined : supplierTallies(invoices.value ?? [], pos.value ?? [], workOrders.value ?? []).get(currentId.value)))
const machine = (id?: string) => { const a = (assets.value ?? []).find((x) => x.asset_id === id); return a ? a.alias || a.asset_id : id ?? "" }
const myInvoices = computed(() => (invoices.value ?? []).filter((i) => i.supplier_id === currentId.value && currentId.value != null)
  .sort((a, b) => (finInvoiceDate(b) ?? "").localeCompare(finInvoiceDate(a) ?? "")))
const shownInvoices = computed(() => (showAllInvoices.value ? myInvoices.value : myInvoices.value.slice(0, 5)))
const openPos = computed(() => [...(tally.value?.openPos ?? [])].sort((a, b) => (b.po.po_date ?? "").localeCompare(a.po.po_date ?? "")))
const openWos = computed(() => [...(tally.value?.openWos ?? [])].sort((a, b) => (b.work_order_id ?? 0) - (a.work_order_id ?? 0)))
const date = (d?: string) => woShortDate(d, !!d && d.slice(0, 4) !== woTodayIso().slice(0, 4))

// ── Header words ───────────────────────────────────────────────
const title = computed(() => (isCreate.value ? "New supplier" : original.value.name || "Supplier"))
const subtitle = computed(() => {
  if (isCreate.value) return "A company or person you buy parts or services from."
  const town = (original.value.address ?? "").split(/\n|,/).map((x) => x.trim()).filter(Boolean).pop()
  const text = finSentences([supplierWhat(original.value), town])
  return text ? `${text}.` : ""
})
const stateLine = computed(() => {
  const t = tally.value
  if (isCreate.value) return ""
  const bits: string[] = []
  if (t?.yearSpend) bits.push(`${finShort(t.yearSpend)} paid this year over ${t.yearInvoices} ${t.yearInvoices === 1 ? "invoice" : "invoices"}.`)
  else bits.push(t?.lastInvoice ? `Nothing paid this year. Last invoice ${date(finInvoiceDate(t.lastInvoice))}.` : "No invoices yet.")
  if (t?.openPos.length) bits.push(`${t.openPos.length} ${t.openPos.length === 1 ? "PO" : "POs"} open with ${finShort(t.openLeft)} left.`)
  return bits.join(" ")
})
const tel = (n?: string) => `tel:${(n ?? "").replace(/[^\d+]/g, "")}`

// ── Following a link out ───────────────────────────────────────
function go(to: string) { open.value = false; navigateTo(to) }

// ── Saving ─────────────────────────────────────────────────────
const dirty = computed(() => JSON.stringify(form.value) !== JSON.stringify(original.value))
function toggle(c: string) {
  const cats = form.value.categories ?? []
  form.value.categories = cats.includes(c) ? cats.filter((x) => x !== c) : [...cats, c]
}
async function save() {
  error.value = null
  const f = form.value
  if (!f.name?.trim()) { error.value = "Add the supplier's name."; return }
  if (!f.primary_contact?.trim()) { error.value = "Add who to speak to there."; return }
  if (!f.email?.trim() || !/^\S+@\S+\.\S+$/.test(f.email.trim())) { error.value = "Add an email address that works."; return }
  if (!f.address?.trim()) { error.value = "Add their address."; return }
  if (isCreate.value && (suppliers.value ?? []).some((s) => s.name.trim().toLowerCase() === f.name!.trim().toLowerCase())) {
    error.value = `${f.name.trim()} is already a supplier.`; return
  }
  saving.value = true
  try {
    const body = {
      ...f, name: f.name.trim(), primary_contact: f.primary_contact.trim(), email: f.email.trim(), address: f.address.trim(),
      contact_number: f.contact_number?.trim() || undefined, contact_title: f.contact_title?.trim() || undefined, notes: f.notes?.trim() || undefined,
    } as Supplier
    const saved = isCreate.value ? await create(body) : await update(currentId.value!, body)
    emit("saved", saved)
    open.value = false
  } catch (e) {
    error.value = (e as { message?: string }).message ?? "The supplier couldn't be saved."
  } finally { saving.value = false }
}
async function confirmDelete() {
  deleting.value = true
  try {
    await remove(currentId.value!)
    emit("deleted", currentId.value!)
    open.value = false
  } catch (e) {
    error.value = (e as { message?: string }).message ?? "The supplier couldn't be deleted. Their POs and invoices still point to them."
    confirmingDelete.value = false
  } finally { deleting.value = false }
}
const hasHistory = computed(() => myInvoices.value.length > 0 || (pos.value ?? []).some((p) => p.supplier_id === currentId.value))
const chip = "cursor-pointer rounded-[4px] border px-3 py-1 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plan"
const rowBtn = "flex w-full cursor-pointer items-center gap-3 py-2 text-left hover:bg-ground/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan"
</script>

<template>
  <UModal v-model:open="open" :ui="{ content: 'max-w-2xl' }">
    <template #content>
      <div class="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-lg bg-panel text-ink">
        <header class="shrink-0 border-b border-rule px-5 pb-3 pt-4">
          <div class="flex items-start gap-3">
            <div class="min-w-0 flex-1">
              <h2 class="font-display text-[1.375rem] font-semibold leading-tight">{{ title }}</h2>
              <p v-if="!loading && !loadError && subtitle" class="mt-0.5 text-[13px] text-ink-2">{{ subtitle }}</p>
              <p v-if="!loading && !loadError && stateLine" class="mt-1 text-sm">{{ stateLine }}</p>
            </div>
            <UButton variant="ghost" color="neutral" size="sm" icon="i-heroicons-x-mark" aria-label="Close" class="shrink-0" @click="open = false" />
          </div>
        </header>

        <div v-if="loading" class="flex min-h-48 flex-1 items-center justify-center text-sm text-ink-2">Loading supplier…</div>
        <div v-else-if="loadError" class="flex min-h-48 flex-1 flex-col items-center justify-center gap-2 px-6 text-center text-sm">
          <p>{{ loadError }}</p>
          <UButton variant="outline" color="neutral" size="sm" @click="load(currentId!)">Try again</UButton>
        </div>

        <template v-else>
          <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <template v-if="!isCreate">
              <!-- Who to call -->
              <p class="text-sm">
                <span class="font-medium">{{ original.primary_contact }}</span><template v-if="original.contact_title">, {{ original.contact_title }}</template>
                <span class="block">
                  <a v-if="!supplierFakeEmail(original.email)" :href="`mailto:${original.email}`" class="text-plan hover:underline">{{ original.email }}</a>
                  <span v-else class="text-attn-ink">No working email</span><template v-if="original.contact_number">,
                    <a :href="tel(original.contact_number)" class="text-plan hover:underline">{{ original.contact_number }}</a></template>
                  <span v-else class="text-ink-2">, no phone number</span>
                </span>
              </p>

              <!-- Open with them -->
              <template v-if="openPos.length || openWos.length">
                <h3 class="mt-5 text-[13px] text-ink-2">Open POs and work</h3>
                <ul class="mt-1">
                  <li v-for="p in openPos" :key="p.po.po_no" class="border-t border-rule">
                    <button type="button" :class="rowBtn" @click="go(`/finance?po=${encodeURIComponent(p.po.po_no)}`)">
                      <span class="min-w-0 flex-1 text-[14px] [overflow-wrap:anywhere]">PO {{ p.po.po_no }} <span class="text-ink-2">{{ finSentences([p.po.description, p.po.asset_id ? machine(p.po.asset_id) : ""]) }}</span></span>
                      <span class="shrink-0 tabular-nums">{{ finShort(p.left) }} left</span>
                    </button>
                  </li>
                  <li v-for="w in openWos" :key="w.work_order_id" class="border-t border-rule">
                    <button type="button" :class="rowBtn" @click="go(`/work-orders?open=${w.work_order_id}`)">
                      <span class="min-w-0 flex-1 text-[14px] [overflow-wrap:anywhere]">WO {{ w.work_order_id }} <span class="text-ink-2">{{ finSentences([machine(w.asset_id), w.description]) }}</span></span>
                      <span class="shrink-0 text-[13px] text-ink-2">{{ woStatusLabel[w.status as string] ?? w.status }}</span>
                    </button>
                  </li>
                </ul>
              </template>

              <!-- Invoices -->
              <h3 class="mt-5 text-[13px] text-ink-2">{{ myInvoices.length ? "Invoices, newest first" : "Invoices" }}</h3>
              <ul v-if="myInvoices.length" class="mt-1">
                <li v-for="i in shownInvoices" :key="i.id" class="border-t border-rule">
                  <button type="button" :class="rowBtn" @click="go(`/finance?invoice=${i.id}`)">
                    <span class="w-14 shrink-0 text-[13px] text-ink-2 tabular-nums">{{ date(finInvoiceDate(i)) }}</span>
                    <span class="min-w-0 flex-1 truncate text-[14px]">{{ i.invoice_no }} <span class="text-ink-2">{{ i.description }}</span></span>
                    <span class="shrink-0 tabular-nums">{{ finMoney(i.subtotal) }}</span>
                  </button>
                </li>
              </ul>
              <p v-else class="mt-1 border-t border-rule py-2 text-sm text-ink-2">None yet.</p>
              <button v-if="myInvoices.length > 5" type="button" class="mt-1 cursor-pointer text-[13px] text-plan hover:underline" @click="showAllInvoices = !showAllInvoices">
                {{ showAllInvoices ? "Show fewer" : `Show all ${myInvoices.length}` }}
              </button>
            </template>

            <!-- Details -->
            <h3 class="text-[13px] text-ink-2" :class="isCreate ? '' : 'mt-6 border-t border-ink pt-3'">Details</h3>
            <div class="mt-2 grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
              <UFormField label="Name" required class="sm:col-span-2"><UInput v-model="form.name" placeholder="Lift Tech Limited" class="w-full" /></UFormField>
              <UFormField label="What they supply" class="sm:col-span-2">
                <div class="flex flex-wrap gap-2" role="group" aria-label="What they supply">
                  <button
                    v-for="c in SUPPLIER_CATEGORIES" :key="c" type="button" :aria-pressed="(form.categories ?? []).includes(c)"
                    :class="[chip, (form.categories ?? []).includes(c) ? 'border-ink bg-ink text-panel' : 'border-rule text-ink-2 hover:text-ink']"
                    @click="toggle(c)"
                  >{{ supplierCategoryLabel[c] }}</button>
                </div>
              </UFormField>
              <UFormField label="Who to speak to" required>
                <UInput v-model="form.primary_contact" placeholder="Marlon Reid" class="w-full" />
                <template v-if="supplierNoPerson(form.primary_contact) && form.primary_contact" #help><span class="text-attn-ink">A person's name is easier to ask for.</span></template>
              </UFormField>
              <UFormField label="Their role" hint="Optional"><UInput v-model="form.contact_title" placeholder="Service manager" class="w-full" /></UFormField>
              <UFormField label="Email" required>
                <UInput v-model="form.email" type="email" class="w-full" />
                <template v-if="form.email && supplierFakeEmail(form.email)" #help><span class="text-attn-ink">This looks like a placeholder.</span></template>
              </UFormField>
              <UFormField label="Phone"><UInput v-model="form.contact_number" type="tel" placeholder="1-876-000-0000" class="w-full" /></UFormField>
              <UFormField label="Address" required class="sm:col-span-2"><UTextarea v-model="form.address" :rows="2" autoresize class="w-full" /></UFormField>
              <UFormField label="Notes" class="sm:col-span-2"><UTextarea v-model="form.notes" :rows="2" autoresize placeholder="Account number, payment terms, who to call after hours" class="w-full" /></UFormField>
            </div>

            <p v-if="error" class="mt-4 rounded-[4px] bg-down/10 px-3 py-2 text-sm text-down" role="alert">{{ error }}</p>
          </div>

          <footer v-if="confirmingDelete" class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-rule bg-down/10 px-5 py-3">
            <p class="text-sm">{{ hasHistory ? "Delete this supplier? Their POs and invoices will lose who they were with." : "Delete this supplier? It can't be recovered." }}</p>
            <div class="flex gap-2">
              <UButton variant="ghost" color="neutral" @click="confirmingDelete = false">Keep them</UButton>
              <UButton color="error" :loading="deleting" @click="confirmDelete">Delete supplier</UButton>
            </div>
          </footer>
          <footer v-else class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-rule px-5 py-3">
            <UButton v-if="!isCreate && isAdmin" variant="ghost" color="error" @click="confirmingDelete = true">Delete</UButton>
            <span v-else />
            <div class="flex gap-2">
              <UButton variant="ghost" color="neutral" @click="open = false">Cancel</UButton>
              <UButton v-if="isCreate" :loading="saving" @click="save">Add supplier</UButton>
              <UButton v-else :variant="dirty ? 'solid' : 'outline'" :color="dirty ? 'primary' : 'neutral'" :loading="saving" @click="dirty ? save() : (open = false)">{{ dirty ? "Save changes" : "Done" }}</UButton>
            </div>
          </footer>
        </template>
      </div>
    </template>
  </UModal>
</template>
