<script setup lang="ts">
import type { Asset, Location, WorkOrder } from "~/types"

const route = useRoute()
const router = useRouter()
const { getAll } = useLocations()
const { getAll: getAssets } = useAssets()
const { getAll: getModels } = useAssetModels()
const { getAll: getWorkOrders } = useWorkOrders()

const [{ data: locations, refresh }, { data: assets, refresh: refreshAssets }, { data: models }, { data: workOrders }] = await Promise.all([
  useAsyncData("locations-select", () => getAll()),
  useAsyncData("assets", () => getAssets()),
  useAsyncData("all-asset-models", () => getModels()),
  useAsyncData("work-orders", () => getWorkOrders().catch(() => [] as WorkOrder[])),
])

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)
const name = (a: Asset) => a.alias || a.asset_id

// ── Each site and what's on it ─────────────────────────────────
interface Site { loc: Location; machines: Asset[]; down: Asset[]; maint: Asset[]; wos: number; lb: number }
const sites = computed<Site[]>(() => (locations.value ?? []).map((loc) => {
  const machines = (assets.value ?? []).filter((a) => a.location_id === loc.location_id && siteInService(a))
    .sort((a, b) => a.asset_id.localeCompare(b.asset_id, undefined, { numeric: true }))
  const ids = new Set(machines.map((a) => a.asset_id))
  return {
    loc,
    machines,
    down: machines.filter((a) => a.status === "out_of_service"),
    maint: machines.filter((a) => a.status === "maintenance"),
    wos: (workOrders.value ?? []).filter((w) => w.asset_id && ids.has(w.asset_id) && !WO_DONE.includes(w.status as string)).length,
    lb: siteShiftCapacity(loc, machines, models.value ?? []).lb,
  }
}))
const labels = computed(() => assetTileLabels(sites.value.map((s) => s.machines)))
const tilesOf = (s: Site) => [...s.machines].sort((a, b) => (labels.value[a.asset_id] ?? "").localeCompare(labels.value[b.asset_id] ?? "", undefined, { numeric: true }))

const search = ref("")
const matches = (s: Site) => {
  const q = search.value.trim().toLowerCase()
  return !q || [s.loc.name, s.loc.parish, s.loc.supervisor].some((v) => (v ?? "").toLowerCase().includes(q))
}
// Sites with trouble first, then by name
const sortSites = (a: Site, b: Site) => b.down.length - a.down.length || b.maint.length - a.maint.length || a.loc.name.localeCompare(b.loc.name)
const groups = computed(() => [
  { key: "depot", label: "Depots", list: sites.value.filter((s) => s.loc.typ !== "redemption_centre" && matches(s)).sort(sortSites) },
  { key: "rc", label: "Redemption centres", list: sites.value.filter((s) => s.loc.typ === "redemption_centre" && matches(s)).sort(sortSites) },
].filter((g) => g.list.length))

// ── Headline ───────────────────────────────────────────────────
const headline = computed(() => {
  const all = sites.value
  if (!all.length) return "No sites yet."
  const withDown = all.filter((s) => s.down.length)
  const rest = all.length - withDown.length
  if (withDown.length === 1) {
    const s = withDown[0]
    return `${s.loc.name} has ${s.down.length} ${plural(s.down.length, "machine", "machines")} down. ${rest ? `The other ${rest} ${plural(rest, "site is", "sites are")} running.` : ""}`.trim()
  }
  if (withDown.length) {
    const n = withDown.reduce((t, s) => t + s.down.length, 0)
    return `${n} machines are down across ${siteListNames(withDown.map((s) => s.loc.name))}.`
  }
  const maint = all.filter((s) => s.maint.length)
  if (maint.length) return `Nothing is down. ${siteListNames(maint.map((s) => s.loc.name))} ${plural(maint.length, "has", "have")} machines in maintenance.`
  return `All ${all.length} sites are running.`
})
const subline = computed(() => {
  const all = sites.value
  if (!all.length) return ""
  const machines = all.reduce((t, s) => t + s.machines.length, 0)
  const depots = all.filter((s) => s.loc.typ !== "redemption_centre").length
  const rcs = all.length - depots
  const kinds = [depots ? `${depots} ${plural(depots, "depot", "depots")}` : "", rcs ? `${rcs} redemption ${plural(rcs, "centre", "centres")}` : ""].filter(Boolean)
  const bits = [`${machines} machines across ${siteListNames(kinds)}.`]
  const empty = all.filter((s) => !s.machines.length)
  if (empty.length) bits.push(`${siteListNames(empty.map((s) => s.loc.name))} ${plural(empty.length, "has", "have")} no machines in service.`)
  return bits.join(" ")
})

function stateLine(s: Site): { text: string; tone: string } {
  const wo = s.wos ? `. ${s.wos} open ${plural(s.wos, "work order", "work orders")}` : ""
  if (s.down.length) return { text: `${s.down.length} down: ${siteListNames(s.down.map(name))}${wo}`, tone: "text-down" }
  if (s.maint.length) return { text: `${s.maint.length} in maintenance: ${siteListNames(s.maint.map(name))}${wo}`, tone: "text-attn-ink" }
  if (!s.machines.length) return { text: "No machines in service", tone: "text-ink-2" }
  return { text: `${s.machines.length} running${s.lb ? `. About ${siteLb(s.lb)} a shift` : ""}${wo}`, tone: "text-ink-2" }
}
const contactLine = (l: Location) => [l.supervisor, l.contact_no].filter(Boolean).join(", ")

// ── Records ────────────────────────────────────────────────────
const showSite = ref(false)
const siteMounted = ref(false)
const siteId = ref<number | null>(null)
function openSite(id: number | null) { siteId.value = id; siteMounted.value = true; showSite.value = true }
async function onChanged() { await Promise.all([refresh(), refreshAssets()]) }

const showAsset = ref(false)
const assetMounted = ref(false)
const assetId = ref<string | null>(null)
function openAsset(id: string) { assetId.value = id; assetMounted.value = true; showAsset.value = true }

// /locations?open=3 opens that site; ?new=1 adds one
onMounted(() => {
  const q = route.query
  if (Number(q.open)) openSite(Number(q.open))
  else if (q.new) openSite(null)
  if (q.open || q.new) router.replace({ query: { ...q, open: undefined, new: undefined } })
})
</script>

<template>
  <div class="mx-auto w-full max-w-5xl text-ink">
    <div class="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div class="max-w-3xl">
        <h1 class="font-display text-2xl font-semibold leading-tight sm:text-[1.75rem]">{{ headline }}</h1>
        <p v-if="subline" class="mt-0.5 text-sm text-ink-2">{{ subline }}</p>
      </div>
      <UButton icon="i-heroicons-plus" @click="openSite(null)">Add a site</UButton>
    </div>

    <UInput v-model="search" icon="i-heroicons-magnifying-glass" placeholder="Search by site, parish or supervisor" class="mb-3 w-full sm:max-w-sm" />

    <div class="rounded-md bg-panel">
      <section v-for="g in groups" :key="g.key" :aria-labelledby="`sites-${g.key}`" class="border-rule [&:not(:first-child)]:border-t">
        <h2 :id="`sites-${g.key}`" class="px-3 pb-1.5 pt-2.5 text-[13px] text-ink-2">{{ g.label }}, {{ g.list.length }}</h2>
        <ul>
          <li v-for="s in g.list" :key="s.loc.location_id" class="flex flex-col gap-2 border-t border-rule px-3 py-2.5 sm:flex-row sm:items-center sm:gap-4">
            <button
              type="button"
              class="min-w-0 flex-1 cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plan"
              @click="openSite(s.loc.location_id!)"
            >
              <span class="block text-[14px]">
                <span class="font-medium">{{ s.loc.name }}</span>
                <span class="ml-1.5 text-ink-2">{{ s.loc.parish }}<template v-if="s.loc.shift_depot">. Shift depot, {{ s.loc.shift_length || 8 }} hours</template></span>
              </span>
              <span class="block text-[13px]" :class="stateLine(s).tone">{{ stateLine(s).text }}</span>
              <span class="block text-[13px] text-ink-2">{{ contactLine(s.loc) }}</span>
            </button>
            <div class="flex flex-wrap gap-1 sm:w-80 sm:justify-end">
              <button
                v-for="a in tilesOf(s)" :key="a.asset_id" type="button"
                class="flex h-6 w-8 cursor-pointer items-center justify-center rounded-[3px] font-display text-[12px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plan"
                :class="assetTileClass[a.status as string]"
                :aria-label="`${name(a)}, ${assetStatusLabel[a.status as string]}`" :title="`${name(a)}, ${assetStatusLabel[a.status as string]}`"
                @click="openAsset(a.asset_id)"
              >{{ labels[a.asset_id] }}</button>
            </div>
          </li>
        </ul>
      </section>
      <p v-if="!groups.length" class="px-3 py-8 text-center text-sm text-ink-2">
        {{ search ? "No sites match. Try another name, parish or supervisor." : "No sites yet. Add the depots and redemption centres you run." }}
      </p>
    </div>

    <LocationModal v-if="siteMounted" v-model:open="showSite" :location-id="siteId" @saved="onChanged" @deleted="onChanged" @open-asset="openAsset" />
    <AssetModal v-if="assetMounted" v-model:open="showAsset" :asset-id="assetId" @saved="onChanged" @deleted="onChanged" />
  </div>
</template>
