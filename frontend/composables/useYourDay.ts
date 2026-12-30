import type { Asset, AssetPM, PmPlans, Task, WorkOrder } from "~/types"

/**
 * "Your day": what the signed-in person has due. It opens by itself at their first sign-in of
 * the day, on whichever device that is, and from the button in the top bar. This browser
 * remembers when it last showed it and which tasks were on it, so tasks given to them since can be marked new.
 * An admin can switch it off for a person in Users.
 */
export interface YourDayRow { key: string; title: string; detail: string; when: string; late: boolean; isNew?: boolean; to: string }
export interface YourDaySection { key: string; label: string; rows: YourDayRow[]; more: string; to: string }

const SOON_DAYS = 7
/** Rows listed in each section before "See all". */
export const YOUR_DAY_ROWS = 5
interface Seen { day: string; tasks: number[]; fresh: number[] }

export function useYourDay() {
  const { get } = useApi()
  const { user, isAdmin } = useAuth()
  const enabled = computed(() => !!user.value && user.value.show_your_day !== false)
  const open = useState("your_day_open", () => false)
  const justSignedIn = useState("your_day_signed_in", () => false)
  const sections = useState<YourDaySection[]>("your_day_sections", () => [])
  const loading = useState("your_day_loading", () => false)
  const failed = useState("your_day_failed", () => false)

  const storeKey = () => `your-day:${user.value?.user_id}`
  function readSeen(): Seen | null {
    try { return JSON.parse(localStorage.getItem(storeKey()) ?? "null") } catch { return null }
  }

  /** Loads the lists. Returns a function that records them as seen, to call once they're on screen. */
  async function load() {
    const me = user.value!.user_id
    const [tasks, wos, pms, plans, assets] = await Promise.all([
      get<Task[]>("/tasks"), get<WorkOrder[]>("/work-orders"), get<AssetPM[]>("/maintenance/asset-pms"),
      get<PmPlans[]>("/maintenance/pm-plans"), get<Asset[]>("/assets"),
    ])
    const assetById = new Map(assets.map((a) => [a.asset_id, a]))
    const planById = new Map(plans.map((p) => [p.pm_id, p]))
    const machine = (id?: string) => (id ? assetById.get(id)?.alias || id : "")

    // Tasks, marking the ones someone else gave them since it was last shown
    const mine = tasks.filter((t) => (t.assigned_to ?? t.user_id) === me && taskIsOpen(t))
      .sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999"))
    const seen = readSeen()
    const today = woTodayIso()
    const known = new Set(seen?.tasks)
    const fresh = new Set(seen?.day === today ? seen.fresh : [])
    if (seen) for (const t of mine) if (!known.has(t.id!) && t.user_id !== me) fresh.add(t.id!)

    const taskRow = (t: Task): YourDayRow => ({
      key: `task-${t.id}`, title: t.title, when: taskDueText(t), late: taskWhen(t) === "overdue", isNew: fresh.has(t.id!),
      detail: [machine(t.asset_id), t.work_order_id ? `WO ${t.work_order_id}` : ""].filter(Boolean).join(", "),
      to: t.is_wo_assignment ? `/work-orders?open=${t.work_order_id}` : `/tasks?open=${t.id}`,
    })
    const due = mine.filter((t) => ["overdue", "week"].includes(taskWhen(t)))
    // New ones that aren't due yet, or are too far down the list above to be seen
    const alsoNew = mine.filter((t) => fresh.has(t.id!) && !due.slice(0, YOUR_DAY_ROWS).includes(t))

    // Services due soon or late. Daily ones would be here every day, and ones already in their tasks are listed above.
    const myWos = new Set(mine.filter((t) => t.is_wo_assignment).map((t) => t.work_order_id))
    const services = pms.flatMap((pm) => {
      const due = woParseDay(pm.next_service)
      const plan = planById.get(pm.pm_plan_id ?? "")
      const wo = pmOpenWorkOrder(pm.id, wos)
      if (!due || pmDueState(pm, assetById.get(pm.asset_id ?? "")) === "paused" || plan?.frequency === "daily") return []
      const days = woDaysBetween(woToday(), due)
      if (days > SOON_DAYS || (wo && myWos.has(wo.work_order_id))) return []
      return [{ due: pm.next_service!, row: {
        key: `pm-${pm.id}`, title: machine(pm.asset_id), when: pmDueText(pm), late: days < 0,
        detail: [pmPlanTitle(plan), wo ? `WO ${wo.work_order_id}` : ""].filter(Boolean).join(", "),
        to: `/maintenance?open=${pm.id}`,
      } }]
    }).sort((a, b) => a.due.localeCompare(b.due)).map((s) => s.row)

    // Finished jobs still to be closed, longest wait first
    const toClose = isAdmin.value
      ? wos.filter((w) => w.status === "completed").sort((a, b) => (a.date_completed ?? "").localeCompare(b.date_completed ?? ""))
      : []

    sections.value = [
      { key: "tasks", label: "Your tasks", rows: due.map(taskRow), more: "tasks", to: "/tasks" },
      { key: "new", label: "New for you", rows: alsoNew.map((t) => ({ ...taskRow(t), isNew: false })), more: "tasks", to: "/tasks" },
      { key: "services", label: "Services due", rows: services, more: "services", to: "/maintenance" },
      { key: "close", label: "Completed, waiting to be closed", more: "jobs", to: "/work-orders?status=completed", rows: toClose.map((w) => ({
        key: `wo-${w.work_order_id}`, title: w.description?.trim().split("\n")[0] || `Work order ${w.work_order_id}`,
        detail: [`WO ${w.work_order_id}`, machine(w.asset_id)].filter(Boolean).join(", "),
        when: w.date_completed ? `Done ${woShortDate(w.date_completed)}` : "No completion date", late: false,
        to: `/work-orders?open=${w.work_order_id}`,
      })) },
    ].filter((s) => s.rows.length)

    return () => {
      const record: Seen = { day: today, tasks: mine.map((t) => t.id!), fresh: [...fresh] }
      try { localStorage.setItem(storeKey(), JSON.stringify(record)) } catch { /* private browsing: it may show again */ }
    }
  }

  /** After the first sign-in of the day: shows it unless it's been shown today or there's nothing on it. */
  async function showAfterSignIn() {
    if (!justSignedIn.value || !user.value) return
    justSignedIn.value = false
    if (!enabled.value) return
    if (readSeen()?.day === woTodayIso()) return
    try {
      const markSeen = await load()
      if (!sections.value.length || !user.value) return
      failed.value = false
      open.value = true
      markSeen()
    } catch { /* never get in the way of signing in; the button is still there */ }
  }

  async function show() {
    failed.value = false
    loading.value = true
    open.value = true
    try { (await load())() }
    catch { failed.value = true }
    finally { loading.value = false }
  }

  return { enabled, open, justSignedIn, sections, loading, failed, show, showAfterSignIn }
}
