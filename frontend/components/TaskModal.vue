<script setup lang="ts">
import type { Task, TaskPriority, TaskStatus, WorkOrder } from "~/types"

/**
 * One task: what, when, who, and what it's about. Pass an id to open it, or null to add one
 * (`prefill` sets fields, such as the machine it's about).
 */
const props = defineProps<{ taskId: number | null; prefill?: Partial<Task> }>()
const open = defineModel<boolean>("open", { default: false })
const emit = defineEmits<{ saved: [t: Task]; deleted: [id: number] }>()

const { user, isAdmin } = useAuth()
const { getOne, create, update, remove } = useTasks()
const { getAll: getUsers } = useUsers()
const { getAll: getAssets } = useAssets()
const { getAll: getWorkOrders } = useWorkOrders()
const { getAll: getInspections } = useInspections()
const { getAll: getDowntimes } = useDowntime()
const { getAll: getIssues } = useIssues()
const { getPOs, getInvoices } = useFinance()

const [{ data: users }, { data: assets }, { data: workOrders }, { data: inspections }, { data: downtimes }, { data: issues }, { data: pos }, { data: invoices }] = await Promise.all([
  useAsyncData("users-select", () => getUsers()),
  useAsyncData("assets", () => getAssets()),
  useAsyncData("work-orders", () => getWorkOrders().catch(() => [] as WorkOrder[])),
  useAsyncData("inspections", () => getInspections()),
  useAsyncData("downtimes", () => getDowntimes()),
  useAsyncData("issues", () => getIssues()),
  useAsyncData("pos", () => getPOs()),
  useAsyncData("invoices", () => getInvoices()),
])

// ── Lookups ────────────────────────────────────────────────────
const userName = computed(() => new Map((users.value ?? []).map((u) => [u.id, `${u.firstname} ${u.lastname}`])))
const assetById = computed(() => new Map((assets.value ?? []).map((a) => [a.asset_id, a])))
const machine = (id?: string) => { const a = assetById.value.get(id ?? ""); return a ? a.alias || a.asset_id : id ?? "" }
const short = (s?: string, n = 60) => (s && s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s ?? "")
const userOptions = computed(() => [{ label: "Nobody yet", value: null as number | null }, ...(users.value ?? [])
  .filter((u) => u.active !== false).map((u) => ({ label: `${u.firstname} ${u.lastname}`, value: u.id ?? null }))])

// ── What it's about: one picker over every kind of record ──────
type LinkKey = "asset_id" | "work_order_id" | "inspection_id" | "downtime_id" | "issue_id" | "po_no" | "invoice_id"
const kinds: { key: LinkKey; word: string }[] = [
  { key: "asset_id", word: "Machine" }, { key: "work_order_id", word: "Work order" }, { key: "downtime_id", word: "Downtime" },
  { key: "issue_id", word: "Issue" }, { key: "inspection_id", word: "Inspection" }, { key: "po_no", word: "PO" }, { key: "invoice_id", word: "Invoice" },
]
function linkLabel(key: LinkKey, v: string | number): string {
  switch (key) {
    case "asset_id": return machine(String(v))
    case "work_order_id": { const w = (workOrders.value ?? []).find((x) => x.work_order_id === v); return `WO ${v}${w?.description ? `, ${short(w.description)}` : ""}` }
    case "downtime_id": { const d = (downtimes.value ?? []).find((x) => x.downtime_id === v); return `Downtime ${v}${d ? `, ${machine(d.asset_id)} ${woShortDate(d.start_date ?? d.log_date, true)}` : ""}` }
    case "issue_id": { const i = (issues.value ?? []).find((x) => x.id === v); return `Issue ${v}${i ? `, ${short(i.description)}` : ""}` }
    case "inspection_id": { const i = (inspections.value ?? []).find((x) => x.id === v); return i ? `${i.inspection_no}, ${machine(i.asset_id)} ${woShortDate(i.inspection_date, true)}` : `Inspection ${v}` }
    case "po_no": { const p = (pos.value ?? []).find((x) => x.po_no === v); return `PO ${v}${p?.description ? `, ${short(p.description)}` : ""}` }
    case "invoice_id": { const i = (invoices.value ?? []).find((x) => x.id === v); return `Invoice ${i?.invoice_no ?? v}` }
  }
}
const linkItems = computed(() => {
  const f = form.value
  const items: { label: string; value: string }[] = []
  const add = (key: LinkKey, v: string | number | undefined) => { if (v != null && v !== "" && f[key] == null) items.push({ label: `${kinds.find((k) => k.key === key)!.word}: ${linkLabel(key, v)}`, value: `${key}|${v}` }) }
  for (const a of [...(assets.value ?? [])].filter(siteInService).sort((x, y) => machine(x.asset_id).localeCompare(machine(y.asset_id), undefined, { numeric: true }))) add("asset_id", a.asset_id)
  for (const w of [...(workOrders.value ?? [])].sort((x, y) => (y.work_order_id ?? 0) - (x.work_order_id ?? 0))) add("work_order_id", w.work_order_id)
  for (const d of [...(downtimes.value ?? [])].sort((x, y) => (y.downtime_id ?? 0) - (x.downtime_id ?? 0))) add("downtime_id", d.downtime_id)
  for (const i of [...(issues.value ?? [])].sort((x, y) => (y.id ?? 0) - (x.id ?? 0))) add("issue_id", i.id)
  for (const i of [...(inspections.value ?? [])].sort((x, y) => (y.id ?? 0) - (x.id ?? 0)).slice(0, 200)) add("inspection_id", i.id)
  for (const p of [...(pos.value ?? [])].sort((x, y) => (y.po_date ?? "").localeCompare(x.po_date ?? ""))) add("po_no", p.po_no)
  for (const i of [...(invoices.value ?? [])].sort((x, y) => (y.id ?? 0) - (x.id ?? 0))) add("invoice_id", i.id)
  return items
})
const picked = ref<string | undefined>()
watch(picked, (v) => {
  if (!v) return
  const [key, raw] = v.split("|") as [LinkKey, string]
  ;(form.value as Record<string, unknown>)[key] = key === "asset_id" || key === "po_no" ? raw : Number(raw)
  // A work order brings its machine along
  if (key === "work_order_id" && !form.value.asset_id) form.value.asset_id = (workOrders.value ?? []).find((w) => w.work_order_id === Number(raw))?.asset_id
  nextTick(() => { picked.value = undefined })
})
const links = computed(() => kinds.filter((k) => form.value[k.key] != null && form.value[k.key] !== "")
  .map((k) => ({ ...k, value: form.value[k.key] as string | number, label: linkLabel(k.key, form.value[k.key] as string | number) })))
function linkTo(key: LinkKey, v: string | number): string | null {
  switch (key) {
    case "work_order_id": return `/work-orders?open=${v}`
    case "downtime_id": return `/downtime?open=${v}`
    case "issue_id": return `/issues?open=${v}`
    case "inspection_id": return `/inspections?open=${v}`
    case "po_no": return `/finance?po=${encodeURIComponent(String(v))}`
    case "invoice_id": return `/finance?invoice=${v}`
    default: return null
  }
}
const showAsset = ref(false)
const assetMounted = ref(false)
function follow(key: LinkKey, v: string | number) {
  if (key === "asset_id") { assetMounted.value = true; showAsset.value = true; return }
  const to = linkTo(key, v)
  if (to) { open.value = false; navigateTo(to) }
}

// ── State ──────────────────────────────────────────────────────
const currentId = ref<number | null>(null)
const isCreate = computed(() => currentId.value == null)
const form = ref<Partial<Task>>({})
const original = ref<Partial<Task>>({})
const loading = ref(false)
const loadError = ref<string | null>(null)
const saving = ref(false)
const error = ref<string | null>(null)
const confirmingDelete = ref(false)
const deleting = ref(false)

async function load(id: number) {
  loading.value = true
  loadError.value = null
  try {
    const t = await getOne(id)
    form.value = { ...t }
    original.value = { ...t }
  } catch {
    loadError.value = "This task couldn't be loaded."
  } finally { loading.value = false }
}

watch([open, () => props.taskId], ([isOpen, id]) => {
  if (!isOpen) return
  error.value = null
  confirmingDelete.value = false
  picked.value = undefined
  currentId.value = id ?? null
  if (id == null) {
    form.value = { status: "not_started", priority: "medium", user_id: user.value?.user_id, assigned_to: user.value?.user_id, ...(props.prefill ?? {}) }
    original.value = { ...form.value }
  } else load(id)
}, { immediate: true })

/** The work order's assignment: it follows the work order, so only the notes are changed here. */
const isAssignment = computed(() => !isCreate.value && !!original.value.is_wo_assignment)

// ── Header words ───────────────────────────────────────────────
const title = computed(() => (isCreate.value ? "New task" : original.value.title || "Task"))
const subtitle = computed(() => {
  if (isCreate.value) return "Something to follow up that isn't a job on a machine. Jobs belong in work orders."
  const o = original.value
  const who = o.assigned_to ? `${userName.value.get(o.assigned_to) ?? "Someone"}'s task` : "Not assigned to anyone"
  const by = o.user_id && o.user_id !== o.assigned_to ? `Added by ${userName.value.get(o.user_id) ?? "someone"}` : ""
  const when = o.created_at ? `${by ? "on" : "Added"} ${woShortDate(o.created_at)}` : ""
  return `${finSentences([who, [by, when].filter(Boolean).join(" ")])}.`
})
const stateLine = computed(() => {
  if (isCreate.value) return { text: "", tone: "" }
  const o = original.value as Task
  if (o.status === "completed") return { text: o.completed_at ? `Done ${woShortDate(o.completed_at)}.` : "Done.", tone: "text-run" }
  if (o.status === "archived") return { text: "Archived.", tone: "text-ink-2" }
  const n = taskDaysLeft(o)
  const held = o.status === "on_hold" ? " On hold." : ""
  if (n == null) return { text: `No due date.${held}`, tone: "text-ink-2" }
  if (n < 0) return { text: `Overdue by ${woSpan(-n)}.${held}`, tone: "text-down" }
  if (n === 0) return { text: `Due today.${held}`, tone: "text-attn-ink" }
  return { text: `Due in ${woSpan(n)}.${held}`, tone: n <= 3 ? "text-attn-ink" : "text-ink-2" }
})

// ── Saving ─────────────────────────────────────────────────────
const dirty = computed(() => JSON.stringify(form.value) !== JSON.stringify(original.value))
async function save() {
  error.value = null
  if (!form.value.title?.trim()) { error.value = "Say what needs doing."; return }
  saving.value = true
  try {
    const body = { ...form.value, title: form.value.title.trim(), description: form.value.description?.trim() || undefined, due_date: form.value.due_date || undefined } as Task
    const saved = isCreate.value ? await create(body) : await update(currentId.value!, body)
    emit("saved", saved)
    open.value = false
  } catch (e) {
    error.value = apiErrorText(e, "The task couldn't be saved.")
  } finally { saving.value = false }
}
async function confirmDelete() {
  deleting.value = true
  try {
    await remove(currentId.value!)
    emit("deleted", currentId.value!)
    open.value = false
  } catch (e) {
    error.value = (e as { message?: string }).message ?? "The task couldn't be deleted."
    confirmingDelete.value = false
  } finally { deleting.value = false }
}

const segBase = "cursor-pointer border-l border-rule px-2.5 py-1 text-sm transition-colors first:border-l-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan"
const statusOn: Record<string, string> = { not_started: "bg-ink text-panel", in_progress: "bg-ink text-panel", on_hold: "bg-attn text-[#3A2800]", completed: "bg-run text-white", archived: "bg-ink-2 text-panel" }
const statuses: TaskStatus[] = ["not_started", "in_progress", "on_hold", "completed"]
const priorities: TaskPriority[] = ["low", "medium", "high", "urgent"]
</script>

<template>
  <UModal v-model:open="open" :ui="{ content: 'max-w-xl' }">
    <template #content>
      <div class="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-lg bg-panel text-ink">
        <header class="shrink-0 border-b border-rule px-5 pb-3 pt-4">
          <div class="flex items-start gap-3">
            <div class="min-w-0 flex-1">
              <h2 class="font-display text-[1.375rem] font-semibold leading-tight">{{ title }}</h2>
              <p v-if="!loading && !loadError" class="mt-0.5 text-[13px] text-ink-2">{{ subtitle }}</p>
              <p v-if="!loading && !loadError && stateLine.text" class="mt-1 text-sm" :class="stateLine.tone">{{ stateLine.text }}</p>
            </div>
            <UButton variant="ghost" color="neutral" size="sm" icon="i-heroicons-x-mark" aria-label="Close" class="shrink-0" @click="open = false" />
          </div>
        </header>

        <div v-if="loading" class="flex min-h-48 flex-1 items-center justify-center text-sm text-ink-2">Loading task…</div>
        <div v-else-if="loadError" class="flex min-h-48 flex-1 flex-col items-center justify-center gap-2 px-6 text-center text-sm">
          <p>{{ loadError }}</p>
          <UButton variant="outline" color="neutral" size="sm" @click="load(currentId!)">Try again</UButton>
        </div>

        <template v-else>
          <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <div v-if="isAssignment" class="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[4px] bg-plan/10 px-3 py-2.5">
              <p class="min-w-0 flex-1 basis-56 text-sm">This is work order {{ original.work_order_id }}, assigned to {{ original.assigned_to === user?.user_id ? "you" : userName.get(original.assigned_to) ?? "someone" }}. {{ taskIsOpen(original as Task) ? "Completing the work order finishes this task." : "" }}</p>
              <UButton @click="follow('work_order_id', original.work_order_id!)">Open work order</UButton>
            </div>
            <div v-else class="mb-4 inline-flex max-w-full flex-wrap overflow-hidden rounded-[4px] border border-rule" role="radiogroup" aria-label="Status">
              <button
                v-for="s in (form.status === 'archived' ? [...statuses, 'archived' as TaskStatus] : statuses)" :key="s"
                type="button" role="radio" :aria-checked="form.status === s"
                :class="[segBase, form.status === s ? statusOn[s] : 'text-ink-2 hover:text-ink']"
                @click="form.status = s"
              >{{ taskStatusLabel[s] }}</button>
            </div>

            <div class="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
              <UFormField v-if="!isAssignment" label="What needs doing" required class="sm:col-span-2"><UInput v-model="form.title" placeholder="Check with Bogue about bale weights" class="w-full" /></UFormField>
              <UFormField label="Notes" class="sm:col-span-2"><UTextarea v-model="form.description" :rows="2" autoresize class="w-full" /></UFormField>
              <UFormField v-if="!isAssignment" label="Due"><UInput v-model="form.due_date" type="date" class="w-full" /></UFormField>
              <UFormField v-if="!isAssignment" label="Whose task"><USelect v-model="form.assigned_to" :items="userOptions" class="w-full" /></UFormField>
              <UFormField v-if="!isAssignment" label="Priority" class="sm:col-span-2">
                <div class="inline-flex overflow-hidden rounded-[4px] border border-rule" role="radiogroup" aria-label="Priority">
                  <button
                    v-for="p in priorities" :key="p" type="button" role="radio" :aria-checked="form.priority === p"
                    :class="[segBase, form.priority === p ? (p === 'urgent' ? 'bg-down text-white' : 'bg-ink text-panel') : 'text-ink-2 hover:text-ink']"
                    @click="form.priority = p"
                  >{{ taskPriorityLabel[p] }}</button>
                </div>
              </UFormField>
            </div>

            <h3 class="mt-5 text-[13px] text-ink-2">About</h3>
            <ul class="mt-1">
              <li v-for="l in links" :key="l.key" class="flex items-center gap-2 border-t border-rule py-1.5 text-sm">
                <span class="w-24 shrink-0 text-ink-2">{{ l.word }}</span>
                <button type="button" class="min-w-0 flex-1 cursor-pointer truncate text-left text-plan hover:underline" @click="follow(l.key, l.value)">{{ l.label }}</button>
                <UButton v-if="!isAssignment || (l.key !== 'work_order_id' && l.key !== 'asset_id')" variant="ghost" color="neutral" size="xs" icon="i-heroicons-x-mark" :aria-label="`Remove ${l.word.toLowerCase()}`" @click="form[l.key] = undefined" />
              </li>
            </ul>
            <USelectMenu
              v-model="picked" :items="linkItems" value-key="value" virtualize
              :placeholder="links.length ? 'Link something else' : 'Link a machine, work order, downtime, issue, PO or invoice'"
              :search-input="{ placeholder: 'Search by number, machine or words' }"
              class="mt-2 w-full"
            />

            <p v-if="error" class="mt-4 rounded-[4px] bg-down/10 px-3 py-2 text-sm text-down" role="alert">{{ error }}</p>
          </div>

          <footer v-if="confirmingDelete" class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-rule bg-down/10 px-5 py-3">
            <p class="text-sm">Delete this task? It can't be recovered.</p>
            <div class="flex gap-2">
              <UButton variant="ghost" color="neutral" @click="confirmingDelete = false">Keep it</UButton>
              <UButton color="error" :loading="deleting" @click="confirmDelete">Delete task</UButton>
            </div>
          </footer>
          <footer v-else class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-rule px-5 py-3">
            <UButton v-if="!isCreate && !isAssignment && (isAdmin || original.user_id === user?.user_id)" variant="ghost" color="error" @click="confirmingDelete = true">Delete</UButton>
            <span v-else />
            <div class="flex gap-2">
              <UButton variant="ghost" color="neutral" @click="open = false">Cancel</UButton>
              <UButton v-if="isCreate" :loading="saving" @click="save">Add task</UButton>
              <UButton v-else :variant="dirty ? 'solid' : 'outline'" :color="dirty ? 'primary' : 'neutral'" :loading="saving" @click="dirty ? save() : (open = false)">{{ dirty ? "Save changes" : "Done" }}</UButton>
            </div>
          </footer>
        </template>
      </div>
    </template>
  </UModal>
  <AssetModal v-if="assetMounted" v-model:open="showAsset" :asset-id="form.asset_id ?? null" />
</template>
