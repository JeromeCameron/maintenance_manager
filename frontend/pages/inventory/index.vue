<script setup lang="ts">
import type { Part, StockTransaction } from "~/types"
import type { StockState } from "~/composables/useStockMeta"

const route = useRoute()
const router = useRouter()
const { getParts, getCategories, getStockLevels, getTransactions, getEquipmentParts } = useInventory()
const { getAll: getLocations } = useLocations()
const { getAll: getModels } = useAssetModels()
const { getAll: getAssets } = useAssets()

const [{ data: parts, refresh: refreshParts }, { data: categories }, { data: levels, refresh: refreshLevels }, { data: txs, refresh: refreshTxs }, { data: links, refresh: refreshLinks }, { data: locations }, { data: models }, { data: assets }] = await Promise.all([
  useAsyncData("parts", () => getParts()),
  useAsyncData("part-cats", () => getCategories()),
  useAsyncData("stock-levels", () => getStockLevels()),
  useAsyncData("stock-tx", () => getTransactions()),
  useAsyncData("all-equipment-parts", () => getEquipmentParts()),
  useAsyncData("locations-select", () => getLocations()),
  useAsyncData("all-asset-models", () => getModels()),
  useAsyncData("assets", () => getAssets()),
])

// ── Lookups ────────────────────────────────────────────────────
const siteName = computed(() => new Map((locations.value ?? []).map((l) => [l.location_id, l.name])))
const site = (id?: number | null) => (id == null ? "no site" : siteName.value.get(id) ?? `site ${id}`)
const partByNo = computed(() => new Map((parts.value ?? []).map((p) => [p.part_no, p])))
const idx = computed(() => stockBuildIndex(levels.value ?? [], txs.value ?? []))
const qtyOf = (p: Part) => idx.value.qty.get(p.part_no) ?? 0
const stateOf = (p: Part): StockState => stockState(p, qtyOf(p))
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)
const fromMonth = stockUsageFromMonth()
const todayIso = woTodayIso()
const shortDate = (d?: string) => woShortDate(d, !!d && d.slice(0, 4) !== todayIso.slice(0, 4))
const listNames = (names: string[]) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`)

// ── View (kept in the address: ?view=machines) ─────────────────
type View = "stock" | "machines" | "movements"
const views: { v: View; l: string }[] = [{ v: "stock", l: "Stock" }, { v: "machines", l: "By machine" }, { v: "movements", l: "Movements" }]
const view = ref<View>(views.some((x) => x.v === route.query.view) ? (route.query.view as View) : "stock")
watch(view, (v) => router.replace({ query: { ...route.query, view: v === "stock" ? undefined : v } }))
const tabBase = "cursor-pointer border-b-2 px-0.5 pb-2 pt-1 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plan"

// ── Stock, by state ────────────────────────────────────────────
const search = ref("")
const category = ref<number | null>(null)
const categoryOptions = computed(() => [{ label: "All categories", value: null as number | null }, ...(categories.value ?? [])
  .map((c) => ({ label: c.name, value: c.id ?? null })).sort((a, b) => a.label.localeCompare(b.label))])
const matches = (p: Part) => {
  const q = search.value.trim().toLowerCase()
  return (!q || p.part_no.toLowerCase().includes(q) || p.part_name.toLowerCase().includes(q) || (p.manufacturer ?? "").toLowerCase().includes(q))
    && (category.value == null || p.category_id === category.value)
}
const active = computed(() => (parts.value ?? []).filter((p) => p.is_active !== false))
// Critical spares first, then the ones used most
const rank = (a: Part, b: Part) => Number(!!b.is_critical) - Number(!!a.is_critical)
  || (idx.value.used.get(b.part_no) ?? 0) - (idx.value.used.get(a.part_no) ?? 0) || a.part_name.localeCompare(b.part_name)
const groups = computed(() => {
  const list = active.value.filter(matches)
  const by = (s: StockState) => list.filter((p) => stateOf(p) === s).sort(rank)
  return { out: by("out"), low: by("low"), ok: by("ok").sort((a, b) => a.part_name.localeCompare(b.part_name)) }
})
const retired = computed(() => (parts.value ?? []).filter((p) => p.is_active === false && matches(p)))
const showStocked = ref(false)
const searching = computed(() => !!search.value.trim() || category.value != null)

/** The line under a part's name: how fast it goes, and anywhere it reads below zero. */
function usageLine(p: Part): string {
  const used = idx.value.used.get(p.part_no) ?? 0
  const last = idx.value.lastUse.get(p.part_no)
  if (used) return `Used ${used} since ${fromMonth}${last?.work_order_id ? `, last on WO ${last.work_order_id}` : ""}`
  if (last) return `Last used ${shortDate(last.transaction_date)}`
  const where = [...new Set((idx.value.bySite.get(p.part_no) ?? []).filter((b) => b.quantity > 0).map((b) => site(b.location_id ?? null)))]
  return where.length ? `At ${listNames(where)}` : "Never received"
}
const belowZero = (p: Part) => (idx.value.bySite.get(p.part_no) ?? []).filter((b) => b.quantity < 0)
function rightLine(p: Part): string {
  const s = stateOf(p)
  if (s === "ok") return `reorder at ${p.reorder_level}`
  return `order ${stockOrderQty(p, qtyOf(p))}`
}
/** A shelf of up to 12 slots against the most it should hold. */
function shelf(p: Part) {
  const max = Math.min(Math.max(p.max_level ?? 0, 1), 12)
  const filled = Math.min(Math.max(qtyOf(p), 0), max)
  return { max, filled }
}
const shelfFill: Record<StockState, string> = { out: "bg-down", low: "bg-attn", ok: "bg-run" }

// ── Headline ───────────────────────────────────────────────────
const criticalOut = computed(() => active.value.filter((p) => p.is_critical && stateOf(p) === "out").sort(rank))
const allOut = computed(() => active.value.filter((p) => stateOf(p) === "out"))
const allLow = computed(() => active.value.filter((p) => stateOf(p) === "low"))
const headline = computed(() => {
  const c = criticalOut.value
  if (c.length === 1) return `A critical spare is out of stock: the ${c[0].part_name}.`
  if (c.length) return `${c.length} critical spares are out of stock, including the ${listNames(c.slice(0, 2).map((p) => p.part_name))}.`
  if (allOut.value.length) return `${allOut.value.length} ${plural(allOut.value.length, "part is", "parts are")} out of stock.`
  if (allLow.value.length) return `${allLow.value.length} ${plural(allLow.value.length, "part is", "parts are")} due for reorder.`
  if (!active.value.length) return "No parts are being counted yet."
  return "Every part is stocked above its reorder point."
})
const subline = computed(() => {
  const bits: string[] = []
  // The busiest part that ran out, if the headline didn't already name it
  const named = new Set(criticalOut.value.slice(0, 2).map((p) => p.part_no))
  const ranOut = allOut.value.filter((p) => !named.has(p.part_no) && (idx.value.used.get(p.part_no) ?? 0) >= 2)
    .sort((a, b) => (idx.value.used.get(b.part_no) ?? 0) - (idx.value.used.get(a.part_no) ?? 0))[0]
  if (ranOut) bits.push(`The ${ranOut.part_name} ran out after ${idx.value.used.get(ranOut.part_no)} were used since ${fromMonth}.`)
  // With critical spares in the headline, say how many other parts are out as well
  const otherOut = criticalOut.value.length ? allOut.value.length - criticalOut.value.length - (ranOut ? 1 : 0) : 0
  if (otherOut > 0) bits.push(`${otherOut} other ${plural(otherOut, "part is", "parts are")} out too.`)
  if (allLow.value.length && (criticalOut.value.length || allOut.value.length)) bits.push(`${allLow.value.length} more ${plural(allLow.value.length, "is", "are")} due for reorder.`)
  const neg = (levels.value ?? []).filter((l) => l.quantity < 0 && partByNo.value.has(l.part_no ?? ""))
  if (neg.length) {
    const sites = [...new Set(neg.map((l) => site(l.location_id ?? null)))]
    bits.push(`${neg.length} ${plural(neg.length, "bin", "bins")} at ${listNames(sites)} ${plural(neg.length, "shows", "show")} less than zero.`)
  }
  return bits.join(" ")
})

// ── By machine ─────────────────────────────────────────────────
const byModel = computed(() => {
  const m = new Map<string, Part[]>()
  for (const e of links.value ?? []) {
    const p = partByNo.value.get(e.part_no ?? "")
    if (!e.model_no || !p || p.is_active === false) continue
    if (!m.has(e.model_no)) m.set(e.model_no, [])
    if (!m.get(e.model_no)!.includes(p)) m.get(e.model_no)!.push(p)
  }
  const order: Record<StockState, number> = { out: 0, low: 1, ok: 2 }
  return [...m.entries()].map(([model, list]) => {
    const info = (models.value ?? []).find((x) => x.model_no === model)
    const machines = (assets.value ?? []).filter((a) => a.model_no === model && !["retired", "disposed"].includes(a.status as string))
    const sorted = [...list].sort((a, b) => order[stateOf(a)] - order[stateOf(b)] || rank(a, b))
    const out = list.filter((p) => stateOf(p) === "out").length
    const low = list.filter((p) => stateOf(p) === "low").length
    return { model, maker: info?.manufacturer, machines: machines.map((a) => a.alias || a.asset_id), parts: sorted, out, low }
  }).sort((a, b) => b.out - a.out || b.low - a.low || a.model.localeCompare(b.model))
})
function modelLine(g: { machines: string[]; parts: Part[]; out: number; low: number }) {
  const on = g.machines.length ? `On ${g.machines.length <= 3 ? listNames(g.machines) : `${g.machines.length} machines`}. ` : ""
  const state = g.out ? `${g.out} of ${g.parts.length} spares out of stock` : g.low ? `${g.low} of ${g.parts.length} spares due for reorder` : `All ${g.parts.length} spares stocked`
  return `${on}${state}.`
}
const unlinked = computed(() => active.value.filter((p) => !(links.value ?? []).some((e) => e.part_no === p.part_no)).length)

// ── Movements ──────────────────────────────────────────────────
const moveSearch = ref("")
const moveLimit = ref(40)
const allMoves = computed(() => {
  const q = moveSearch.value.trim().toLowerCase()
  return [...(txs.value ?? [])]
    .filter((t) => {
      if (!q) return true
      const p = partByNo.value.get(t.part_no ?? "")
      return (t.part_no ?? "").toLowerCase().includes(q) || (p?.part_name ?? "").toLowerCase().includes(q) || String(t.work_order_id ?? "").includes(q)
    })
    .sort((a, b) => (b.transaction_date ?? "").localeCompare(a.transaction_date ?? "") || (b.id ?? 0) - (a.id ?? 0))
})
const moveGroups = computed(() => {
  const out: { month: string; list: StockTransaction[] }[] = []
  for (const t of allMoves.value.slice(0, moveLimit.value)) {
    const d = woParseDay(t.transaction_date)
    const month = d ? d.toLocaleDateString("default", { month: "long", ...(d.getFullYear() !== woToday().getFullYear() ? { year: "numeric" } : {}) }) : "No date"
    if (out[out.length - 1]?.month !== month) out.push({ month, list: [] })
    out[out.length - 1].list.push(t)
  }
  return out
})
const partName = (no?: string) => partByNo.value.get(no ?? "")?.part_name ?? no ?? "Unknown part"

// ── The part record ────────────────────────────────────────────
const showPart = ref(false)
const partMounted = ref(false)
const partNo = ref<string | null>(null)
function openPart(no: string | null) { partNo.value = no; partMounted.value = true; showPart.value = true }
async function onChanged() { await Promise.all([refreshParts(), refreshLevels(), refreshTxs(), refreshLinks()]) }

// /inventory?open=M60-8404 opens that part; ?new=1 adds one
onMounted(() => {
  const q = route.query
  if (q.open) openPart(String(q.open))
  else if (q.new) openPart(null)
  if (q.open || q.new) router.replace({ query: { ...q, open: undefined, new: undefined } })
})
</script>

<template>
  <div class="mx-auto w-full max-w-5xl text-ink">

    <!-- Headline -->
    <div class="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div class="max-w-3xl">
        <h1 class="font-display text-2xl font-semibold leading-tight sm:text-[1.75rem]">{{ headline }}</h1>
        <p v-if="subline" class="mt-0.5 text-sm text-ink-2">{{ subline }}</p>
      </div>
      <UButton icon="i-heroicons-plus" @click="openPart(null)">Add a part</UButton>
    </div>

    <div class="mb-3 flex gap-5 border-b border-rule" role="tablist" aria-label="View">
      <button
        v-for="t in views" :key="t.v" type="button" role="tab" :aria-selected="view === t.v"
        :class="[tabBase, view === t.v ? 'border-ink text-ink' : 'border-transparent text-ink-2 hover:text-ink']"
        @click="view = t.v"
      >{{ t.l }}</button>
    </div>

    <!-- Stock -->
    <template v-if="view === 'stock'">
      <div class="mb-3 flex flex-wrap gap-2">
        <UInput v-model="search" icon="i-heroicons-magnifying-glass" placeholder="Search by name, number or maker" class="min-w-0 flex-1 sm:max-w-sm" />
        <USelect v-model="category" :items="categoryOptions" class="w-full sm:w-52" />
      </div>

      <div class="rounded-md bg-panel">
        <template v-for="g in ([
          { key: 'out', label: 'Out of stock', list: groups.out },
          { key: 'low', label: 'Time to reorder', list: groups.low },
          { key: 'ok', label: 'Stocked', list: groups.ok },
        ] as const)" :key="g.key">
          <section v-if="g.list.length" :aria-labelledby="`stock-${g.key}`" class="border-rule [&:not(:first-child)]:border-t">
            <h2 :id="`stock-${g.key}`" class="flex items-center justify-between px-3 pb-1.5 pt-2.5 text-[13px] text-ink-2">
              <span>{{ g.label }}, {{ g.list.length }}</span>
              <button
                v-if="g.key === 'ok' && !searching" type="button" class="cursor-pointer text-plan hover:underline"
                :aria-expanded="showStocked" @click="showStocked = !showStocked"
              >{{ showStocked ? "Hide" : "Show" }}</button>
            </h2>
            <ul v-if="g.key !== 'ok' || showStocked || searching">
              <li v-for="p in g.list" :key="p.part_no" class="border-t border-rule">
                <button
                  type="button"
                  class="flex w-full cursor-pointer items-center gap-3 px-3 py-2.5 text-left hover:bg-ground/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan"
                  @click="openPart(p.part_no)"
                >
                  <span class="h-3 w-3 shrink-0 self-start rounded-[2px] mt-1.5" :class="stockTile[stateOf(p)]" aria-hidden="true" />
                  <span class="min-w-0 flex-1">
                    <span class="block text-[14px]">
                      <span class="font-medium">{{ p.part_name }}</span>
                      <span class="ml-1.5 text-ink-2">{{ p.part_no }}<template v-if="p.is_critical">. Critical</template></span>
                    </span>
                    <span class="block text-[13px] text-ink-2">
                      {{ usageLine(p) }}<span v-for="b in belowZero(p)" :key="b.id" class="text-down">. {{ site(b.location_id) }} shows {{ b.quantity }}</span>
                    </span>
                  </span>
                  <span class="hidden shrink-0 gap-[2px] sm:flex" aria-hidden="true">
                    <i v-for="n in shelf(p).max" :key="n" class="block h-3 w-[7px] rounded-[1px]" :class="n <= shelf(p).filled ? shelfFill[stateOf(p)] : 'bg-rule'" />
                  </span>
                  <span class="w-20 shrink-0 text-right">
                    <span class="block font-display text-lg font-semibold leading-tight tabular-nums" :class="stateOf(p) === 'out' ? 'text-down' : ''">{{ qtyOf(p) }}</span>
                    <span class="block text-[12px] text-ink-2">{{ rightLine(p) }}</span>
                  </span>
                </button>
              </li>
            </ul>
          </section>
        </template>
        <section v-if="retired.length && searching" class="border-t border-rule">
          <h2 class="px-3 pb-1.5 pt-2.5 text-[13px] text-ink-2">No longer stocked, {{ retired.length }}</h2>
          <ul>
            <li v-for="p in retired" :key="p.part_no" class="border-t border-rule">
              <button type="button" class="w-full cursor-pointer px-3 py-2.5 text-left text-[14px] text-ink-2 hover:bg-ground/60" @click="openPart(p.part_no)">{{ p.part_name }} {{ p.part_no }}</button>
            </li>
          </ul>
        </section>
        <p v-if="!groups.out.length && !groups.low.length && !groups.ok.length" class="px-3 py-8 text-center text-sm text-ink-2">
          {{ searching ? "No parts match. Try another name or number, or clear the category." : "No parts yet. Add the spares you keep on the shelf." }}
        </p>
      </div>
    </template>

    <!-- By machine -->
    <template v-else-if="view === 'machines'">
      <div class="space-y-3">
        <section v-for="g in byModel" :key="g.model" class="rounded-md bg-panel" :aria-labelledby="`model-${g.model}`">
          <div class="px-3 pb-2 pt-2.5">
            <h2 :id="`model-${g.model}`" class="font-display text-base font-semibold">{{ g.model }}<span v-if="g.maker" class="ml-1.5 font-sans text-sm font-normal text-ink-2">{{ g.maker }}</span></h2>
            <p class="text-[13px]" :class="g.out ? 'text-down' : g.low ? 'text-attn-ink' : 'text-ink-2'">{{ modelLine(g) }}</p>
          </div>
          <ul class="grid sm:grid-cols-2">
            <li v-for="p in g.parts" :key="p.part_no" class="border-t border-rule sm:odd:border-r">
              <button type="button" class="flex w-full cursor-pointer items-center gap-2.5 px-3 py-2 text-left hover:bg-ground/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan" @click="openPart(p.part_no)">
                <span class="h-3 w-3 shrink-0 rounded-[2px]" :class="stockTile[stateOf(p)]" aria-hidden="true" />
                <span class="min-w-0 flex-1 truncate text-[14px]">{{ p.part_name }} <span class="text-ink-2">{{ p.part_no }}</span></span>
                <span class="shrink-0 tabular-nums" :class="stateOf(p) === 'out' ? 'font-medium text-down' : ''">{{ qtyOf(p) }}</span>
              </button>
            </li>
          </ul>
        </section>
        <p v-if="!byModel.length" class="rounded-md bg-panel px-3 py-8 text-center text-sm text-ink-2">No parts are linked to machine models yet. Open a part and add the machines it fits.</p>
        <p v-else-if="unlinked" class="text-[13px] text-ink-2">{{ unlinked }} {{ plural(unlinked, "part isn't", "parts aren't") }} linked to any machine. Open a part to add the machines it fits.</p>
      </div>
    </template>

    <!-- Movements -->
    <template v-else>
      <UInput v-model="moveSearch" icon="i-heroicons-magnifying-glass" placeholder="Search by part or work order" class="mb-3 w-full sm:max-w-sm" />
      <div class="rounded-md bg-panel">
        <section v-for="g in moveGroups" :key="g.month" class="border-rule [&:not(:first-child)]:border-t">
          <h2 class="px-3 pb-1.5 pt-2.5 text-[13px] text-ink-2">{{ g.month }}</h2>
          <ul>
            <li v-for="t in g.list" :key="t.id" class="border-t border-rule">
              <button type="button" class="flex w-full cursor-pointer items-center gap-3 px-3 py-2 text-left hover:bg-ground/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan" @click="t.part_no && openPart(t.part_no)">
                <span class="w-12 shrink-0 text-[13px] text-ink-2 tabular-nums">{{ shortDate(t.transaction_date) }}</span>
                <span class="min-w-0 flex-1 text-[14px]">
                  <span class="font-medium">{{ partName(t.part_no) }}</span>
                  <span class="block text-[13px] text-ink-2 sm:ml-1.5 sm:inline">{{ stockMovementWords(t).what }}, {{ site(t.location_id) }}</span>
                </span>
                <span class="w-10 shrink-0 text-right tabular-nums" :class="stockMovementWords(t).signed < 0 ? 'text-ink-2' : ''">{{ stockSigned(stockMovementWords(t).signed) }}</span>
              </button>
            </li>
          </ul>
        </section>
        <p v-if="!allMoves.length" class="px-3 py-8 text-center text-sm text-ink-2">{{ moveSearch ? "No movements match." : "Nothing received or used yet." }}</p>
      </div>
      <button v-if="allMoves.length > moveLimit" type="button" class="mt-2 cursor-pointer text-sm text-plan hover:underline" @click="moveLimit += 60">
        Show older movements, {{ allMoves.length - moveLimit }} more
      </button>
    </template>

    <PartModal v-if="partMounted" v-model:open="showPart" :part-no="partNo" @saved="onChanged" @deleted="onChanged" @moved="onChanged" />
  </div>
</template>
