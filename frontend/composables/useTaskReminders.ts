import type { Task } from "~/types"

/**
 * The signed-in person's open tasks that are overdue or due this week, for the header's
 * Tasks button. Same "overdue" and "this week" rules as the tasks page.
 */
export function useTaskReminders() {
  const { getAll } = useTasks()
  const { user } = useAuth()

  const { data: tasks, refresh } = useAsyncData("task-reminders", () => getAll())

  const mine = computed<Task[]>(() => {
    const me = user.value?.user_id
    if (me == null) return []
    return (tasks.value ?? [])
      .filter((t) => (t.assigned_to ?? t.user_id) === me && taskIsOpen(t))
      .sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999"))
  })
  const overdue = computed(() => mine.value.filter((t) => taskWhen(t) === "overdue"))
  const thisWeek = computed(() => mine.value.filter((t) => taskWhen(t) === "week"))
  const dueSoon = computed(() => [...overdue.value, ...thisWeek.value])

  return { overdue, thisWeek, dueSoon, refresh }
}
