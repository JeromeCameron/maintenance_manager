<script setup lang="ts">
/**
 * A budget year on one timeline: spend building up against the budget (top),
 * and each month's invoices against that month's budget (bottom).
 */
export interface BudgetMonth {
  label: string
  budget: number
  /** null for months that haven't happened yet */
  actual: number | null
}
const props = defineProps<{
  months: BudgetMonth[]
  /** How far through the year we are, in months: 0 before it starts, 12 once it's over */
  elapsed: number
  title: string
}>()

// ── Figures ────────────────────────────────────────────────────
const money = (n: number) =>
  Math.abs(n) >= 1_000_000 ? `$${(n / 1_000_000).toFixed(2)}M` : Math.abs(n) >= 1_000 ? `$${(n / 1_000).toFixed(1)}k` : `$${n.toFixed(0)}`
const tickMoney = (n: number) =>
  n >= 1_000_000 ? `$${+(n / 1_000_000).toFixed(2)}M` : n >= 1_000 ? `$${+(n / 1_000).toFixed(1)}k` : `$${n}`

const running = (values: number[]) => values.reduce<number[]>((acc, v) => [...acc, acc[acc.length - 1]! + v], [0])
const budgetRun = computed(() => running(props.months.map((m) => m.budget)))
const actualRun = computed(() => running(props.months.filter((m) => m.actual != null).map((m) => m.actual!)))
const budgetTotal = computed(() => budgetRun.value[budgetRun.value.length - 1]!)
const spent = computed(() => actualRun.value[actualRun.value.length - 1]!)
const inProgress = computed(() => props.elapsed > 0 && props.elapsed < 12)
const started = computed(() => actualRun.value.length > 1)

/** Budget due by a point in the year, counting part of the month we're in */
const budgetBy = (t: number) => {
  const i = Math.min(11, Math.floor(t))
  return budgetRun.value[i]! + (props.months[i]?.budget ?? 0) * (t - i)
}
const pace = computed(() => budgetBy(props.elapsed))
const gap = computed(() => pace.value - spent.value) // positive = under budget
const over = computed(() => gap.value < 0)
// Too early in the year, one month says nothing about the other eleven.
const projected = computed(() => (inProgress.value && props.elapsed >= 2 && spent.value > 0 ? (spent.value / props.elapsed) * 12 : null))

const sentence = computed(() => {
  if (!budgetTotal.value) return spent.value ? `${money(spent.value)} invoiced, with no budget to compare it with.` : "No budget or invoices to show."
  if (!started.value) return `${money(budgetTotal.value)} is budgeted for the year.`
  const side = `${money(Math.abs(gap.value))} ${over.value ? "over" : "under"}`
  if (!inProgress.value) return `The year finished ${side} budget.`
  const end = projected.value == null ? "" : ` At this rate the year ends near ${money(projected.value)}, ${Math.round((projected.value / budgetTotal.value) * 100)}% of the budget.`
  return `${side} the budget to date.${end}`
})

// ── Layout, in real pixels so text never scales ────────────────
const box = ref<HTMLElement | null>(null)
const width = ref(900)
let observer: ResizeObserver | undefined
onMounted(() => {
  observer = new ResizeObserver(([e]) => { if (e && e.contentRect.width > 0) width.value = e.contentRect.width })
  if (box.value) observer.observe(box.value)
})
onUnmounted(() => observer?.disconnect())

const small = computed(() => width.value < 560)
const left = computed(() => (small.value ? 44 : 52))
const right = computed(() => (small.value ? 66 : 92))
const plotRight = computed(() => width.value - right.value)
const TOP = 16, RUN_BOTTOM = 246, COL_TOP = 292, COL_BOTTOM = 382, HEIGHT = 408

const band = computed(() => (plotRight.value - left.value) / 12)
const x = (t: number) => left.value + t * band.value

function niceTicks(max: number, count: number) {
  if (max <= 0) return [0, 1]
  const raw = max / count
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((s) => s * mag).find((s) => s >= raw)!
  return Array.from({ length: Math.ceil(max / step - 1e-9) + 1 }, (_, i) => i * step)
}
// The top line ends just under the ceiling, so the plot isn't squashed by a round number above it.
const runMax = computed(() => Math.max(budgetTotal.value, spent.value, projected.value ?? 0) * 1.04 || 1)
const runTicks = computed(() => niceTicks(runMax.value, 5).filter((t) => t <= runMax.value))
const colTicks = computed(() => niceTicks(Math.max(...props.months.map((m) => Math.max(m.budget, m.actual ?? 0))), 2))
const yRun = (v: number) => RUN_BOTTOM - (v / runMax.value) * (RUN_BOTTOM - TOP)
const yCol = (v: number) => COL_BOTTOM - (v / colTicks.value[colTicks.value.length - 1]!) * (COL_BOTTOM - COL_TOP)

// ── Shapes ─────────────────────────────────────────────────────
const toPath = (pts: [number, number][]) => pts.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`).join("")
const budgetPts = computed(() => budgetRun.value.map((v, i) => [x(i), yRun(v)] as [number, number]))
// The month in progress ends at today, not at the month's end.
const actualPts = computed(() => actualRun.value.map((v, i) => [x(Math.min(i, props.elapsed)), yRun(v)] as [number, number]))
const actualArea = computed(() => `${toPath(actualPts.value)}L${x(props.elapsed).toFixed(1)},${RUN_BOTTOM}L${x(0)},${RUN_BOTTOM}Z`)
const aboveBudget = computed(() => `${toPath(budgetPts.value)}L${x(12)},0L${x(0)},0Z`)
const budgetSteps = computed(() => props.months.map((m, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${yCol(m.budget).toFixed(1)}L${x(i + 1).toFixed(1)},${yCol(m.budget).toFixed(1)}`).join(""))

const columns = computed(() => {
  const w = Math.min(24, band.value * 0.6)
  return props.months.map((m, i) => {
    const h = m.actual ? Math.max(0, COL_BOTTOM - yCol(m.actual)) : 0
    const r = Math.min(4, h, w / 2)
    const l = x(i + 0.5) - w / 2, t = COL_BOTTOM - h
    return {
      over: m.budget > 0 && (m.actual ?? 0) > m.budget,
      path: h > 0 ? `M${l},${COL_BOTTOM}V${t + r}Q${l},${t} ${l + r},${t}H${l + w - r}Q${l + w},${t} ${l + w},${t + r}V${COL_BOTTOM}Z` : "",
    }
  })
})

// End-of-year labels sit beside their lines, kept from overlapping.
const endLabels = computed(() => {
  const budget = { y: yRun(budgetTotal.value), name: "Budget", value: money(budgetTotal.value) }
  const list = budgetTotal.value ? [budget] : []
  if (projected.value != null) list.push({ y: yRun(projected.value), name: "At this rate", value: money(projected.value) })
  else if (!inProgress.value && started.value) list.push({ y: yRun(spent.value), name: "Invoiced", value: money(spent.value) })
  list.sort((a, b) => a.y - b.y)
  if (list[1] && list[1].y - list[0]!.y < 34) list[1].y = list[0]!.y + 34
  const overflow = (list[1]?.y ?? 0) + 14 - RUN_BOTTOM
  if (overflow > 0) for (const l of list) l.y -= overflow
  return list
})
const gapLabel = computed(() => {
  const a = yRun(pace.value), b = yRun(spent.value)
  if (!inProgress.value || !started.value || Math.abs(a - b) < 34) return null
  const flip = props.elapsed > 9.5
  return { x: x(props.elapsed) + (flip ? -8 : 8), y: (a + b) / 2, anchor: flip ? "end" as const : "start" as const }
})

// ── Reading a month: pointer, touch or arrow keys ──────────────
const active = ref<number | null>(null)
watch(() => props.months, () => { active.value = null })
function onPointer(e: PointerEvent) {
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const i = Math.floor((e.clientX - rect.left - left.value) / band.value)
  active.value = i >= 0 && i < 12 ? i : null
}
function onKey(e: KeyboardEvent) {
  const move: Record<string, number> = { ArrowRight: (active.value ?? -1) + 1, ArrowLeft: (active.value ?? 12) - 1, Home: 0, End: 11 }
  if (e.key === "Escape") active.value = null
  if (!(e.key in move)) return
  e.preventDefault()
  active.value = Math.min(11, Math.max(0, move[e.key]!))
}
const readout = computed(() => {
  const i = active.value
  const m = i == null ? undefined : props.months[i]
  if (i == null || !m) return null
  const current = inProgress.value && i === Math.floor(props.elapsed)
  return {
    label: m.label, actual: m.actual, budget: m.budget,
    toDate: m.actual == null ? null : actualRun.value[i + 1]!,
    paceToDate: current ? pace.value : budgetRun.value[i + 1]!,
    current,
    // Beside the month, on whichever side has room
    style: i < 6 ? { left: `${x(i + 1) + 8}px` } : { right: `${width.value - x(i) + 8}px` },
  }
})
const showTable = ref(false)
</script>

<template>
  <div class="rounded-md bg-panel px-4 pb-4 pt-4 sm:px-5">
    <div class="mb-3 flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
      <div class="min-w-0">
        <h2 class="font-display text-lg font-semibold leading-tight">{{ title }}</h2>
        <p class="mt-0.5 text-sm" :class="over && started && budgetTotal ? 'text-down' : 'text-ink-2'">{{ sentence }}</p>
      </div>
      <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-2">
        <span class="flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-[2px] bg-plan" />Invoiced</span>
        <span v-if="columns.some((c) => c.over)" class="flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-[2px] bg-down" />Over that month's budget</span>
        <span v-if="budgetTotal" class="flex items-center gap-1.5"><span class="w-4 border-t-[1.5px] border-dashed border-ink-2" />Budget</span>
        <span v-if="projected != null" class="flex items-center gap-1.5"><span class="w-4 border-t-2 border-dotted border-plan" />At this rate</span>
      </div>
    </div>

    <div
      ref="box"
      class="relative touch-pan-y rounded-[4px] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-plan"
      tabindex="0"
      role="group"
      :aria-label="`${title}. ${sentence} Use the arrow keys to read each month.`"
      @pointermove="onPointer"
      @pointerdown="onPointer"
      @pointerleave="active = null"
      @blur="active = null"
      @keydown="onKey"
    >
      <svg :key="title" :width="width" :height="HEIGHT" class="block max-w-full" aria-hidden="true">
        <defs>
          <linearGradient id="burn-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="var(--mm-plan)" stop-opacity="0.34" />
            <stop offset="1" stop-color="var(--mm-plan)" stop-opacity="0.04" />
          </linearGradient>
          <clipPath id="burn-over"><path :d="aboveBudget" /></clipPath>
        </defs>

        <!-- The month being read -->
        <rect v-if="active != null" :x="x(active)" :y="TOP" :width="band" :height="COL_BOTTOM - TOP" class="fill-ink/[0.06]" />

        <!-- Grid -->
        <g class="fill-ink-2 text-[11px]">
          <template v-for="t in runTicks" :key="`r${t}`">
            <line :x1="left" :x2="plotRight" :y1="yRun(t)" :y2="yRun(t)" class="stroke-rule" :class="t ? 'opacity-60' : ''" />
            <text :x="left - 8" :y="yRun(t) + 4" text-anchor="end">{{ tickMoney(t) }}</text>
          </template>
          <template v-for="t in colTicks" :key="`c${t}`">
            <line :x1="left" :x2="plotRight" :y1="yCol(t)" :y2="yCol(t)" class="stroke-rule" :class="t ? 'opacity-60' : ''" />
            <text :x="left - 8" :y="yCol(t) + 4" text-anchor="end">{{ tickMoney(t) }}</text>
          </template>
          <text :x="left" :y="COL_TOP - 14" class="fill-ink text-xs font-medium">Each month</text>
          <text
            v-for="(m, i) in months" :key="m.label" :x="x(i + 0.5)" :y="HEIGHT - 6" text-anchor="middle"
            :class="active === i ? 'fill-ink font-semibold' : ''"
          >{{ small ? m.label.slice(0, 1) : m.label.split(" ")[0] }}</text>
        </g>

        <!-- Building up over the year -->
        <template v-if="started">
          <path :d="actualArea" fill="url(#burn-fill)" class="burn-fade" />
          <path v-if="budgetTotal" :d="actualArea" clip-path="url(#burn-over)" class="burn-fade fill-down/30" />
        </template>
        <path v-if="budgetTotal" :d="toPath(budgetPts)" class="fill-none stroke-ink-2" stroke-width="1.5" stroke-dasharray="6 4" />
        <line
          v-if="projected != null" :x1="x(elapsed)" :y1="yRun(spent)" :x2="x(12)" :y2="yRun(projected)"
          class="burn-fade stroke-plan" stroke-width="2" stroke-dasharray="0.1 6" stroke-linecap="round"
        />
        <path v-if="started" :d="toPath(actualPts)" pathLength="1" class="burn-draw fill-none stroke-plan" stroke-width="2.5" stroke-linejoin="round" />

        <!-- Today, and how far it is from the budget -->
        <g v-if="inProgress && started" class="burn-fade">
          <template v-if="budgetTotal">
            <line :x1="x(elapsed)" :x2="x(elapsed)" :y1="yRun(pace)" :y2="yRun(spent)" :class="over ? 'stroke-down' : 'stroke-ink'" stroke-width="1.5" />
            <circle :cx="x(elapsed)" :cy="yRun(pace)" r="4" class="fill-ink-2 stroke-panel" stroke-width="2" />
          </template>
          <circle :cx="x(elapsed)" :cy="yRun(spent)" r="6" class="fill-plan stroke-panel" stroke-width="2" />
          <text v-if="gapLabel && budgetTotal" :x="gapLabel.x" :y="gapLabel.y" :text-anchor="gapLabel.anchor" class="burn-halo">
            <tspan class="font-display text-base font-semibold" :class="over ? 'fill-down' : 'fill-ink'">{{ money(Math.abs(gap)) }}</tspan>
            <tspan :x="gapLabel.x" dy="15" class="fill-ink-2 text-xs">{{ over ? "over" : "under" }} today</tspan>
          </text>
        </g>

        <!-- Where each line ends up -->
        <text v-for="l in endLabels" :key="l.name" :x="plotRight + 8" :y="l.y" class="fill-ink-2 text-[11px]">
          {{ l.name }}<tspan :x="plotRight + 8" dy="15" class="fill-ink font-semibold" :class="small ? 'text-xs' : 'text-sm'">{{ l.value }}</tspan>
        </text>

        <!-- Month by month -->
        <path
          v-for="(c, i) in columns" :key="i" :d="c.path" class="burn-col"
          :class="[c.over ? 'fill-down' : 'fill-plan', active != null && active !== i ? 'opacity-45' : '']"
          :style="{ animationDelay: `${i * 40}ms`, transformOrigin: `0 ${COL_BOTTOM}px` }"
        />
        <path v-if="budgetTotal" :d="budgetSteps" class="fill-none stroke-ink-2" stroke-width="1.5" stroke-dasharray="6 4" />
      </svg>

      <div
        v-if="readout"
        class="pointer-events-none absolute top-2 z-10 w-48 rounded-md border border-rule bg-panel px-3 py-2 text-xs shadow-lg"
        :style="readout.style"
        aria-live="polite"
      >
        <p class="mb-1 font-medium">{{ readout.label }}<span v-if="readout.current" class="font-normal text-ink-2"> so far</span></p>
        <dl class="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5">
          <dt class="text-ink-2">Invoiced</dt><dd class="text-right font-semibold">{{ readout.actual == null ? "Not yet" : money(readout.actual) }}</dd>
          <dt class="text-ink-2">Month's budget</dt><dd class="text-right font-semibold">{{ money(readout.budget) }}</dd>
          <template v-if="readout.toDate != null">
            <div class="col-span-2 my-1 border-t border-rule" role="presentation" />
            <dt class="text-ink-2">Year so far</dt><dd class="text-right font-semibold">{{ money(readout.toDate) }}</dd>
          </template>
          <dt class="text-ink-2">Budget by then</dt><dd class="text-right font-semibold">{{ money(readout.paceToDate) }}</dd>
        </dl>
      </div>
    </div>

    <button type="button" class="mt-3 text-[13px] text-ink-2 underline decoration-rule underline-offset-4 hover:text-ink" :aria-expanded="showTable" @click="showTable = !showTable">
      {{ showTable ? "Hide the table" : "Show as a table" }}
    </button>
    <div v-if="showTable" class="mt-2 overflow-x-auto">
      <table class="w-full text-sm">
        <thead class="text-xs text-ink-2">
          <tr><th class="py-1.5 text-left font-normal">Month</th><th class="px-2 text-right font-normal">Invoiced</th><th class="px-2 text-right font-normal">Budget</th><th class="px-2 text-right font-normal">Invoiced, year so far</th><th class="text-right font-normal">Budget, year so far</th></tr>
        </thead>
        <tbody>
          <tr v-for="(m, i) in months" :key="m.label" class="border-t border-rule">
            <th scope="row" class="whitespace-nowrap py-1.5 text-left font-normal">{{ m.label }}</th>
            <td class="px-2 text-right" :class="columns[i]!.over ? 'text-down' : ''">{{ m.actual == null ? "—" : money(m.actual) }}</td>
            <td class="px-2 text-right">{{ money(m.budget) }}</td>
            <td class="px-2 text-right">{{ m.actual == null ? "—" : money(actualRun[i + 1]!) }}</td>
            <td class="text-right">{{ money(budgetRun[i + 1]!) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<style scoped>
.burn-halo { paint-order: stroke; stroke: var(--mm-panel); stroke-width: 4px; stroke-linejoin: round; }
@media (prefers-reduced-motion: no-preference) {
  .burn-draw { stroke-dasharray: 1; animation: burn-draw 900ms cubic-bezier(0.3, 0, 0.2, 1) both; }
  .burn-fade { animation: burn-fade 500ms 600ms ease-out both; }
  .burn-col { animation: burn-grow 450ms cubic-bezier(0.2, 0.7, 0.2, 1) both; transition: opacity 120ms; }
}
@keyframes burn-draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
@keyframes burn-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes burn-grow { from { transform: scaleY(0); } to { transform: scaleY(1); } }
</style>
