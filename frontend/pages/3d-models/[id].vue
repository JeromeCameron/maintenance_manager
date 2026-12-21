<script setup lang="ts">
/** A 3D model for simulation and troubleshooting, shown inside the app with the machine or site it was opened for.
 *  The model and this page talk through messages (public/3d/embed.js): the page sends the machine, its open
 *  downtime and the stock levels; the model asks the page to raise a work order or open a part. */
import type { Downtime, Issue, WorkOrder } from "~/types"

const route = useRoute()
const router = useRouter()
const { getAll: getAssets } = useAssets()
const { getAll: getLocations } = useLocations()
const { getByAsset: getDowntimeByAsset, getCauses } = useDowntime()
const { getParts, getStockLevels } = useInventory()
const { getByAsset: getIssuesByAsset } = useIssues()

const model = computed(() => model3dById(String(route.params.id)))
if (!model.value) throw createError({ statusCode: 404, statusMessage: "There's no 3D model with that name." })

const [{ data: assets }, { data: locations }, { data: parts }, { data: levels }, { data: causes }] = await Promise.all([
  useAsyncData("assets", () => getAssets()),
  useAsyncData("locations-select", () => getLocations()),
  useAsyncData("parts", () => getParts()),
  useAsyncData("stock-levels", () => getStockLevels()),
  useAsyncData("downtime-causes", () => getCauses()),
])
const asset = computed(() => (assets.value ?? []).find((a) => a.asset_id === route.query.asset))

// The machines this model covers, so it can be opened for a particular one
const covered = computed(() => (assets.value ?? [])
  .filter((a) => model3dForAsset(a)?.id === model.value!.id && !["retired", "disposed"].includes(String(a.status)))
  .sort((a, b) => (a.alias || a.asset_id).localeCompare(b.alias || b.asset_id)))
// The machine the model stands for: the one asked for, or the only one it covers (the Naggo Head conveyor)
const machine = computed(() => asset.value ?? (covered.value.length === 1 ? covered.value[0] : undefined))
const machineName = computed(() => machine.value ? machine.value.alias || machine.value.asset_id : "")
const site = computed(() => (locations.value ?? []).find((l) => l.location_id === Number(route.query.site ?? machine.value?.location_id)))
const siteName = (id?: number | null) => (locations.value ?? []).find((l) => l.location_id === id)?.name

// Is the machine down right now, and what has been reported about it?
const downtimes = ref<Downtime[]>([])
const issues = ref<Issue[]>([])
async function loadMachine(id?: string) {
  issueParts.value = {}
  ;[downtimes.value, issues.value] = id
    ? await Promise.all([getDowntimeByAsset(id).catch(() => []), getIssuesByAsset(id).catch(() => [])])
    : [[], []]
  postContext()
}
watch(() => machine.value?.asset_id, (id) => loadMachine(id))

// Open issues, worst first; the model says which part each one is about when it can tell
const openIssues = computed(() => issues.value
  .filter(issueNeedsDecision)
  .sort((a, b) => (ISSUE_SEVERITY_RANK[a.severity] ?? 9) - (ISSUE_SEVERITY_RANK[b.severity] ?? 9) || String(b.reported_at ?? "").localeCompare(String(a.reported_at ?? ""))))
const issueParts = ref<Record<number, string>>({})
const issueMeta = (i: Issue) => [
  `${issueSeverityLabel[i.severity] ?? i.severity}${i.status === "in_review" ? ", in review" : ""}`,
  `reported ${issueAgeText(i)}`,
].join(", ")
const showIssuePart = (i: Issue) => frame.value?.contentWindow?.postMessage({ mm: true, type: "show-part", issueId: i.id }, location.origin)
const openDowntime = computed(() => downtimes.value
  .filter((d) => !d.end_date)
  .sort((a, b) => String(b.start_date ?? "").localeCompare(String(a.start_date ?? "")))[0])
const downLine = computed(() => {
  const d = openDowntime.value
  if (!d) return ""
  const what = (d.details || (causes.value ?? []).find((c) => c.cause_id === d.cause_id)?.name || "").trim()
  const since = d.start_date ? ` since ${woShortDate(d.start_date)}` : ""
  return `${machineName.value} has been down${since}${what ? `: ${what.charAt(0).toLowerCase()}${what.slice(1).replace(/\.$/, "")}` : ""}. The model opens on Troubleshoot.`
})

const subline = computed(() => {
  if (asset.value) return `Opened for ${machineName.value}${site.value ? ` at ${site.value.name}` : ""}. ${model.value!.about}`
  if (route.query.site && site.value) return `Opened for ${site.value.name}. ${model.value!.about}`
  return `${model.value!.about} Covers ${covered.value.length} ${covered.value.length === 1 ? "machine" : "machines"}.`
})

const frame = ref<HTMLIFrameElement | null>(null)
const fullScreen = () => frame.value?.requestFullscreen?.()

function postContext() {
  const win = frame.value?.contentWindow
  if (!win) return
  const d = openDowntime.value
  const msg = {
    mm: true,
    type: "context",
    model: model.value!.title,
    asset: machine.value ? { id: machine.value.asset_id, name: machineName.value } : null,
    siteId: site.value?.location_id ?? null,
    issues: openIssues.value.map((i) => ({ id: i.id, description: i.description })),
    downtime: d ? { details: d.details ?? "", component: d.component_affected ?? "", cause: (causes.value ?? []).find((c) => c.cause_id === d.cause_id)?.name ?? "" } : null,
    stock: (parts.value ?? []).filter((p) => p.is_active !== false).map((p) => ({
      no: p.part_no,
      name: p.part_name,
      min: p.min_level ?? 0,
      levels: (levels.value ?? []).filter((l) => l.part_no === p.part_no)
        .map((l) => ({ siteId: l.location_id ?? null, site: siteName(l.location_id) ?? "no site", qty: l.quantity })),
    })),
  }
  // Plain data only: reactive objects can't be posted
  win.postMessage(JSON.parse(JSON.stringify(msg)), location.origin)
}

// A work order raised from the model's Troubleshoot checklist
const woOpen = ref(false)
const woMounted = ref(false)
const woPrefill = ref<Partial<WorkOrder>>()
let woFor = ""
function raiseWorkOrder(description: string, notes: string) {
  woFor = description
  woPrefill.value = { asset_id: machine.value?.asset_id, description, notes, priority: "High", typ: "corrective", planned: false }
  woMounted.value = true
  woOpen.value = true
}
function onWoSaved(wo: WorkOrder) {
  if (!woFor || !wo.work_order_id) return
  frame.value?.contentWindow?.postMessage({ mm: true, type: "wo-raised", description: woFor, id: wo.work_order_id }, location.origin)
}

function onMessage(e: MessageEvent) {
  if (e.origin !== location.origin || e.source !== frame.value?.contentWindow || !e.data?.mm) return
  const m = e.data
  if (m.type === "ready") postContext()
  else if (m.type === "issue-parts") issueParts.value = m.parts ?? {}
  else if (m.type === "raise-wo") raiseWorkOrder(String(m.description ?? ""), String(m.notes ?? ""))
  else if (m.type === "open" && typeof m.path === "string" && m.path.startsWith("/") && !m.path.startsWith("//")) navigateTo(m.path)
}
onMounted(() => {
  window.addEventListener("message", onMessage)
  // The model can finish loading before this page is ready to listen, so send now as well
  postContext()
  if (machine.value) loadMachine(machine.value.asset_id)
})
onBeforeUnmount(() => window.removeEventListener("message", onMessage))

function goBack() {
  if (window.history.state?.back) router.back()
  else navigateTo(asset.value ? `/assets?open=${encodeURIComponent(asset.value.asset_id)}` : "/assets")
}
useHead({ title: () => `${model.value?.title} 3D model | Maintenance Manager` })
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col text-ink">
    <div class="mb-3 flex flex-wrap items-end justify-between gap-3">
      <div class="min-w-0 max-w-3xl">
        <button type="button" class="mb-1 cursor-pointer text-sm text-plan hover:underline" @click="goBack">Back</button>
        <h1 class="font-display text-2xl font-semibold leading-tight sm:text-[1.75rem]">{{ model!.title }}, 3D model</h1>
        <p class="mt-0.5 text-sm text-ink-2">{{ subline }}</p>
        <p v-if="downLine" class="mt-1 text-sm font-medium text-down">{{ downLine }}</p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <USelect
          v-if="covered.length > 1"
          :model-value="asset?.asset_id ?? 'any'"
          :items="[{ label: 'Any machine', value: 'any' }, ...covered.map((a) => ({ label: `${a.alias || a.asset_id}, ${siteName(a.location_id) ?? ''}`, value: a.asset_id }))]"
          class="w-56"
          aria-label="Machine"
          @update:model-value="(v: string) => router.replace({ query: v !== 'any' ? { asset: v } : {} })"
        />
        <UButton variant="outline" color="neutral" icon="i-heroicons-arrows-pointing-out" @click="fullScreen">Full screen</UButton>
        <UButton :to="model!.file" target="_blank" variant="ghost" color="neutral" icon="i-heroicons-arrow-top-right-on-square">New tab</UButton>
      </div>
    </div>
    <!-- Open issues on this machine -->
    <section v-if="openIssues.length" class="mb-3 rounded-md bg-panel px-4 py-3" aria-labelledby="model-issues">
      <div class="flex items-baseline justify-between gap-3">
        <h2 id="model-issues" class="font-display text-lg font-semibold">
          {{ openIssues.length === 1 ? "1 open issue" : `${openIssues.length} open issues` }} on {{ machineName }}
        </h2>
        <NuxtLink to="/issues" class="shrink-0 text-sm text-plan hover:underline">All issues</NuxtLink>
      </div>
      <ul class="mt-1.5 divide-y divide-rule">
        <li v-for="i in openIssues" :key="i.id" class="flex flex-wrap items-start gap-x-3 gap-y-1.5 py-2">
          <span class="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-[2px]" :class="issueSeverityTile[i.severity]" aria-hidden="true" />
          <NuxtLink :to="`/issues?open=${i.id}`" class="min-w-0 flex-1 basis-[calc(100%-1.5rem)] text-sm hover:underline sm:basis-0">
            <span class="text-ink">{{ i.description.trim().replace(/\.$/, "") }}</span>
            <span class="text-ink-2">. {{ issueMeta(i) }}</span>
          </NuxtLink>
          <UButton
            v-if="i.id && issueParts[i.id]" size="xs" variant="outline" color="neutral" icon="i-heroicons-cube-transparent" class="ml-[1.375rem] sm:ml-0"
            :aria-label="`Show ${issueParts[i.id]} on the model`" @click="showIssuePart(i)"
          >Show {{ issueParts[i.id].charAt(0).toLowerCase() + issueParts[i.id].slice(1) }}</UButton>
        </li>
      </ul>
    </section>

    <!-- The model follows the app's light or dark mode itself (public/3d/embed.js) -->
    <iframe
      ref="frame"
      :src="model!.file"
      :title="`${model!.title} 3D model`"
      allow="fullscreen"
      class="block h-[calc(100dvh-12rem)] min-h-[520px] w-full rounded-md border-0 bg-ground"
      @load="postContext"
    />
    <WorkOrderModal v-if="woMounted" v-model:open="woOpen" :work-order-id="null" :prefill="woPrefill" @saved="onWoSaved" />
  </div>
</template>
