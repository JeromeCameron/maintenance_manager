<script setup lang="ts">
/**
 * Budget against spend for each equipment type or purpose, opening to show the GL
 * lines behind it. Every bar shares one dollar scale, so a longer track is a bigger budget.
 */
interface Amounts {
  budget: number
  actual: number
  /** Budget due by today; null when the year isn't in progress */
  toDate: number | null
}
export interface BudgetLine extends Amounts { gl: string; place: string }
export interface BudgetTypeRow extends Amounts {
  name: string
  /** The GL lines in this type; empty for invoices that match no line */
  lines: BudgetLine[]
}
const props = defineProps<{ rows: BudgetTypeRow[]; year: string }>()
defineEmits<{ download: [] }>()

const scale = computed(() => Math.max(1, ...props.rows.map((r) => Math.max(r.budget, r.actual))))
const width = (n: number) => `${Math.max(0, (n / scale.value) * 100)}%`

const isOver = (r: Amounts) => r.budget > 0 && r.actual > r.budget
const isAhead = (r: Amounts) => isOver(r) || (r.budget > 0 && r.toDate != null && r.actual > r.toDate)

function describe<T extends Amounts>(r: T) {
  const over = isOver(r), ahead = isAhead(r)
  const gap = r.toDate == null ? null : r.toDate - r.actual
  return {
    ...r, ahead,
    bar: over ? "bg-down" : ahead ? "bg-attn" : "bg-plan",
    tone: over ? "font-medium text-down" : ahead ? "font-medium text-attn-ink" : "text-ink-2",
    status: !r.budget ? "No budget"
      : over ? `${finShort(r.actual - r.budget)} over the year's budget`
      : gap == null ? `${finShort(r.budget - r.actual)} left`
      : `${finShort(Math.abs(gap))} ${gap < 0 ? "over" : "under"} the budget to date`,
  }
}
const types = computed(() => props.rows.map((r) => {
  // The lines furthest past their budget come first, then the biggest
  const lines = r.lines.map(describe).sort((a, b) =>
    Number(b.ahead) - Number(a.ahead)
    || (a.ahead ? (b.actual - (b.toDate ?? b.budget)) - (a.actual - (a.toDate ?? a.budget)) : 0)
    || b.budget - a.budget || b.actual - a.actual)
  return {
    ...describe(r), lines,
    used: r.budget ? `${Math.round((r.actual / r.budget) * 100)}% used` : "",
    aheadCount: lines.filter((l) => l.ahead).length,
  }
}))
const inProgress = computed(() => props.rows.some((r) => r.toDate != null && r.budget > 0))
const anyOver = computed(() => types.value.some((t) => isOver(t) || t.lines.some(isOver)))
const anyAhead = computed(() => types.value.some((t) => [t, ...t.lines].some((x) => x.ahead && !isOver(x))))

// ── Which lines need attention ─────────────────────────────────
const joined = (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`)
const attention = computed(() => {
  if (!props.rows.some((r) => r.budget)) return null
  const hit = types.value.filter((t) => t.aheadCount)
  const n = hit.reduce((sum, t) => sum + t.aheadCount, 0)
  if (!n) return inProgress.value ? { lead: "", rest: "Every line is within its budget to date." } : null
  const one = n === 1
  const lead = inProgress.value ? `${n} ${one ? "line is ahead of its" : "lines are ahead of their"} budget to date`
    : `${n} ${one ? "line" : "lines"} over the year's budget`
  if (n > 5) return { lead: `${lead}.`, rest: "" }
  const names = hit.map((t) => `${t.name.charAt(0).toLowerCase()}${t.name.slice(1)} at ${joined(t.lines.filter((l) => l.ahead).map((l) => l.place))}`)
  return { lead: `${lead}:`, rest: `${names.join("; ")}.` }
})

// ── Opening: every type starts closed ──────────────────────────
const toggled = ref<Record<string, boolean>>({})
watch(() => props.year, () => { toggled.value = {} })
const isOpen = (t: { name: string }) => toggled.value[t.name] ?? false
</script>

<template>
  <div>
    <div class="flex items-start justify-between gap-4">
      <h2 class="font-display text-lg font-semibold leading-tight">Budget by equipment type and site</h2>
      <UButton size="xs" color="neutral" variant="ghost" leading-icon="i-heroicons-arrow-down-tray" class="shrink-0" @click="$emit('download')">CSV</UButton>
    </div>
    <p v-if="attention" class="mt-0.5 text-sm text-ink-2"><span v-if="attention.lead" class="font-medium" :class="inProgress ? 'text-attn-ink' : 'text-down'">{{ attention.lead }}</span> {{ attention.rest }}</p>
    <div v-if="rows.length" class="mb-3 mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-2">
      <span class="flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-[2px] bg-plan" />Invoiced</span>
      <span v-if="anyAhead" class="flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-[2px] bg-attn" />Invoiced, ahead of budget</span>
      <span v-if="anyOver" class="flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-[2px] bg-down" />Invoiced, over the year's budget</span>
      <span class="flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-[2px] bg-rule" />Year's budget</span>
      <span v-if="inProgress" class="flex items-center gap-1.5"><span class="h-3 w-0.5 bg-ink" />Budget to date</span>
    </div>

    <p v-if="!rows.length" class="mt-3 border-t border-rule py-6 text-sm text-ink-2">No budget or invoices recorded in {{ year }}.</p>
    <ul v-else>
      <li v-for="t in types" :key="t.name" class="border-t border-rule">
        <component
          :is="t.lines.length > 1 ? 'button' : 'div'"
          :type="t.lines.length > 1 ? 'button' : undefined"
          :aria-expanded="t.lines.length > 1 ? isOpen(t) : undefined"
          class="group block w-full py-3.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plan"
          :class="t.lines.length > 1 ? 'cursor-pointer' : ''"
          @click="t.lines.length > 1 && (toggled[t.name] = !isOpen(t))"
        >
          <span class="flex items-baseline justify-between gap-4">
            <span class="flex items-center gap-1.5 font-display text-base font-semibold leading-tight">
              {{ t.name }}
              <UIcon
                v-if="t.lines.length > 1" name="i-heroicons-chevron-down"
                class="h-4 w-4 shrink-0 text-ink-2 transition-transform group-hover:text-ink motion-reduce:transition-none" :class="isOpen(t) ? '' : '-rotate-90'"
              />
            </span>
            <span class="shrink-0 text-sm tabular-nums">{{ finShort(t.actual) }}<span v-if="t.budget" class="text-ink-2"> of {{ finShort(t.budget) }}</span></span>
          </span>
          <span class="relative my-2 block h-3" aria-hidden="true">
            <span class="absolute inset-y-0 left-0 rounded-r-[4px] bg-rule" :style="{ width: width(t.budget) }" />
            <span class="absolute inset-y-0 left-0 rounded-r-[4px]" :class="t.bar" :style="{ width: width(t.actual) }" />
            <span v-if="t.toDate != null && t.budget" class="absolute -inset-y-1 w-0.5 -translate-x-1/2 bg-ink ring-1 ring-ground" :style="{ left: width(t.toDate) }" />
          </span>
          <span class="flex flex-wrap items-baseline justify-between gap-x-4 text-xs text-ink-2">
            <span v-if="t.lines.length > 1">{{ t.lines.length }} lines<template v-if="t.aheadCount">, <span class="font-medium" :class="inProgress ? 'text-attn-ink' : 'text-down'">{{ t.aheadCount }} {{ inProgress ? "ahead of" : "over" }} budget</span></template></span>
            <span v-else-if="t.lines[0]">{{ t.lines[0].place }}, {{ t.lines[0].gl }}</span>
            <span v-else>Invoices with no GL code of their own or on their PO</span>
            <span class="tabular-nums"><template v-if="t.used">{{ t.used }}, </template><span :class="t.tone">{{ t.status }}</span></span>
          </span>
        </component>

        <ul v-if="t.lines.length > 1 && isOpen(t)" class="pb-2">
          <li v-for="l in t.lines" :key="l.gl" class="border-t border-dotted border-rule py-2.5">
            <div class="flex items-baseline justify-between gap-4 text-sm">
              <p>{{ l.place }} <span class="ml-1 whitespace-nowrap text-xs text-ink-2">{{ l.gl }}</span></p>
              <p class="shrink-0 tabular-nums">{{ finShort(l.actual) }}<span v-if="l.budget" class="text-ink-2"> of {{ finShort(l.budget) }}</span></p>
            </div>
            <div class="relative mt-1.5 h-1.5" aria-hidden="true">
              <div class="absolute inset-y-0 left-0 rounded-r-[3px] bg-rule" :style="{ width: width(l.budget) }" />
              <div class="absolute inset-y-0 left-0 rounded-r-[3px]" :class="l.bar" :style="{ width: width(l.actual) }" />
              <div v-if="l.toDate != null && l.budget" class="absolute -inset-y-[3px] w-0.5 -translate-x-1/2 bg-ink ring-1 ring-ground" :style="{ left: width(l.toDate) }" />
            </div>
            <p class="mt-0.5 text-right text-xs leading-4 tabular-nums" :class="l.tone">{{ l.status }}</p>
          </li>
        </ul>
      </li>
    </ul>
  </div>
</template>
