<script setup lang="ts">
import type { Task, User } from "~/types"

const route = useRoute()
const router = useRouter()
const { user: me, isAdmin } = useAuth()
const { getAll } = useUsers()
const { getAll: getTasks } = useTasks()

const [{ data: users, refresh }, { data: tasks }] = await Promise.all([
  useAsyncData("users-select", () => getAll()),
  useAsyncData("tasks", () => getTasks().catch(() => [] as Task[])),
])

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)
const name = (u: User) => `${u.firstname} ${u.lastname}`.trim() || u.username
const search = ref("")
const matches = (u: User) => {
  const q = search.value.trim().toLowerCase()
  return !q || [u.firstname, u.lastname, u.username, u.email].some((v) => (v ?? "").toLowerCase().includes(q))
}
const order: Record<string, number> = { admin: 0, user: 1, moderator: 2 }
const active = computed(() => (users.value ?? []).filter((u) => u.active !== false && matches(u))
  .sort((a, b) => order[a.role] - order[b.role] || name(a).localeCompare(name(b))))
const inactive = computed(() => (users.value ?? []).filter((u) => u.active === false && matches(u)).sort((a, b) => name(a).localeCompare(name(b))))
const openTasks = (u: User) => (tasks.value ?? []).filter((t) => t.assigned_to === u.id && taskIsOpen(t)).length

const headline = computed(() => {
  const all = (users.value ?? []).filter((u) => u.active !== false)
  if (!all.length) return "Nobody can sign in."
  const admins = all.filter((u) => u.role === "admin").length
  const who = `${all.length} ${plural(all.length, "person can", "people can")} sign in.`
  if (admins === all.length) return `${who} ${all.length === 1 ? "They're an admin." : "All of them are admins."}`
  return `${who} ${admins} of them ${plural(admins, "is an admin", "are admins")}.`
})
const subline = computed(() => {
  const bits: string[] = []
  const off = (users.value ?? []).filter((u) => u.active === false).length
  if (off) bits.push(`${off} more ${plural(off, "has", "have")} had their sign-in switched off.`)
  const admins = (users.value ?? []).filter((u) => u.role === "admin" && u.active !== false).length
  if (admins === 1) bits.push("There's only one admin, so nobody else can manage people if they're away.")
  return bits.join(" ")
})
function line(u: User) {
  const n = openTasks(u)
  return finSentences([u.email, n ? `${n} open ${plural(n, "task", "tasks")}` : "", u.id === me.value?.user_id ? "You" : ""])
}

// ── The person record ──────────────────────────────────────────
const showUser = ref(false)
const userMounted = ref(false)
const userId = ref<number | null>(null)
function openUser(id: number | null) { userId.value = id; userMounted.value = true; showUser.value = true }

onMounted(() => {
  const q = route.query
  if (Number(q.open)) openUser(Number(q.open))
  else if (q.new) openUser(null)
  if (q.open || q.new) router.replace({ query: { ...q, open: undefined, new: undefined } })
})
const rowBtn = "flex w-full cursor-pointer items-center gap-3 px-3 py-2.5 text-left hover:bg-ground/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan"
</script>

<template>
  <div class="mx-auto w-full max-w-3xl text-ink">
    <div class="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div class="max-w-3xl">
        <h1 class="font-display text-2xl font-semibold leading-tight sm:text-[1.75rem]">{{ headline }}</h1>
        <p v-if="subline" class="mt-0.5 text-sm text-ink-2">{{ subline }}</p>
      </div>
      <UButton v-if="isAdmin" icon="i-heroicons-plus" @click="openUser(null)">Add a person</UButton>
    </div>

    <UInput v-if="(users ?? []).length > 6" v-model="search" icon="i-heroicons-magnifying-glass" placeholder="Search by name, username or email" class="mb-3 w-full sm:max-w-sm" />

    <div class="rounded-md bg-panel">
      <ul>
        <li v-for="(u, i) in active" :key="u.id" :class="i ? 'border-t border-rule' : ''">
          <button type="button" :class="rowBtn" @click="openUser(u.id!)">
            <span class="min-w-0 flex-1">
              <span class="block text-[14px]"><span class="font-medium">{{ name(u) }}</span> <span class="ml-1 text-ink-2">{{ u.username }}</span></span>
              <span class="block truncate text-[13px] text-ink-2">{{ line(u) }}</span>
            </span>
            <span class="shrink-0 text-sm" :class="u.role === 'admin' ? '' : 'text-ink-2'">{{ userRoleLabel[u.role] }}</span>
          </button>
        </li>
      </ul>
      <section v-if="inactive.length" class="border-t border-rule" aria-labelledby="users-off">
        <h2 id="users-off" class="px-3 pb-1.5 pt-2.5 text-[13px] text-ink-2">Can't sign in, {{ inactive.length }}</h2>
        <ul>
          <li v-for="u in inactive" :key="u.id" class="border-t border-rule">
            <button type="button" :class="rowBtn" @click="openUser(u.id!)">
              <span class="min-w-0 flex-1 text-[14px] text-ink-2">{{ name(u) }} <span class="ml-1">{{ u.username }}</span></span>
              <span class="shrink-0 text-sm text-ink-2">{{ userRoleLabel[u.role] }}</span>
            </button>
          </li>
        </ul>
      </section>
      <p v-if="!active.length && !inactive.length" class="px-3 py-8 text-center text-sm text-ink-2">{{ search ? "Nobody matches." : "Nobody yet." }}</p>
    </div>
    <p class="mt-3 text-[13px] text-ink-2">Admins can do everything. Staff log and update work. View only can look but not change anything.</p>

    <UserModal v-if="userMounted" v-model:open="showUser" :user-id="userId" @saved="refresh()" @deleted="refresh()" />
  </div>
</template>
