<script setup lang="ts">
import type { Task } from "~/types"
import type { TaskWhen } from "~/composables/useTaskMeta"

const route = useRoute()
const router = useRouter()
const { user } = useAuth()
const { getAll, update } = useTasks()
const { refresh: refreshReminders } = useTaskReminders()
const { getAll: getUsers } = useUsers()
const { getAll: getAssets } = useAssets()

const [{ data: tasks, refresh }, { data: users }, { data: assets }] = await Promise.all([
  useAsyncData("tasks", () => getAll()),
  useAsyncData("users-select", () => getUsers()),
  useAsyncData("assets", () => getAssets()),
])

const me = computed(() => user.value?.user_id)
const firstName = computed(() => new Map((users.value ?? []).map((u) => [u.id, u.firstname])))
const machine = (id?: string) => { const a = (assets.value ?? []).find((x) => x.asset_id === id); return a ? a.alias || a.asset_id : id }
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)
/** A task is mine when it's assigned to me, or nobody has it and I added it. */
const isMine = (t: Task) => t.assigned_to === me.value || (!t.assigned_to && t.user_id === me.value)

// ── View (kept in the address: ?view=all) ──────────────────────
type View = "mine" | "all" | "done"
const views: { v: View; l: string }[] = [{ v: "mine", l: "Mine" }, { v: "all", l: "Everyone's" }, { v: "done", l: "Done" }]
const view = ref<View>(views.some((x) => x.v === route.query.view) ? (route.query.view as View) : "mine")
watch(view, (v) => router.replace({ query: { ...route.query, view: v === "mine" ? undefined : v } }))
const tabBase = "cursor-pointer border-b-2 px-0.5 pb-2 pt-1 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plan"
const search = ref("")
const matches = (t: Task) => {
  const q = search.value.trim().toLowerCase()
  return !q || t.title.toLowerCase().includes(q) || (t.description ?? "").toLowerCase().includes(q) || (machine(t.asset_id) ?? "").toLowerCase().includes(q)
}

const open = computed(() => (tasks.value ?? []).filter(taskIsOpen))
const done = computed(() => (tasks.value ?? []).filter((t) => !taskIsOpen(t)))
const mineOpen = computed(() => open.value.filter(isMine))

// ── Open tasks by when they're due ─────────────────────────────
const byDue = (a: Task, b: Task) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") || (b.id ?? 0) - (a.id ?? 0)
const whenLabel: Record<TaskWhen, string> = { overdue: "Overdue", week: "This week", later: "Coming up", none: "No date" }
const groups = computed(() => {
  const list = (view.value === "mine" ? mineOpen.value : open.value).filter(matches)
  return (["overdue", "week", "later", "none"] as TaskWhen[])
    .map((w) => ({ when: w, label: whenLabel[w], list: list.filter((t) => taskWhen(t) === w).sort(byDue) }))
    .filter((g) => g.list.length)
})
// Done, newest first, by the month it was finished
const doneGroups = computed(() => {
  const out: { month: string; list: Task[] }[] = []
  const list = done.value.filter(matches).sort((a, b) => (b.completed_at ?? b.updated_at ?? "").localeCompare(a.completed_at ?? a.updated_at ?? ""))
  for (const t of list) {
    const d = woParseDay(t.completed_at ?? t.updated_at)
    const month = d ? d.toLocaleDateString("default", { month: "long", ...(d.getFullYear() !== woToday().getFullYear() ? { year: "numeric" } : {}) }) : "Earlier"
    if (out[out.length - 1]?.month !== month) out.push({ month, list: [] })
    out[out.length - 1].list.push(t)
  }
  return out
})

function line(t: Task): { text: string; tone: string } {
  const bits: string[] = []
  const due = taskDueText(t)
  if (due) bits.push(due)
  if (t.status !== "not_started") bits.push(taskStatusLabel[t.status])
  if (t.priority === "high" || t.priority === "urgent") bits.push(`${taskPriorityLabel[t.priority]} priority`)
  if (view.value !== "mine" || !isMine(t)) bits.push(t.assigned_to ? `${firstName.value.get(t.assigned_to) ?? "Someone"}'s` : "Nobody's yet")
  if (t.asset_id) bits.push(machine(t.asset_id)!)
  if (t.work_order_id) bits.push(`WO ${t.work_order_id}`)
  const w = taskWhen(t)
  return { text: finSentences(bits) || "Not started", tone: w === "overdue" ? "text-down" : t.priority === "urgent" ? "text-down" : "text-ink-2" }
}
const doneLine = (t: Task) => [
  t.status === "archived" ? "Archived" : t.completed_at ? `Done ${woShortDate(t.completed_at)}` : "Done",
  t.assigned_to ? `by ${firstName.value.get(t.assigned_to) ?? "someone"}` : "",
].filter(Boolean).join(" ")

// ── Headline ───────────────────────────────────────────────────
const headline = computed(() => {
  const late = open.value.filter((t) => taskWhen(t) === "overdue").sort(byDue)
  if (late.length === 1) return `One task is overdue: “${late[0].title}”, due ${woShortDate(late[0].due_date)}.`
  if (late.length) return `${late.length} tasks are overdue, the oldest since ${woShortDate(late[0].due_date)}.`
  const week = open.value.filter((t) => taskWhen(t) === "week")
  if (week.length) return `${week.length} ${plural(week.length, "task is", "tasks are")} due this week.`
  if (open.value.length) return "Nothing is overdue."
  return "No open tasks."
})
const subline = computed(() => {
  const n = open.value.length
  const mine = mineOpen.value.length
  const bits: string[] = []
  if (n) bits.push(`${n} open${mine === n ? (n === 1 ? ", yours" : n === 2 ? ", both yours" : ", all yours") : mine ? `, ${mine} of them yours` : ", none of them yours"}.`)
  const first = done.value.map((t) => t.completed_at).filter(Boolean).sort()[0]
  if (done.value.length) bits.push(`${done.value.length} done${first ? ` since ${woParseDay(first)!.toLocaleDateString("default", { month: "long" })}` : ""}.`)
  return bits.join(" ")
})

// ── Ticking a task off, with a way back ────────────────────────
const lastTicked = ref<{ task: Task; was: Task["status"] } | null>(null)
const tickError = ref<string | null>(null)
async function setStatus(t: Task, status: Task["status"]) {
  tickError.value = null
  const was = t.status
  try {
    await update(t.id!, { ...t, status })
    lastTicked.value = status === "completed" ? { task: t, was } : null
    await Promise.all([refresh(), refreshReminders()])
  } catch (e) {
    tickError.value = (e as { message?: string }).message ?? "That change couldn't be saved."
  }
}
async function undoTick() {
  const l = lastTicked.value
  if (!l) return
  await setStatus({ ...l.task, status: "completed" }, l.was)
  lastTicked.value = null
}

// ── The task record ────────────────────────────────────────────
const showTask = ref(false)
const taskMounted = ref(false)
const taskId = ref<number | null>(null)
const taskPrefill = ref<Partial<Task> | undefined>()
function openTask(id: number | null, prefill?: Partial<Task>) { taskId.value = id; taskPrefill.value = prefill; taskMounted.value = true; showTask.value = true }
function setDate(t: Task) { openTask(t.id!) }
/** A work order's assignment is finished on the work order, so its row opens that instead of ticking. */
function openWorkOrder(t: Task) { navigateTo(`/work-orders?open=${t.work_order_id}`) }
async function onChanged() { lastTicked.value = null; await Promise.all([refresh(), refreshReminders()]) }

// /tasks?open=9 opens that task; ?new=1 adds one (with &asset=ID or &wo=ID to say what it's about)
function openFromQuery() {
  const q = route.query
  if (Number(q.open)) openTask(Number(q.open))
  else if (q.new) openTask(null, { asset_id: q.asset ? String(q.asset) : undefined, work_order_id: Number(q.wo) || undefined })
  if (q.open || q.new) router.replace({ query: { ...q, open: undefined, new: undefined, asset: undefined, wo: undefined } })
}
onMounted(openFromQuery)
// The header's task panel links here with ?open= while this page may already be showing
watch(() => [route.query.open, route.query.new], ([o, n]) => { if (o || n) openFromQuery() })
const tick = "flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full ring-1 ring-inset transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plan"
</script>

<template>
  <div class="mx-auto w-full max-w-4xl text-ink">
    <div class="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div class="max-w-3xl">
        <h1 class="font-display text-2xl font-semibold leading-tight sm:text-[1.75rem]">{{ headline }}</h1>
        <p v-if="subline" class="mt-0.5 text-sm text-ink-2">{{ subline }}</p>
      </div>
      <UButton icon="i-heroicons-plus" @click="openTask(null)">Add a task</UButton>
    </div>

    <div class="mb-3 flex flex-wrap items-end justify-between gap-x-5 gap-y-2 border-b border-rule">
      <div class="flex gap-5" role="tablist" aria-label="View">
        <button
          v-for="t in views" :key="t.v" type="button" role="tab" :aria-selected="view === t.v"
          :class="[tabBase, view === t.v ? 'border-ink text-ink' : 'border-transparent text-ink-2 hover:text-ink']"
          @click="view = t.v"
        >{{ t.l }}<span v-if="t.v === 'mine' && mineOpen.length" class="ml-1 text-ink-2">{{ mineOpen.length }}</span></button>
      </div>
      <UInput v-model="search" icon="i-heroicons-magnifying-glass" placeholder="Search tasks" size="sm" class="mb-1.5 w-full sm:w-56" />
    </div>

    <p v-if="lastTicked" class="mb-3 text-sm" role="status">
      Marked “{{ lastTicked.task.title }}” done.
      <button type="button" class="ml-1 cursor-pointer text-plan hover:underline" @click="undoTick">Undo</button>
    </p>
    <p v-if="tickError" class="mb-3 rounded-[4px] bg-down/10 px-3 py-2 text-sm text-down" role="alert">{{ tickError }}</p>

    <!-- Open tasks -->
    <div v-if="view !== 'done'" class="rounded-md bg-panel">
      <section v-for="g in groups" :key="g.when" :aria-labelledby="`tasks-${g.when}`" class="border-rule [&:not(:first-child)]:border-t">
        <h2 :id="`tasks-${g.when}`" class="px-3 pb-1.5 pt-2.5 text-[13px] text-ink-2">{{ g.label }}, {{ g.list.length }}</h2>
        <ul>
          <li v-for="t in g.list" :key="t.id" class="flex items-center gap-3 border-t border-rule px-3 py-2.5">
            <span v-if="t.is_wo_assignment" class="flex h-5 w-5 shrink-0 items-center justify-center text-ink-2" title="Finished by completing the work order"><UIcon name="i-heroicons-clipboard-document-list" class="h-5 w-5" /></span>
            <button
              v-else
              type="button" :class="[tick, 'ring-ink-2 hover:bg-run/15 hover:ring-run']"
              :aria-label="`Mark “${t.title}” done`" title="Mark done"
              @click="setStatus(t, 'completed')"
            ><UIcon name="i-heroicons-check" class="h-3 w-3 text-run opacity-0 hover:opacity-100" /></button>
            <button type="button" class="min-w-0 flex-1 cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plan" @click="openTask(t.id!)">
              <span class="block text-[14px] font-medium">{{ t.title }}</span>
              <span class="block text-[13px]" :class="line(t).tone">{{ line(t).text }}</span>
            </button>
            <UButton v-if="t.is_wo_assignment" size="sm" variant="outline" color="neutral" icon="i-heroicons-eye" class="shrink-0" @click="openWorkOrder(t)">Open work order</UButton>
            <UButton v-else-if="g.when === 'none'" size="sm" variant="outline" color="neutral" class="shrink-0" @click="setDate(t)">Set a date</UButton>
          </li>
        </ul>
      </section>
      <p v-if="!groups.length" class="px-3 py-8 text-center text-sm text-ink-2">
        <template v-if="search">No open tasks match.</template>
        <template v-else-if="view === 'mine'">Nothing on your list. Add a task, or look at everyone's.</template>
        <template v-else>No open tasks.</template>
      </p>
    </div>

    <!-- Done -->
    <div v-else class="rounded-md bg-panel">
      <section v-for="g in doneGroups" :key="g.month" class="border-rule [&:not(:first-child)]:border-t">
        <h2 class="px-3 pb-1.5 pt-2.5 text-[13px] text-ink-2">{{ g.month }}</h2>
        <ul>
          <li v-for="t in g.list" :key="t.id" class="flex items-center gap-3 border-t border-rule px-3 py-2.5">
            <span v-if="t.is_wo_assignment" class="flex h-5 w-5 shrink-0 items-center justify-center text-ink-2" title="Reopened by reopening the work order"><UIcon name="i-heroicons-clipboard-document-list" class="h-5 w-5" /></span>
            <button
              v-else
              type="button" :class="[tick, 'bg-run ring-run hover:bg-transparent']"
              :aria-label="`Reopen “${t.title}”`" title="Reopen"
              @click="setStatus(t, 'not_started')"
            ><UIcon name="i-heroicons-check" class="h-3 w-3 text-white" /></button>
            <button type="button" class="min-w-0 flex-1 cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plan" @click="openTask(t.id!)">
              <span class="block text-[14px] text-ink-2">{{ t.title }}</span>
              <span class="block text-[13px] text-ink-2">{{ doneLine(t) }}</span>
            </button>
          </li>
        </ul>
      </section>
      <p v-if="!doneGroups.length" class="px-3 py-8 text-center text-sm text-ink-2">{{ search ? "No done tasks match." : "Nothing done yet." }}</p>
    </div>

    <TaskModal v-if="taskMounted" v-model:open="showTask" :task-id="taskId" :prefill="taskPrefill" @saved="onChanged" @deleted="onChanged" />
  </div>
</template>
