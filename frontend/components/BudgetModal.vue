<script setup lang="ts">
import type { Budget, CostCentre, Invoice, PurchaseOrder } from "~/types"

/**
 * One cost centre's budget for one financial year: twelve months side by side with what was spent.
 * Type one yearly amount to spread it evenly, or set each month. Saving creates, updates or removes
 * the monthly budget entries behind it.
 */
const props = defineProps<{ glCode: string | null; fyEnd: number }>()
const open = defineModel<boolean>("open", { default: false })
const emit = defineEmits<{ saved: [] }>()

const { getBudgets, createBudget, updateBudget, removeBudget, getInvoices, getPOs, getCostCentres } = useFinance()
const { getAll: getLocations } = useLocations()

const [{ data: budgets }, { data: invoices }, { data: pos }, { data: costCentres }, { data: locations }] = await Promise.all([
  useAsyncData("budgets", () => getBudgets()),
  useAsyncData("invoices", () => getInvoices()),
  useAsyncData("pos", () => getPOs()),
  useAsyncData("cost-centres", () => getCostCentres()),
  useAsyncData("locations-select", () => getLocations()),
])

const cc = computed<CostCentre | undefined>(() => (costCentres.value ?? []).find((c) => c.gl_code === props.glCode))
const siteName = computed(() => new Map((locations.value ?? []).map((l) => [l.location_id, l.name])))
const ccLabel = computed(() => finCcName(cc.value, cc.value?.location_id != null ? siteName.value.get(cc.value.location_id) : undefined))
const months = computed(() => finFyMonths(props.fyEnd))
const fyName = computed(() => finFyName(props.fyEnd))

// Existing entries for this cost centre and year, by "YYYY-MM"
const entries = computed(() => {
  const m = new Map<string, Budget>()
  for (const b of budgets.value ?? []) {
    if (b.gl_code !== props.glCode) continue
    const ym = String(b.month).slice(0, 7)
    if (months.value.includes(ym)) m.set(ym, b)
  }
  return m
})

// Spend in each month that counts against this cost centre
const spent = computed(() => {
  const poGl = new Map((pos.value ?? []).map((p: PurchaseOrder) => [p.po_no, p.cost_centre_id]))
  const m = new Map<string, number>()
  for (const i of invoices.value ?? [] as Invoice[]) {
    if (finInvoiceGl(i, poGl).gl !== props.glCode) continue
    const ym = (finInvoiceDate(i) ?? "").slice(0, 7)
    if (months.value.includes(ym)) m.set(ym, (m.get(ym) ?? 0) + (i.subtotal ?? 0))
  }
  return m
})

// ── Form ───────────────────────────────────────────────────────
type Mode = "even" | "monthly"
const mode = ref<Mode>("even")
const yearly = ref<number | null>(null)
const monthly = ref<Record<string, number | null>>({})
const saving = ref(false)
const error = ref<string | null>(null)

const round2 = (n: number) => Math.round(n * 100) / 100

watch([open, () => props.glCode, () => props.fyEnd], ([isOpen]) => {
  if (!isOpen) return
  error.value = null
  const vals: Record<string, number | null> = {}
  for (const ym of months.value) vals[ym] = entries.value.get(ym)?.amount ?? null
  monthly.value = vals
  const set = Object.values(vals).filter((v) => v != null) as number[]
  const allSame = set.length === 12 && set.every((v) => Math.abs(v - set[0]) < 0.005)
  mode.value = set.length === 0 || allSame ? "even" : "monthly"
  yearly.value = set.length ? round2(set.reduce((s, v) => s + v, 0)) : null
}, { immediate: true })

// Spread a yearly amount over twelve months; the last month takes the rounding
function spread(total: number): Record<string, number> {
  const each = Math.floor((total / 12) * 100) / 100
  const out: Record<string, number> = {}
  months.value.forEach((ym, i) => { out[ym] = i === 11 ? round2(total - each * 11) : each })
  return out
}
const planned = computed<Record<string, number | null>>(() => {
  if (mode.value === "even") {
    const t = Number(yearly.value)
    if (yearly.value == null || String(yearly.value) === "" || Number.isNaN(t)) return Object.fromEntries(months.value.map((ym) => [ym, null]))
    return spread(t)
  }
  return monthly.value
})
const plannedTotal = computed(() => Object.values(planned.value).reduce<number>((s, v) => s + (Number(v) || 0), 0))
const spentTotal = computed(() => [...spent.value.values()].reduce((s, v) => s + v, 0))

function switchTo(m: Mode) {
  if (m === mode.value) return
  if (m === "monthly") monthly.value = { ...planned.value }
  else yearly.value = round2(plannedTotal.value) || null
  mode.value = m
}

// What saving would do to the stored entries
const changes = computed(() => {
  const create: { ym: string; amount: number }[] = []
  const update: { entry: Budget; amount: number }[] = []
  const remove: Budget[] = []
  for (const ym of months.value) {
    const raw = planned.value[ym]
    const amount = raw == null || String(raw) === "" ? null : Number(raw)
    const entry = entries.value.get(ym)
    if (amount == null || Number.isNaN(amount)) { if (entry) remove.push(entry); continue }
    if (!entry) create.push({ ym, amount })
    else if (Math.abs(entry.amount - amount) >= 0.005) update.push({ entry, amount })
  }
  return { create, update, remove }
})
const dirty = computed(() => changes.value.create.length + changes.value.update.length + changes.value.remove.length > 0)
const summary = computed(() => {
  const { create, update, remove } = changes.value
  const bits: string[] = []
  if (create.length) bits.push(`set ${create.length}`)
  if (update.length) bits.push(`change ${update.length}`)
  if (remove.length) bits.push(`clear ${remove.length}`)
  if (!bits.length) return ""
  const n = create.length + update.length + remove.length
  const list = bits.length > 1 ? `${bits.slice(0, -1).join(", ")} and ${bits.at(-1)}` : bits[0]
  return `Saving will ${list} ${n === 1 ? "month" : "months"}.`
})

async function save() {
  if (!dirty.value) { open.value = false; return }
  if (!props.glCode) return
  saving.value = true
  error.value = null
  try {
    const { create, update, remove } = changes.value
    const notes = cc.value?.description
    await Promise.all([
      ...create.map((c) => createBudget({ gl_code: props.glCode!, financial_year: fyName.value, month: `${c.ym}-01`, amount: c.amount, notes } as Budget)),
      ...update.map((u) => updateBudget(u.entry.id!, { ...u.entry, amount: u.amount })),
      ...remove.map((r) => removeBudget(r.id!)),
    ])
    emit("saved")
    open.value = false
  } catch {
    error.value = "Some months couldn't be saved. Close and reopen to see what was stored, then try again."
    emit("saved")
  } finally { saving.value = false }
}

const segBase = "cursor-pointer border-l border-rule px-2.5 py-1.5 text-sm transition-colors first:border-l-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan"
const segOn = "bg-ink text-panel"
const segOff = "text-ink-2 hover:text-ink"
const nowYm = woTodayIso().slice(0, 7)
</script>

<template>
  <UModal v-model:open="open" :ui="{ content: 'max-w-xl' }">
    <template #content>
      <div class="flex max-h-[90vh] w-full flex-col overflow-hidden rounded-lg bg-panel text-ink">
        <header class="shrink-0 border-b border-rule px-5 pb-3 pt-4">
          <div class="flex items-start gap-3">
            <div class="min-w-0 flex-1">
              <h2 class="font-display text-[1.375rem] font-semibold leading-tight">{{ glCode }} in {{ fyName }}</h2>
              <p class="mt-0.5 text-[13px] text-ink-2">{{ ccLabel }}. April {{ fyEnd - 1 }} to March {{ fyEnd }}.</p>
              <p class="mt-1 text-sm" :class="plannedTotal && spentTotal > plannedTotal ? 'text-down' : 'text-ink-2'">
                <template v-if="plannedTotal">{{ finMoney(spentTotal) }} spent of {{ finMoney(plannedTotal) }}<template v-if="spentTotal > plannedTotal">: {{ finMoney(spentTotal - plannedTotal) }} over.</template><template v-else>, {{ Math.round((spentTotal / plannedTotal) * 100) }}%.</template></template>
                <template v-else>No budget set for this year yet. {{ finMoney(spentTotal) }} spent so far.</template>
              </p>
            </div>
            <UButton variant="ghost" color="neutral" size="sm" icon="i-heroicons-x-mark" aria-label="Close" class="shrink-0" @click="open = false" />
          </div>
        </header>

        <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <div class="flex flex-wrap items-end gap-4">
            <div class="inline-flex overflow-hidden rounded-[4px] border border-rule" role="radiogroup" aria-label="How to set the budget">
              <button type="button" role="radio" :aria-checked="mode === 'even'" :class="[segBase, mode === 'even' ? segOn : segOff]" @click="switchTo('even')">Same every month</button>
              <button type="button" role="radio" :aria-checked="mode === 'monthly'" :class="[segBase, mode === 'monthly' ? segOn : segOff]" @click="switchTo('monthly')">Month by month</button>
            </div>
            <UFormField v-if="mode === 'even'" label="For the year" class="w-48">
              <UInput v-model.number="yearly" type="number" step="0.01" min="0" class="w-full">
                <template #leading><span class="select-none text-sm text-ink-2">$</span></template>
              </UInput>
            </UFormField>
          </div>

          <table class="mt-4 w-full text-sm tabular-nums">
            <caption class="sr-only">Budget and spend by month</caption>
            <thead>
              <tr class="text-[13px] text-ink-2">
                <th scope="col" class="py-1 text-left font-normal">Month</th>
                <th scope="col" class="py-1 text-right font-normal">Budget</th>
                <th scope="col" class="py-1 text-right font-normal">Spent</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="ym in months" :key="ym" class="border-t border-rule">
                <th scope="row" class="py-1 text-left font-normal" :class="ym > nowYm ? 'text-ink-2' : ''">{{ finMonthLong(ym) }}</th>
                <td class="py-1 text-right">
                  <UInput
                    v-if="mode === 'monthly'" v-model.number="monthly[ym]" type="number" step="0.01" min="0" size="sm"
                    :aria-label="`Budget for ${finMonthLong(ym)}`" class="ml-auto w-36" :ui="{ base: 'text-right' }"
                  />
                  <span v-else-if="planned[ym] != null">{{ finMoney(Number(planned[ym])) }}</span>
                  <span v-else class="text-ink-2">Not set</span>
                </td>
                <td class="py-1 text-right" :class="planned[ym] != null && (spent.get(ym) ?? 0) > Number(planned[ym]) ? 'text-down' : ym > nowYm ? 'text-ink-2' : ''">
                  {{ ym > nowYm && !spent.get(ym) ? "" : finMoney(spent.get(ym) ?? 0) }}
                </td>
              </tr>
              <tr class="border-t-2 border-ink font-semibold">
                <th scope="row" class="py-1.5 text-left">Year</th>
                <td class="py-1.5 text-right">{{ finMoney(plannedTotal) }}</td>
                <td class="py-1.5 text-right" :class="plannedTotal && spentTotal > plannedTotal ? 'text-down' : ''">{{ finMoney(spentTotal) }}</td>
              </tr>
            </tbody>
          </table>
          <p class="mt-3 text-[13px] text-ink-2">Spend is invoices dated in the month, on this budget line directly or through their PO. Leave a month empty to clear it.</p>
          <p v-if="error" class="mt-4 rounded-[4px] bg-down/10 px-3 py-2 text-sm text-down" role="alert">{{ error }}</p>
        </div>

        <footer class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-rule px-5 py-3">
          <span class="text-[13px] text-ink-2">{{ summary }}</span>
          <div class="flex gap-2">
            <UButton variant="ghost" color="neutral" @click="open = false">Cancel</UButton>
            <UButton :variant="dirty ? 'solid' : 'outline'" :color="dirty ? 'primary' : 'neutral'" :loading="saving" @click="save">{{ dirty ? "Save budget" : "Done" }}</UButton>
          </div>
        </footer>
      </div>
    </template>
  </UModal>
</template>
