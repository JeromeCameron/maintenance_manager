<script setup lang="ts">
import type { Supplier, WorkOrder } from "~/types"

const route = useRoute()
const router = useRouter()
const { getAll } = useSuppliers()
const { getPOs, getInvoices } = useFinance()
const { getAll: getWorkOrders } = useWorkOrders()

const [{ data: suppliers, refresh }, { data: pos }, { data: invoices }, { data: workOrders }] = await Promise.all([
  useAsyncData("suppliers-select", () => getAll()),
  useAsyncData("pos", () => getPOs()),
  useAsyncData("invoices", () => getInvoices()),
  useAsyncData("work-orders", () => getWorkOrders().catch(() => [] as WorkOrder[])),
])

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)
const tallies = computed(() => supplierTallies(invoices.value ?? [], pos.value ?? [], workOrders.value ?? []))
const tallyOf = (s: Supplier) => tallies.value.get(s.supplier_id ?? -1)
const spendOf = (s: Supplier) => tallyOf(s)?.yearSpend ?? 0
const lastDate = (s: Supplier) => { const i = tallyOf(s)?.lastInvoice; return (i && finInvoiceDate(i)) || "" }
const totalSpend = computed(() => (suppliers.value ?? []).reduce((t, s) => t + spendOf(s), 0))
const date = (d?: string) => woShortDate(d, !!d && d.slice(0, 4) !== woTodayIso().slice(0, 4))
const fyStartMonth = computed(() => new Date(finFyOf(woToday()) - 1, 3, 1).toLocaleDateString("default", { month: "long" }))

// ── What they supply (kept in the address: ?view=parts) ────────
const views = computed(() => [{ v: "all", l: "All" }, ...SUPPLIER_CATEGORIES
  .filter((c) => (suppliers.value ?? []).some((s) => (s.categories ?? []).includes(c)))
  .map((c) => ({ v: c, l: supplierCategoryLabel[c] }))])
const view = ref(String(route.query.view ?? "all"))
watch(view, (v) => router.replace({ query: { ...route.query, view: v === "all" ? undefined : v } }))
const tabBase = "cursor-pointer border-b-2 px-0.5 pb-2 pt-1 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plan"
const search = ref("")
const matches = (s: Supplier) => {
  const q = search.value.trim().toLowerCase()
  const inView = view.value === "all" || (s.categories ?? []).includes(view.value)
  return inView && (!q || [s.name, s.primary_contact, s.email, s.contact_number, s.address].some((v) => (v ?? "").toLowerCase().includes(q)))
}
const used = computed(() => (suppliers.value ?? []).filter((s) => spendOf(s) > 0 && matches(s)).sort((a, b) => spendOf(b) - spendOf(a)))
const unused = computed(() => (suppliers.value ?? []).filter((s) => !spendOf(s) && matches(s))
  .sort((a, b) => lastDate(b).localeCompare(lastDate(a)) || a.name.localeCompare(b.name)))
const topSpend = computed(() => Math.max(...used.value.map(spendOf), 1))
const share = (s: Supplier) => (totalSpend.value ? Math.round((spendOf(s) / totalSpend.value) * 100) : 0)

function rowLine(s: Supplier): string {
  const t = tallyOf(s)
  const bits: string[] = []
  if (t?.lastInvoice) bits.push(`Last invoice ${date(finInvoiceDate(t.lastInvoice))}`)
  else bits.push("No invoices yet")
  if (t?.openPos.length) bits.push(`${t.openPos.length} ${plural(t.openPos.length, "PO", "POs")} open, ${finShort(t.openLeft)} left`)
  if (t?.openWos.length) bits.push(`${t.openWos.length} open ${plural(t.openWos.length, "work order", "work orders")}`)
  return finSentences(bits)
}
const gaps = (s: Supplier) => [supplierFakeEmail(s.email) ? "no working email" : "", !s.contact_number?.trim() ? "no phone" : ""].filter(Boolean)

// ── Headline ───────────────────────────────────────────────────
const headline = computed(() => {
  const all = [...(suppliers.value ?? [])].sort((a, b) => spendOf(b) - spendOf(a))
  const top = all[0]
  if (!all.length) return "No suppliers yet."
  if (!top || !spendOf(top)) return "Nothing has been paid to suppliers this financial year."
  const pct = spendOf(top) / totalSpend.value
  const share = pct > 0.5 ? "more than half" : pct > 0.33 ? "over a third" : pct > 0.25 ? "over a quarter" : `${Math.round(pct * 100)}%`
  return `${supplierShortName(top.name)} has been paid ${finShort(spendOf(top))} this year, ${share} of the ${finShort(totalSpend.value)} spent with suppliers.`
})
const subline = computed(() => {
  const all = suppliers.value ?? []
  if (!all.length) return ""
  const usedN = all.filter((s) => spendOf(s) > 0).length
  const bits = [`${all.length} suppliers, ${usedN} paid since ${fyStartMonth.value}.`]
  const noPhone = all.filter((s) => !s.contact_number?.trim()).length
  const fake = all.filter((s) => s.email?.trim() && supplierFakeEmail(s.email))
  if (noPhone) bits.push(`${noPhone} ${plural(noPhone, "has", "have")} no phone number${fake.length ? "," : "."}`)
  if (fake.length) bits.push(`${noPhone ? "and " : ""}${siteListNames(fake.map((s) => s.name))} ${plural(fake.length, "has", "have")} a placeholder email.`)
  return bits.join(" ")
})

// ── The supplier record ────────────────────────────────────────
const showSupplier = ref(false)
const supplierMounted = ref(false)
const supplierId = ref<number | null>(null)
function openSupplier(id: number | null) { supplierId.value = id; supplierMounted.value = true; showSupplier.value = true }

// /suppliers?open=4 opens that supplier; ?new=1 adds one
onMounted(() => {
  const q = route.query
  if (Number(q.open)) openSupplier(Number(q.open))
  else if (q.new) openSupplier(null)
  if (q.open || q.new) router.replace({ query: { ...q, open: undefined, new: undefined } })
})
const rowBtn = "flex w-full cursor-pointer items-center gap-4 px-3 py-2.5 text-left hover:bg-ground/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan"
</script>

<template>
  <div class="mx-auto w-full max-w-5xl text-ink">
    <div class="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div class="max-w-3xl">
        <h1 class="font-display text-2xl font-semibold leading-tight sm:text-[1.75rem]">{{ headline }}</h1>
        <p v-if="subline" class="mt-0.5 text-sm text-ink-2">{{ subline }}</p>
      </div>
      <UButton icon="i-heroicons-plus" @click="openSupplier(null)">Add a supplier</UButton>
    </div>

    <div class="mb-3 flex flex-wrap items-end justify-between gap-x-5 gap-y-2 border-b border-rule">
      <div class="flex gap-5" role="tablist" aria-label="What they supply">
        <button
          v-for="t in views" :key="t.v" type="button" role="tab" :aria-selected="view === t.v"
          :class="[tabBase, view === t.v ? 'border-ink text-ink' : 'border-transparent text-ink-2 hover:text-ink']"
          @click="view = t.v"
        >{{ t.l }}</button>
      </div>
      <UInput v-model="search" icon="i-heroicons-magnifying-glass" placeholder="Search name, contact or email" size="sm" class="mb-1.5 w-full sm:w-64" />
    </div>

    <div class="rounded-md bg-panel">
      <section v-if="used.length" aria-labelledby="sup-paid">
        <h2 id="sup-paid" class="px-3 pb-1.5 pt-2.5 text-[13px] text-ink-2">Paid this financial year, since {{ fyStartMonth }}</h2>
        <ul>
          <li v-for="s in used" :key="s.supplier_id" class="border-t border-rule">
            <button type="button" :class="rowBtn" @click="openSupplier(s.supplier_id!)">
              <span class="min-w-0 flex-1">
                <span class="block text-[14px]"><span class="font-medium">{{ s.name }}</span> <span class="ml-1 text-ink-2">{{ supplierWhat(s) }}</span></span>
                <span class="block text-[13px] text-ink-2">{{ rowLine(s) }}<span v-if="gaps(s).length" class="text-attn-ink">. {{ gaps(s).join(", ").replace(/^./, (c) => c.toUpperCase()) }}</span></span>
                <span class="mt-1.5 block h-1.5 rounded-[1px] bg-plan" :style="{ width: `${Math.max(1, (spendOf(s) / topSpend) * 100)}%` }" aria-hidden="true" />
              </span>
              <span class="w-24 shrink-0 text-right">
                <span class="block font-display text-lg font-semibold leading-tight tabular-nums">{{ finShort(spendOf(s)) }}</span>
                <span class="block text-[12px] text-ink-2">{{ share(s) < 1 ? "under 1%" : `${share(s)}%` }}</span>
              </span>
            </button>
          </li>
        </ul>
      </section>
      <section v-if="unused.length" aria-labelledby="sup-unused" :class="used.length ? 'border-t border-rule' : ''">
        <h2 id="sup-unused" class="px-3 pb-1.5 pt-2.5 text-[13px] text-ink-2">Not paid this year, {{ unused.length }}</h2>
        <ul>
          <li v-for="s in unused" :key="s.supplier_id" class="border-t border-rule">
            <button type="button" :class="rowBtn" @click="openSupplier(s.supplier_id!)">
              <span class="min-w-0 flex-1">
                <span class="block text-[14px]"><span class="font-medium">{{ s.name }}</span> <span class="ml-1 text-ink-2">{{ supplierWhat(s) }}</span></span>
                <span class="block text-[13px] text-ink-2">{{ rowLine(s) }}<span v-if="gaps(s).length" class="text-attn-ink">. {{ gaps(s).join(", ").replace(/^./, (c) => c.toUpperCase()) }}</span></span>
              </span>
            </button>
          </li>
        </ul>
      </section>
      <p v-if="!used.length && !unused.length" class="px-3 py-8 text-center text-sm text-ink-2">
        {{ search || view !== "all" ? "No suppliers match. Try another name, or look under All." : "No suppliers yet. Add the companies you buy parts and services from." }}
      </p>
    </div>

    <SupplierModal v-if="supplierMounted" v-model:open="showSupplier" :supplier-id="supplierId" @saved="refresh()" @deleted="refresh()" />
  </div>
</template>
