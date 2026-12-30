<script setup lang="ts">
import type { Issue, WorkOrder } from "~/types"

/**
 * One record for a reported issue: pass an id to open it, or null to report a new one.
 * The decision (make a work order, or dismiss) sits at the top; details are below.
 * "Make work order" is handed back to the page, which opens the work order record.
 */
const props = defineProps<{ issueId: number | null; assetId?: string }>()
const open = defineModel<boolean>("open", { default: false })
const emit = defineEmits<{
  saved: [i: Issue]
  deleted: [id: number]
  makeWorkOrder: [i: Issue]
  openWorkOrder: [id: number]
}>()

const { isAdmin, user } = useAuth()
const { getOne, create, update, remove, getAll } = useIssues()
const { getAll: getAssets } = useAssets()
const { getAll: getUsers } = useUsers()
const { getAll: getLocations } = useLocations()
const { getAll: getWorkOrders } = useWorkOrders()

const [{ data: assets }, { data: users }, { data: locations }, { data: workOrders }, { data: allIssues }] = await Promise.all([
  useAsyncData("assets", () => getAssets()),
  useAsyncData("users-select", () => getUsers()),
  useAsyncData("locations-select", () => getLocations()),
  useAsyncData("work-orders", () => getWorkOrders().catch(() => [] as WorkOrder[])),
  useAsyncData("issues", () => getAll()),
])

// ── Lookups ────────────────────────────────────────────────────
const assetById = computed(() => new Map((assets.value ?? []).map((a) => [a.asset_id, a])))
const siteName = computed(() => new Map((locations.value ?? []).map((l) => [l.location_id, l.name])))
const userName = computed(() => new Map((users.value ?? []).map((u) => [u.id, `${u.firstname} ${u.lastname}`])))
const woById = computed(() => new Map((workOrders.value ?? []).map((w) => [w.work_order_id, w])))
const machine = (id?: string) => { const a = assetById.value.get(id ?? ""); return a ? a.alias || a.asset_id : id ?? "No machine" }

const assetOptions = computed(() =>
  [...(assets.value ?? [])]
    .filter((a) => !["retired", "disposed"].includes(a.status as string) || a.asset_id === form.value.asset_id)
    .sort((a, b) => (a.alias || a.asset_id).localeCompare(b.alias || b.asset_id, undefined, { numeric: true }))
    .map((a) => ({ label: a.alias ? `${a.alias} (${a.asset_id})` : a.asset_id, value: a.asset_id })))
const userOptions = computed(() =>
  [{ label: "Not recorded", value: null as number | null }, ...(users.value ?? []).map((u) => ({ label: `${u.firstname} ${u.lastname}`, value: u.id ?? null }))])
const severities = ["low", "medium", "high", "critical"] as const

// ── State ──────────────────────────────────────────────────────
const currentId = ref<number | null>(null)
const isCreate = computed(() => currentId.value == null)
const form = ref<Partial<Issue>>({})
const original = ref<Partial<Issue>>({})
const loading = ref(false)
const loadError = ref<string | null>(null)
const saving = ref(false)
const error = ref<string | null>(null)
const triedSave = ref(false)
const confirmingDelete = ref(false)
const deleting = ref(false)

const nowLocal = () => {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}
// The reported time edits as a local date and time (YYYY-MM-DDTHH:mm)
const reportedAt = computed({
  get: () => (form.value.reported_at ?? "").slice(0, 16),
  set: (v: string) => { form.value.reported_at = v || undefined },
})

async function load(id: number) {
  loading.value = true
  loadError.value = null
  try {
    const i = await getOne(id)
    form.value = { ...i }
    original.value = { ...i }
  } catch {
    loadError.value = "This issue couldn't be loaded."
  } finally { loading.value = false }
}

watch([open, () => props.issueId], ([isOpen, id]) => {
  if (!isOpen) return
  error.value = null
  triedSave.value = false
  confirmingDelete.value = false
  currentId.value = id ?? null
  if (id == null) {
    form.value = { severity: "medium", status: "open", reported_at: nowLocal(), reported_by: user.value?.user_id, asset_id: props.assetId }
    original.value = { ...form.value }
    loading.value = false
  } else {
    load(id)
  }
}, { immediate: true })

// ── Header ─────────────────────────────────────────────────────
const o = computed(() => original.value as Issue)
const title = computed(() => isCreate.value ? "Report an issue" : (o.value.description ?? "").split("\n")[0] || `Issue ${currentId.value}`)
const subtitle = computed(() => {
  const a = assetById.value.get(o.value.asset_id ?? "")
  const where = a ? [a.alias || a.asset_id, a.location_id != null ? siteName.value.get(a.location_id) : null].filter(Boolean).join(", ") : "No machine"
  const who = o.value.reported_by ? userName.value.get(o.value.reported_by) : null
  const whenText = o.value.reported_at ? woShortDate(o.value.reported_at, true) : null
  return [where, [who ? `Reported by ${who}` : "Reported", whenText ? `on ${whenText}` : null].filter(Boolean).join(" ")].join(". ")
})
const linkedWo = computed(() => o.value.work_order_id ? woById.value.get(o.value.work_order_id) : undefined)
const stateLine = computed<{ text: string; tone: string } | null>(() => {
  if (isCreate.value) return null
  const i = o.value
  if (i.status === "converted") {
    const w = linkedWo.value
    return { text: i.work_order_id ? `Work order ${i.work_order_id} made${w ? `, now ${(woStatusLabel[w.status] ?? w.status).toLowerCase()}` : ""}.` : "Marked as a work order, but none is linked.", tone: i.work_order_id ? "text-ink-2" : "text-attn-ink" }
  }
  if (i.status === "dismissed") return { text: "Dismissed. Reopen it if it comes back.", tone: "text-ink-2" }
  const age = issueAgeDays(i)
  const stale = age >= ISSUE_STALE_DAYS
  return { text: `${issueStatusLabel[i.status]}, waiting ${age === 0 ? "since today" : woSpan(age)} for a decision.`, tone: stale ? "text-attn-ink" : "text-ink-2" }
})
const needsDecision = computed(() => !isCreate.value && issueNeedsDecision(o.value))

// Other open issues on the same machine, so repeats get noticed
const sameMachine = computed(() => {
  const id = form.value.asset_id
  if (!id) return []
  return (allIssues.value ?? []).filter((i) => i.asset_id === id && i.id !== currentId.value && issueNeedsDecision(i))
    .sort((a, b) => (b.reported_at ?? "").localeCompare(a.reported_at ?? ""))
})

// ── Saving ─────────────────────────────────────────────────────
const descriptionMissing = computed(() => !(form.value.description ?? "").trim())
const dirty = computed(() => JSON.stringify(form.value) !== JSON.stringify(original.value))

async function persist(patch: Partial<Issue> = {}): Promise<Issue | null> {
  triedSave.value = true
  if (descriptionMissing.value) { error.value = "Say what's wrong before saving."; return null }
  saving.value = true
  error.value = null
  try {
    const body = { ...form.value, ...patch } as Issue
    const saved = isCreate.value ? await create(body) : await update(currentId.value!, body)
    form.value = { ...saved }
    original.value = { ...saved }
    currentId.value = saved.id ?? null
    emit("saved", saved)
    return saved
  } catch (e: unknown) {
    const err = e as { data?: { detail?: unknown }; statusCode?: number }
    error.value = err.statusCode === 401 || err.statusCode === 403
      ? "You don't have permission to change issues."
      : "The issue couldn't be saved. Check the details and try again."
    return null
  } finally { saving.value = false }
}

const attachments = ref<{ sendWaiting: (id: number) => Promise<boolean> } | null>(null)
const sending = ref(false)
async function saveAndClose() {
  if (!isCreate.value && !dirty.value) { open.value = false; return }
  const result = await persist()
  if (!result) return
  sending.value = true
  // If a file couldn't be added, stay open so its message can be read
  const sent = await attachments.value?.sendWaiting(result.id!).finally(() => { sending.value = false })
  if (sent !== false) open.value = false
}
async function setStatus(status: Issue["status"]) {
  await persist({ status })
}
async function makeWorkOrder() {
  // Save any edits first so the work order starts from the latest description
  const saved = dirty.value ? await persist() : (original.value as Issue)
  if (!saved) return
  emit("makeWorkOrder", saved)
  open.value = false
}
function openWo() {
  if (!o.value.work_order_id) return
  emit("openWorkOrder", o.value.work_order_id)
  open.value = false
}
async function confirmDelete() {
  if (!currentId.value) return
  deleting.value = true
  try {
    await remove(currentId.value)
    emit("deleted", currentId.value)
    open.value = false
  } catch {
    error.value = "The issue couldn't be deleted. Try again."
    confirmingDelete.value = false
  } finally { deleting.value = false }
}

const segBase = "cursor-pointer border-l border-rule px-3 py-1.5 text-sm transition-colors first:border-l-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan"
const segOn = "bg-ink text-panel"
const segOff = "text-ink-2 hover:text-ink"
</script>

<template>
  <UModal v-model:open="open" :ui="{ content: 'max-w-2xl' }">
    <template #content>
      <div class="flex max-h-[90vh] w-full flex-col overflow-hidden rounded-lg bg-panel text-ink">

        <header class="shrink-0 border-b border-rule px-5 pb-3 pt-4">
          <div class="flex items-start gap-3">
            <span
              v-if="!isCreate && o.severity"
              class="mt-2 h-3.5 w-3.5 shrink-0 rounded-[3px]"
              :class="issueSeverityTile[o.severity]"
              :aria-label="`${issueSeverityLabel[o.severity]} severity`"
              role="img"
            />
            <div class="min-w-0 flex-1">
              <h2 class="font-display text-[1.375rem] font-semibold leading-tight">{{ title }}</h2>
              <template v-if="!isCreate && !loading && !loadError">
                <p class="mt-0.5 text-[13px] text-ink-2">{{ subtitle }}</p>
                <p v-if="stateLine" class="mt-1 text-sm" :class="stateLine.tone">{{ stateLine.text }}</p>
              </template>
              <p v-else-if="isCreate" class="mt-0.5 text-[13px] text-ink-2">Say what you saw. Someone will decide whether it needs a work order.</p>
            </div>
            <UButton variant="ghost" color="neutral" size="sm" icon="i-heroicons-x-mark" aria-label="Close" class="shrink-0" @click="open = false" />
          </div>

          <!-- The decision -->
          <div v-if="!loading && !loadError && !isCreate" class="mt-3 flex flex-wrap gap-2">
            <template v-if="needsDecision">
              <UButton :disabled="saving" @click="makeWorkOrder">Make work order</UButton>
              <UButton variant="outline" color="neutral" :loading="saving" @click="setStatus('dismissed')">Dismiss</UButton>
              <UButton v-if="o.status === 'open'" variant="ghost" color="neutral" :loading="saving" @click="setStatus('in_review')">Mark in review</UButton>
              <UButton v-else variant="ghost" color="neutral" :loading="saving" @click="setStatus('open')">Back to open</UButton>
            </template>
            <UButton v-else-if="o.status === 'converted' && o.work_order_id" variant="outline" color="neutral" @click="openWo">Open work order {{ o.work_order_id }}</UButton>
            <UButton v-else-if="o.status === 'dismissed'" variant="outline" color="neutral" :loading="saving" @click="setStatus('open')">Reopen</UButton>
          </div>
        </header>

        <div v-if="loading" class="flex min-h-48 flex-1 items-center justify-center text-sm text-ink-2">Loading issue…</div>
        <div v-else-if="loadError" class="flex min-h-48 flex-1 flex-col items-center justify-center gap-2 px-6 text-center text-sm">
          <p>{{ loadError }}</p>
          <UButton variant="outline" color="neutral" size="sm" @click="load(currentId!)">Try again</UButton>
        </div>

        <template v-else>
          <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <div class="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
              <UFormField label="What's wrong" required class="sm:col-span-2" :error="triedSave && descriptionMissing ? 'Required' : undefined">
                <UTextarea v-model="form.description" :rows="3" autoresize placeholder="Hydraulic oil leaking from the bucket tilt cylinders" class="w-full" />
              </UFormField>
              <UFormField label="Machine">
                <USelectMenu v-model="form.asset_id" :items="assetOptions" value-key="value" placeholder="Search machines" class="w-full" />
              </UFormField>
              <UFormField label="How serious">
                <div class="inline-flex overflow-hidden rounded-[4px] border border-rule" role="radiogroup" aria-label="Severity">
                  <button
                    v-for="s in severities" :key="s" type="button" role="radio" :aria-checked="form.severity === s"
                    :class="[segBase, form.severity === s ? segOn : segOff]"
                    @click="form.severity = s"
                  >{{ issueSeverityLabel[s] }}</button>
                </div>
              </UFormField>
              <UFormField label="Reported by">
                <USelect v-model="form.reported_by" :items="userOptions" class="w-full" />
              </UFormField>
              <UFormField label="Reported at">
                <UInput v-model="reportedAt" type="datetime-local" class="w-full" />
              </UFormField>
            </div>

            <section class="mt-5 border-t border-rule pt-3" aria-labelledby="iss-files-heading">
              <h3 id="iss-files-heading" class="mb-2 text-[13px] text-ink-2">Photos and files</h3>
              <Attachments :id="currentId" ref="attachments" owner="issue_id" />
            </section>

            <section v-if="sameMachine.length" class="mt-5 border-t border-rule pt-3" aria-labelledby="iss-same-heading">
              <h3 id="iss-same-heading" class="text-[13px] text-ink-2">Also waiting on {{ machine(form.asset_id) }}</h3>
              <ul class="mt-1 text-sm">
                <li v-for="i in sameMachine" :key="i.id" class="flex items-baseline gap-2 border-b border-rule py-1.5 last:border-b-0">
                  <span class="h-2.5 w-2.5 shrink-0 rounded-[2px]" :class="issueSeverityTile[i.severity]" aria-hidden="true" />
                  <span class="min-w-0 flex-1 truncate">{{ i.description }}</span>
                  <span class="shrink-0 text-[13px] text-ink-2">{{ issueAgeText(i) }}</span>
                </li>
              </ul>
            </section>

            <p v-if="error" class="mt-4 rounded-[4px] bg-down/10 px-3 py-2 text-sm text-down" role="alert">{{ error }}</p>
          </div>

          <footer v-if="confirmingDelete" class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-rule bg-down/10 px-5 py-3">
            <p class="text-sm">Delete this issue and its photos? They can't be recovered. Dismissing keeps a record.</p>
            <div class="flex gap-2">
              <UButton variant="ghost" color="neutral" @click="confirmingDelete = false">Keep it</UButton>
              <UButton color="error" :loading="deleting" @click="confirmDelete">Delete issue</UButton>
            </div>
          </footer>
          <footer v-else class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-rule px-5 py-3">
            <UButton v-if="!isCreate && isAdmin" variant="ghost" color="error" @click="confirmingDelete = true">Delete</UButton>
            <span v-else />
            <div class="flex gap-2">
              <UButton variant="ghost" color="neutral" @click="open = false">Cancel</UButton>
              <UButton v-if="isCreate" :loading="saving || sending" @click="saveAndClose">Report issue</UButton>
              <UButton v-else :variant="dirty ? 'solid' : 'outline'" :color="dirty ? 'primary' : 'neutral'" :loading="saving || sending" @click="saveAndClose">{{ dirty ? "Save changes" : "Done" }}</UButton>
            </div>
          </footer>
        </template>
      </div>
    </template>
  </UModal>
</template>
