<script setup lang="ts">
import type { Issue, WorkOrder } from "~/types"

const route = useRoute()
const router = useRouter()
const { getAll, update } = useIssues()
const { getAll: getAssets } = useAssets()
const { getAll: getUsers } = useUsers()
const { getAll: getLocations } = useLocations()
const { getAll: getWorkOrders } = useWorkOrders()

const { data: issues, refresh } = await useAsyncData("issues", () => getAll())
const [{ data: assets }, { data: users }, { data: locations }, { data: workOrders, refresh: refreshWos }] = await Promise.all([
  useAsyncData("assets", () => getAssets()),
  useAsyncData("users-select", () => getUsers()),
  useAsyncData("locations-select", () => getLocations()),
  useAsyncData("work-orders", () => getWorkOrders().catch(() => [] as WorkOrder[])),
])

// ── Lookups ────────────────────────────────────────────────────
const assetById = computed(() => new Map((assets.value ?? []).map((a) => [a.asset_id, a])))
const siteName = computed(() => new Map((locations.value ?? []).map((l) => [l.location_id, l.name])))
const userName = computed(() => new Map((users.value ?? []).map((u) => [u.id, `${u.firstname} ${u.lastname}`])))
const woById = computed(() => new Map((workOrders.value ?? []).map((w) => [w.work_order_id, w])))
const machine = (id?: string) => { const a = assetById.value.get(id ?? ""); return a ? a.alias || a.asset_id : id || "No machine" }
const site = (id?: string) => { const a = assetById.value.get(id ?? ""); return a?.location_id != null ? siteName.value.get(a.location_id) : undefined }
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)
const firstLine = (s?: string) => (s ?? "").split("\n")[0].trim()

// ── Filters ────────────────────────────────────────────────────
const search = ref("")
const siteFilter = ref<number | null>(null)
const siteOptions = computed(() => [
  { label: "All sites", value: null as number | null },
  ...(locations.value ?? []).map((l) => ({ label: l.name, value: l.location_id ?? null })),
])
const matches = (i: Issue) => {
  const q = search.value.trim().toLowerCase()
  const a = assetById.value.get(i.asset_id ?? "")
  if (siteFilter.value != null && a?.location_id !== siteFilter.value) return false
  if (!q) return true
  return [i.description, i.asset_id, a?.alias, site(i.asset_id), i.reported_by ? userName.value.get(i.reported_by) : ""]
    .some((s) => (s ?? "").toLowerCase().includes(q))
}
const filtering = computed(() => !!search.value.trim() || siteFilter.value != null)
function clearFilters() { search.value = ""; siteFilter.value = null }

// ── Groups ─────────────────────────────────────────────────────
const bySeverityThenAge = (a: Issue, b: Issue) =>
  (ISSUE_SEVERITY_RANK[a.severity] ?? 9) - (ISSUE_SEVERITY_RANK[b.severity] ?? 9) || issueAgeDays(b) - issueAgeDays(a)
const newestFirst = (a: Issue, b: Issue) => (b.reported_at ?? "").localeCompare(a.reported_at ?? "")

const waitingAll = computed(() => (issues.value ?? []).filter(issueNeedsDecision).sort(bySeverityThenAge))
const waiting = computed(() => waitingAll.value.filter(matches))
const converted = computed(() => (issues.value ?? []).filter((i) => i.status === "converted" && matches(i)).sort(newestFirst))
const dismissed = computed(() => (issues.value ?? []).filter((i) => i.status === "dismissed" && matches(i)).sort(newestFirst))
const showConverted = ref(false)
const showDismissed = ref(false)

// ── Headline ───────────────────────────────────────────────────
const headline = computed(() => {
  const n = waitingAll.value.length
  if (!n) return "No issues are waiting for a decision."
  const serious = waitingAll.value.filter((i) => i.severity === "high" || i.severity === "critical")
  const lead = `${n} ${plural(n, "issue needs", "issues need")} a decision.`
  if (!serious.length) return lead
  const crit = serious.some((i) => i.severity === "critical")
  const kind = crit ? "high or critical" : "high"
  if (serious.length > 2) return `${lead} ${serious.length} are ${kind}.`
  const names = [...new Set(serious.map((i) => machine(i.asset_id)))]
  return `${lead} ${serious.length === 1 ? `1 is ${kind}` : `2 are ${kind}`}, on ${names.join(" and ")}.`
})
const subline = computed(() => {
  const list = waitingAll.value
  if (!list.length) return "Report an issue when you see something that needs fixing."
  const oldest = Math.max(...list.map(issueAgeDays))
  const stale = list.filter((i) => issueAgeDays(i) >= ISSUE_STALE_DAYS).length
  const parts = [`The oldest has waited ${woSpan(oldest)}`]
  if (stale > 1) parts.push(`${stale} have waited over a month`)
  return `${parts.join(", and ")}. Make a work order or dismiss each one.`
})

function meta(i: Issue) {
  const where = [machine(i.asset_id), site(i.asset_id)].filter(Boolean).join(", ")
  const who = i.reported_by ? userName.value.get(i.reported_by) : null
  return { where, kind: `${issueSeverityLabel[i.severity]}, ${issueStatusLabel[i.status].toLowerCase()}`, who }
}
function woLine(i: Issue) {
  if (!i.work_order_id) return { text: "No work order linked", tone: "text-attn-ink" }
  const w = woById.value.get(i.work_order_id)
  return { text: `WO ${i.work_order_id}${w ? `, ${(woStatusLabel[w.status] ?? w.status).toLowerCase()}` : ""}`, tone: "text-ink-2" }
}

// ── Records ────────────────────────────────────────────────────
const showIssue = ref(false)
const issueId = ref<number | null>(null)
function openIssue(id: number | null) { issueId.value = id; showIssue.value = true }

const showWo = ref(false)
const woId = ref<number | null>(null)
const woPrefill = ref<Partial<WorkOrder> | undefined>()
const linkingIssue = ref<Issue | null>(null)
function openWo(id: number) { woPrefill.value = undefined; linkingIssue.value = null; woId.value = id; showWo.value = true }

/** Opens a new work order filled from the issue; once it's saved, the issue is linked to it. */
function makeWorkOrder(i: Issue) {
  linkingIssue.value = i
  woId.value = null
  woPrefill.value = {
    asset_id: i.asset_id,
    description: firstLine(i.description),
    notes: i.description.includes("\n") ? i.description : undefined,
    priority: i.severity === "critical" || i.severity === "high" ? "High" : i.severity === "medium" ? "Medium" : "Low",
    typ: "corrective",
    planned: false,
  }
  showWo.value = true
}
async function onWoSaved(w: WorkOrder) {
  const i = linkingIssue.value
  linkingIssue.value = null
  if (i?.id && w.work_order_id) {
    try { await update(i.id, { ...i, status: "converted", work_order_id: w.work_order_id }) }
    catch { actionError.value = `Work order ${w.work_order_id} was made, but the issue couldn't be linked to it. Open the issue and try again.` }
  }
  await Promise.all([refresh(), refreshWos()])
}

// ── Quick dismiss, with undo ───────────────────────────────────
const lastDismissed = ref<Issue | null>(null)
const actionError = ref<string | null>(null)
const busyId = ref<number | null>(null)
async function dismiss(i: Issue) {
  busyId.value = i.id ?? null
  actionError.value = null
  try {
    await update(i.id!, { ...i, status: "dismissed" })
    lastDismissed.value = i
    await refresh()
  } catch {
    actionError.value = "The issue couldn't be dismissed. Try again."
  } finally { busyId.value = null }
}
async function undoDismiss() {
  const i = lastDismissed.value
  if (!i?.id) return
  lastDismissed.value = null
  try { await update(i.id, { ...i }); await refresh() }
  catch { actionError.value = "The issue couldn't be restored. Open it from Dismissed and reopen it." }
}

async function onIssueSaved() { await refresh() }

// /issues?open=12 opens that issue; /issues?new=1 starts a report.
onMounted(() => {
  const id = Number(route.query.open)
  if (id) openIssue(id)
  else if (route.query.new) openIssue(null)
  if (route.query.open || route.query.new) router.replace({ query: { ...route.query, open: undefined, new: undefined } })
})
</script>

<template>
  <div class="mx-auto w-full max-w-5xl text-ink">

    <!-- Headline -->
    <div class="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div class="max-w-3xl">
        <h1 class="font-display text-2xl font-semibold leading-tight sm:text-[1.75rem]">{{ headline }}</h1>
        <p class="mt-0.5 text-sm text-ink-2">{{ subline }}</p>
      </div>
      <UButton icon="i-heroicons-plus" @click="openIssue(null)">Report an issue</UButton>
    </div>

    <div class="mb-3 grid grid-cols-1 gap-2 sm:flex">
      <UInput v-model="search" placeholder="Search what was reported, the machine or who reported it" leading-icon="i-heroicons-magnifying-glass" aria-label="Search issues" class="sm:min-w-64 sm:flex-1" />
      <USelect v-model="siteFilter" :items="siteOptions" aria-label="Site" class="sm:w-44" />
    </div>

    <p v-if="lastDismissed" class="mb-3 flex flex-wrap items-center gap-x-3 rounded-[4px] bg-panel px-3 py-2 text-sm" role="status">
      <span>Dismissed “{{ firstLine(lastDismissed.description) }}”.</span>
      <button type="button" class="cursor-pointer text-plan hover:underline" @click="undoDismiss">Undo</button>
    </p>
    <p v-if="actionError" class="mb-3 rounded-[4px] bg-down/10 px-3 py-2 text-sm text-down" role="alert">{{ actionError }}</p>

    <div class="rounded-md bg-panel">
      <!-- Needs a decision -->
      <section aria-labelledby="iss-waiting">
        <h2 id="iss-waiting" class="px-3 pb-1.5 pt-2.5 text-[13px] text-ink-2">Needs a decision<span v-if="waiting.length">, {{ waiting.length }}</span></h2>
        <ul v-if="waiting.length">
          <li v-for="i in waiting" :key="i.id" class="flex flex-col gap-2 border-t border-rule px-3 py-2.5 sm:flex-row sm:items-center sm:gap-3">
            <button
              type="button"
              class="flex min-w-0 flex-1 cursor-pointer items-start gap-3 rounded-[3px] text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plan"
              @click="openIssue(i.id!)"
            >
              <span class="mt-1.5 h-3 w-3 shrink-0 rounded-[2px]" :class="issueSeverityTile[i.severity]" :aria-label="`${issueSeverityLabel[i.severity]} severity`" role="img" />
              <span class="min-w-0">
                <span class="line-clamp-2 text-[14px] font-medium">{{ firstLine(i.description) }}</span>
                <span class="block text-[13px] text-ink-2">
                  {{ meta(i).where }}. {{ meta(i).kind }}.
                  {{ meta(i).who ? `${meta(i).who}, ` : "" }}<span :class="issueAgeDays(i) >= ISSUE_STALE_DAYS ? 'text-attn-ink' : ''">{{ issueAgeText(i) }}</span>
                </span>
              </span>
            </button>
            <div class="flex shrink-0 gap-2 pl-6 sm:pl-0">
              <UButton size="sm" variant="outline" color="neutral" @click="makeWorkOrder(i)">Make work order</UButton>
              <UButton size="sm" variant="ghost" color="neutral" :loading="busyId === i.id" @click="dismiss(i)">Dismiss</UButton>
            </div>
          </li>
        </ul>
        <div v-else class="border-t border-rule px-4 py-8 text-center text-sm text-ink-2">
          <template v-if="filtering">
            Nothing waiting matches these filters.
            <button type="button" class="ml-1 cursor-pointer text-plan hover:underline" @click="clearFilters">Clear filters</button>
          </template>
          <template v-else>Nothing is waiting for a decision.</template>
        </div>
      </section>

      <!-- Turned into work orders -->
      <section class="border-t border-rule" aria-labelledby="iss-converted">
        <h2 id="iss-converted">
          <button
            type="button" :aria-expanded="showConverted"
            class="flex w-full cursor-pointer items-center justify-between px-3 py-2.5 text-left text-[13px] text-ink-2 hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan"
            @click="showConverted = !showConverted"
          >
            <span>Turned into work orders, {{ converted.length }}</span>
            <UIcon :name="showConverted ? 'i-heroicons-chevron-up' : 'i-heroicons-chevron-down'" class="h-4 w-4" aria-hidden="true" />
          </button>
        </h2>
        <ul v-if="showConverted">
          <li v-for="i in converted" :key="i.id" class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-t border-rule px-3 py-1.5 text-[13px]">
            <button type="button" class="min-w-0 cursor-pointer truncate text-left hover:underline" @click="openIssue(i.id!)">
              <span class="text-ink">{{ firstLine(i.description) }}</span><span class="text-ink-2">, {{ machine(i.asset_id) }}, {{ woShortDate(i.reported_at) }}</span>
            </button>
            <button v-if="i.work_order_id" type="button" class="cursor-pointer text-right text-plan hover:underline" @click="openWo(i.work_order_id)">{{ woLine(i).text }}</button>
            <span v-else class="text-right" :class="woLine(i).tone">{{ woLine(i).text }}</span>
          </li>
        </ul>
      </section>

      <!-- Dismissed -->
      <section class="border-t border-rule" aria-labelledby="iss-dismissed">
        <h2 id="iss-dismissed">
          <button
            type="button" :aria-expanded="showDismissed"
            class="flex w-full cursor-pointer items-center justify-between px-3 py-2.5 text-left text-[13px] text-ink-2 hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan"
            @click="showDismissed = !showDismissed"
          >
            <span>Dismissed, {{ dismissed.length }}</span>
            <UIcon :name="showDismissed ? 'i-heroicons-chevron-up' : 'i-heroicons-chevron-down'" class="h-4 w-4" aria-hidden="true" />
          </button>
        </h2>
        <ul v-if="showDismissed">
          <li v-for="i in dismissed" :key="i.id" class="border-t border-rule">
            <button type="button" class="w-full cursor-pointer truncate px-3 py-1.5 text-left text-[13px] text-ink-2 hover:bg-ground/60" @click="openIssue(i.id!)">
              <span class="text-ink">{{ firstLine(i.description) }}</span>, {{ machine(i.asset_id) }}, {{ woShortDate(i.reported_at) }}
            </button>
          </li>
        </ul>
      </section>
    </div>

    <IssueModal
      v-model:open="showIssue"
      :issue-id="issueId"
      @saved="onIssueSaved"
      @deleted="onIssueSaved"
      @make-work-order="makeWorkOrder"
      @open-work-order="openWo"
    />
    <WorkOrderModal v-model:open="showWo" :work-order-id="woId" :prefill="woPrefill" @saved="onWoSaved" @deleted="refreshWos()" />
  </div>
</template>
