<script setup lang="ts">
/**
 * How one asset has done, month by month: availability against the target, the
 * downtime behind it, and what has been invoiced for it.
 */
import type { Invoice } from "~/types"
import type { AssetPerformance } from "~/composables/useAssets"

const props = defineProps<{
  assetId: string
  /** Change this to load the figures again */
  version?: number
}>()
const emit = defineEmits<{ openInvoice: [id: number] }>()

const { getPerformance } = useAssets()
const { getInvoicesByAsset } = useFinance()
const { getAll: getSuppliers } = useSuppliers()

// ── Load ───────────────────────────────────────────────────────
const span = ref(12)
const spanOptions = [{ label: "Last 6 months", value: 6 }, { label: "Last 12 months", value: 12 }]
const data = ref<AssetPerformance | null>(null)
/** null when they couldn't be loaded */
const invoices = ref<Invoice[] | null>([])
const supplierName = ref(new Map<number | undefined, string>())
const loading = ref(true)
const failed = ref(false)

let latest = 0
async function load() {
  const request = ++latest
  loading.value = true
  failed.value = false
  try {
    const [performance, bills, suppliers] = await Promise.all([
      getPerformance(props.assetId, span.value),
      getInvoicesByAsset(props.assetId).catch(() => null),
      getSuppliers().catch(() => []),
    ])
    if (request !== latest) return
    data.value = performance
    invoices.value = bills
    supplierName.value = new Map((suppliers ?? []).map((s) => [s.supplier_id, s.name]))
  } catch {
    if (request === latest) failed.value = true
  } finally {
    if (request === latest) loading.value = false
  }
}
watch(() => [props.assetId, props.version, span.value], () => { active.value = null; load() })
onMounted(load)

// ── Figures ────────────────────────────────────────────────────
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)
const hours = (n: number) => `${n >= 100 ? Math.round(n).toLocaleString() : +n.toFixed(1)} h`
const pct = (n: number) => `${n.toFixed(1)}%`
const money = (n: number) =>
  n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(2)}M` : n >= 1_000 ? `$${(n / 1_000).toFixed(1)}k` : `$${n.toFixed(0)}`

const months = computed(() => (data.value?.months ?? []).map((m, i, all) => {
  const [year, month] = m.month.split("-").map(Number)
  const day = new Date(year!, month! - 1, 1)
  return {
    ...m,
    short: day.toLocaleDateString("default", { month: "short" }),
    long: day.toLocaleDateString("default", { month: "long" }),
    full: day.toLocaleDateString("default", { month: "long", year: "numeric" }),
    current: i === all.length - 1,
    below: m.availability != null && m.availability < AVAILABILITY_TARGET,
  }
}))
const below = computed(() => months.value.filter((m) => m.below))
const sentence = computed(() => {
  const scheduled = months.value.filter((m) => m.availability != null).length
  if (!scheduled) return "This asset wasn't scheduled to run in this period."
  const period = scheduled === months.value.length ? `the last ${scheduled} months` : `the ${scheduled} ${plural(scheduled, "month", "months")} it was scheduled to run`
  if (!below.value.length) return `At or above the ${AVAILABILITY_TARGET}% target throughout ${period}.`
  const names = below.value.map((m) => m.long)
  const list = names.length > 4 ? "" : `: ${names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0]}`
  return `Below the ${AVAILABILITY_TARGET}% target in ${below.value.length} of ${period}${list}.`
})

// ── Invoices in the same months ────────────────────────────────
const billDate = (i: Invoice) => i.invoice_date ?? i.rec_date ?? i.job_date ?? ""
const bills = computed(() => {
  const from = data.value?.months[0]?.month ?? ""
  return (invoices.value ?? []).filter((i) => billDate(i) && billDate(i).slice(0, 7) >= from).sort((a, b) => b.subtotal - a.subtotal)
})
const billed = computed(() => bills.value.reduce((sum, i) => sum + i.subtotal, 0))
const billsSentence = computed(() => {
  const n = bills.value.length
  const count = `${n} ${plural(n, "invoice", "invoices")}`
  const bySupplier = new Map<string, number>()
  for (const i of bills.value) {
    const name = supplierName.value.get(i.supplier_id) ?? "no named supplier"
    bySupplier.set(name, (bySupplier.get(name) ?? 0) + i.subtotal)
  }
  const [top] = [...bySupplier].sort((a, b) => b[1] - a[1])
  const order = n > 1 ? " Biggest first." : ""
  if (bySupplier.size === 1) return `${count}${n > 1 ? ", all" : ""} from ${top![0]}.${order}`
  const share = top![1] > billed.value / 2 ? "most of it" : "the largest share"
  return `${count} from ${bySupplier.size} suppliers, ${share} to ${top![0]} (${money(top![1])}).${order}`
})
const showAllBills = ref(false)
const shownBills = computed(() => (showAllBills.value ? bills.value : bills.value.slice(0, 3)))
const fmtDay = (v: string) => {
  const [y, m, d] = v.slice(0, 10).split("-").map(Number)
  return new Date(y!, m! - 1, d).toLocaleDateString("default", { day: "numeric", month: "short", year: "numeric" })
}

// ── Layout, in real pixels so text never scales ────────────────
const box = ref<HTMLElement | null>(null)
const width = ref(800)
let observer: ResizeObserver | undefined
watch(box, (el) => {
  observer?.disconnect()
  if (!el) return
  observer = new ResizeObserver(([e]) => { if (e && e.contentRect.width > 0) width.value = e.contentRect.width })
  observer.observe(el)
})
onUnmounted(() => observer?.disconnect())

const LEFT = 44, AV_TOP = 28, AV_BOTTOM = 136, DT_TOP = 188, DT_BOTTOM = 278, HEIGHT = 304
const plotRight = computed(() => width.value - 4)
const band = computed(() => (plotRight.value - LEFT) / Math.max(1, months.value.length))
const mid = (i: number) => LEFT + (i + 0.5) * band.value

// Start the scale at 50% to show small losses, unless a month went lower
const avFloor = computed(() => (months.value.some((m) => m.availability != null && m.availability < 50) ? 0 : 50))
const avTicks = computed(() => [100, (100 + avFloor.value) / 2, avFloor.value])
const yAv = (v: number) => AV_TOP + ((100 - v) / (100 - avFloor.value)) * (AV_BOTTOM - AV_TOP)

const dtMax = computed(() => {
  const max = Math.max(0, ...months.value.map((m) => m.unplanned_hours + m.planned_hours))
  if (max <= 8) return 8
  const mag = 10 ** Math.floor(Math.log10(max))
  return [1, 1.6, 2, 3, 4, 6, 8, 10].map((s) => s * mag).find((s) => s >= max)!
})
const yDt = (v: number) => DT_BOTTOM - (v / dtMax.value) * (DT_BOTTOM - DT_TOP)

/** Months with no figure leave a gap in the line */
const line = computed(() => {
  let pen = false
  return months.value.map((m, i) => {
    if (m.availability == null) { pen = false; return "" }
    const step = `${pen ? "L" : "M"}${mid(i).toFixed(1)},${yAv(m.availability).toFixed(1)}`
    pen = true
    return step
  }).join("")
})
const columns = computed(() => {
  const w = Math.min(24, band.value * 0.6)
  const bar = (i: number, bottom: number, height: number, rounded: boolean) => {
    const l = mid(i) - w / 2, t = bottom - height, r = rounded ? Math.min(4, height, w / 2) : 0
    return `M${l},${bottom}V${t + r}Q${l},${t} ${l + r},${t}H${l + w - r}Q${l + w},${t} ${l + w},${t + r}V${bottom}Z`
  }
  return months.value.map((m, i) => {
    const down = m.unplanned_hours > 0 ? Math.max(2, DT_BOTTOM - yDt(m.unplanned_hours)) : 0
    const planned = m.planned_hours > 0 ? Math.max(2, DT_BOTTOM - yDt(m.planned_hours)) : 0
    return {
      down: down ? bar(i, DT_BOTTOM, down, !planned) : "",
      planned: planned ? bar(i, DT_BOTTOM - (down ? down + 2 : 0), planned, true) : "",
    }
  })
})
const hasPlanned = computed(() => months.value.some((m) => m.planned_hours > 0))

// ── Reading a month: pointer, touch or arrow keys ──────────────
const active = ref<number | null>(null)
function onPointer(e: PointerEvent) {
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const i = Math.floor((e.clientX - rect.left - LEFT) / band.value)
  active.value = i >= 0 && i < months.value.length ? i : null
}
function onKey(e: KeyboardEvent) {
  const last = months.value.length - 1
  const move: Record<string, number> = { ArrowRight: (active.value ?? -1) + 1, ArrowLeft: (active.value ?? last + 1) - 1, Home: 0, End: last }
  if (!(e.key in move)) return
  e.preventDefault()
  active.value = Math.min(last, Math.max(0, move[e.key]!))
}
const readout = computed(() => {
  const m = active.value == null ? undefined : months.value[active.value]
  if (!m) return null
  return {
    label: `${m.full}${m.current ? " so far" : ""}`,
    text: [
      m.availability == null ? "not scheduled to run" : `${pct(m.availability)} available`,
      m.unplanned_hours || m.stoppages ? `${hours(m.unplanned_hours)} unplanned` : "no unplanned downtime",
      m.stoppages ? `${m.stoppages} ${plural(m.stoppages, "stoppage", "stoppages")} began` : null,
      m.planned_hours ? `${hours(m.planned_hours)} planned` : null,
    ].filter(Boolean).join(", "),
  }
})
const showTable = ref(false)
</script>

<template>
  <div class="px-5 py-5">
    <div v-if="!data && loading" class="flex h-60 items-center justify-center">
      <UIcon name="i-heroicons-arrow-path" class="h-6 w-6 animate-spin text-ink-2" />
      <span class="sr-only">Loading performance</span>
    </div>
    <div v-else-if="failed" class="flex h-60 flex-col items-center justify-center gap-3 text-center">
      <p class="text-sm">This asset's performance couldn't be loaded.</p>
      <UButton variant="outline" color="neutral" @click="load">Try again</UButton>
    </div>

    <div v-else-if="data" :aria-busy="loading">
      <div class="mb-4 flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <h3 class="max-w-xl font-display text-lg font-semibold leading-snug">{{ sentence }}</h3>
        <USelect v-model="span" :items="spanOptions" size="sm" aria-label="Period" class="w-40" />
      </div>

      <dl class="mb-5 grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-4">
        <div class="flex flex-col-reverse">
          <dt class="mt-1 text-xs text-ink-2">Available</dt>
          <dd class="font-display text-2xl font-semibold leading-none">{{ data.availability == null ? "—" : pct(data.availability) }}</dd>
        </div>
        <div class="flex flex-col-reverse">
          <dt class="mt-1 text-xs text-ink-2">Unplanned downtime</dt>
          <dd class="font-display text-2xl font-semibold leading-none">{{ hours(data.unplanned_hours) }}</dd>
        </div>
        <div class="flex flex-col-reverse">
          <dt class="mt-1 text-xs text-ink-2">Unplanned {{ plural(data.stoppages, "stoppage", "stoppages") }}</dt>
          <dd class="font-display text-2xl font-semibold leading-none">{{ data.stoppages }}</dd>
        </div>
        <div class="flex flex-col-reverse">
          <dt class="mt-1 text-xs text-ink-2">Invoiced</dt>
          <dd class="font-display text-2xl font-semibold leading-none">{{ invoices ? money(billed) : "—" }}</dd>
        </div>
      </dl>

      <p class="mb-3 min-h-9 rounded-[4px] bg-ground px-3 py-2 text-[13px] text-ink-2" aria-live="polite">
        <template v-if="readout"><span class="font-medium text-ink">{{ readout.label }}:</span> {{ readout.text }}.</template>
        <template v-else>Point at a month to read it.</template>
      </p>

      <div
        ref="box"
        class="touch-pan-y rounded-[4px] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-plan"
        tabindex="0"
        role="group"
        :aria-label="`Availability and downtime by month. ${sentence} Use the arrow keys to read each month.`"
        @pointermove="onPointer"
        @pointerdown="onPointer"
        @pointerleave="active = null"
        @blur="active = null"
        @keydown="onKey"
      >
        <svg :width="width" :height="HEIGHT" class="block max-w-full" aria-hidden="true">
          <rect v-if="active != null" :x="LEFT + active * band" :y="AV_TOP - 8" :width="band" :height="DT_BOTTOM - AV_TOP + 8" class="fill-ink/[0.06]" />

          <g class="fill-ink-2 text-[11px]">
            <text :x="LEFT" y="11" class="fill-ink text-xs font-medium">Availability</text>
            <template v-for="t in avTicks" :key="`a${t}`">
              <line :x1="LEFT" :x2="plotRight" :y1="yAv(t)" :y2="yAv(t)" class="stroke-rule" />
              <text :x="LEFT - 8" :y="yAv(t) + 4" text-anchor="end">{{ t }}%</text>
            </template>
            <text :x="LEFT" :y="DT_TOP - 17" class="fill-ink text-xs font-medium">Downtime hours</text>
            <template v-for="t in [dtMax, dtMax / 2, 0]" :key="`d${t}`">
              <line :x1="LEFT" :x2="plotRight" :y1="yDt(t)" :y2="yDt(t)" class="stroke-rule" />
              <text :x="LEFT - 8" :y="yDt(t) + 4" text-anchor="end">{{ t }}</text>
            </template>
            <text
              v-for="(m, i) in months" :key="m.month" :x="mid(i)" :y="HEIGHT - 6" text-anchor="middle"
              :class="active === i ? 'fill-ink font-semibold' : ''"
            >{{ band < 34 ? m.short.slice(0, 1) : m.short }}</text>
          </g>

          <line :x1="LEFT" :x2="plotRight" :y1="yAv(AVAILABILITY_TARGET)" :y2="yAv(AVAILABILITY_TARGET)" class="stroke-ink-2" stroke-width="1.5" stroke-dasharray="6 4" />
          <path :d="line" class="fill-none stroke-ink" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
          <template v-for="(m, i) in months" :key="`p${m.month}`">
            <template v-if="m.availability != null">
              <circle :cx="mid(i)" :cy="yAv(m.availability)" :r="m.below ? 6 : 4" class="stroke-panel" :class="m.below ? 'fill-down' : 'fill-ink'" stroke-width="2" />
              <text
                v-if="m.below" :x="mid(i)" :y="yAv(m.availability) + (yAv(m.availability) > AV_BOTTOM - 18 ? -11 : 19)" text-anchor="middle"
                class="perf-halo fill-ink text-[11px] font-medium"
              >{{ Math.round(m.availability) }}%</text>
            </template>
          </template>

          <g v-for="(c, i) in columns" :key="i" class="transition-opacity" :class="active != null && active !== i ? 'opacity-45' : ''">
            <path v-if="c.down" :d="c.down" class="fill-down" />
            <path v-if="c.planned" :d="c.planned" class="fill-ink-2" />
          </g>
        </svg>
      </div>

      <div class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-2">
        <span class="flex items-center gap-1.5"><span class="w-4 border-t-[1.5px] border-dashed border-ink-2" />{{ AVAILABILITY_TARGET }}% target</span>
        <span class="flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-[2px] bg-down" />Unplanned downtime</span>
        <span v-if="hasPlanned" class="flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-[2px] bg-ink-2" />Planned downtime</span>
        <button type="button" class="ml-auto cursor-pointer text-[13px] underline decoration-rule underline-offset-4 hover:text-ink" :aria-expanded="showTable" @click="showTable = !showTable">
          {{ showTable ? "Hide the table" : "Show as a table" }}
        </button>
      </div>
      <div v-if="showTable" class="mt-2 overflow-x-auto">
        <table class="w-full text-[13px]">
          <thead class="text-xs text-ink-2">
            <tr><th class="py-1.5 text-left font-normal">Month</th><th class="px-2 text-right font-normal">Available</th><th class="px-2 text-right font-normal">Unplanned</th><th class="px-2 text-right font-normal">Planned</th><th class="text-right font-normal">Stoppages</th></tr>
          </thead>
          <tbody>
            <tr v-for="m in months" :key="m.month" class="border-t border-rule">
              <th scope="row" class="whitespace-nowrap py-1.5 text-left font-normal">{{ m.full }}{{ m.current ? " so far" : "" }}</th>
              <td class="px-2 text-right" :class="m.below ? 'text-down' : ''">{{ m.availability == null ? "—" : pct(m.availability) }}</td>
              <td class="px-2 text-right">{{ hours(m.unplanned_hours) }}</td>
              <td class="px-2 text-right">{{ hours(m.planned_hours) }}</td>
              <td class="text-right">{{ m.stoppages }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h3 class="mt-6 font-display text-base font-semibold">What the money went on</h3>
      <p v-if="!invoices" class="mt-1 border-t border-rule py-3 text-[13px] text-ink-2">The invoices couldn't be loaded. Close the asset and open it again.</p>
      <template v-else-if="bills.length">
        <p class="mb-2 text-[13px] text-ink-2">{{ billsSentence }}</p>
        <ul>
          <li v-for="i in shownBills" :key="i.id" class="border-t border-rule">
            <button
              type="button"
              class="group -mx-2 grid w-[calc(100%+1rem)] cursor-pointer grid-cols-[5.5rem_minmax(0,1fr)_auto_1rem] gap-x-3 rounded-[4px] px-2 py-2 text-left text-[13px] transition-colors hover:bg-ground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan"
              @click="emit('openInvoice', i.id!)"
            >
              <span class="text-ink-2">{{ fmtDay(billDate(i)) }}</span>
              <span class="min-w-0">
                <span class="line-clamp-2">{{ i.description || "No description" }}</span>
                <span class="block truncate text-ink-2">Invoice {{ i.invoice_no }}{{ supplierName.get(i.supplier_id) ? `, ${supplierName.get(i.supplier_id)}` : "" }}</span>
              </span>
              <span class="font-medium">{{ finMoney(i.subtotal) }}</span>
              <UIcon name="i-heroicons-eye" class="mt-0.5 h-4 w-4 text-ink-2/60 group-hover:text-ink group-focus-visible:text-ink" />
            </button>
          </li>
        </ul>
        <button v-if="bills.length > 3" type="button" class="mt-1.5 cursor-pointer text-[13px] text-plan hover:underline" @click="showAllBills = !showAllBills">
          {{ showAllBills ? "Show the biggest 3" : `Show all ${bills.length}` }}
        </button>
      </template>
      <p v-else class="mt-1 border-t border-rule py-3 text-[13px] text-ink-2">No invoices are linked to this asset in this period.</p>
      <p class="mt-4 border-t border-rule pt-3 text-xs text-ink-2">Only counts invoices linked to this asset. A month with no stoppages logged shows as 100% available.</p>
    </div>
  </div>
</template>

<style scoped>
.perf-halo { paint-order: stroke; stroke: var(--mm-panel); stroke-width: 3px; stroke-linejoin: round; }
</style>
