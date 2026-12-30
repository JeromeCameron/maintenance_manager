<script setup lang="ts">
import type { NavCount } from "~/composables/useNavCounts"
const route = useRoute()
const { user, logout } = useAuth()
const { get } = useApi()
const { changePassword } = useUsers()
const { show: showYourDay, enabled: yourDayOn } = useYourDay()
const showIdleWarning = useState("idle_warning", () => false)

// ── Tasks button: my tasks overdue or due this week ─────────────
const { overdue: overdueTasks, thisWeek: weekTasks, dueSoon: dueSoonTasks, refresh: refreshReminders } = useTaskReminders()
const showReminders = ref(false)
watch(showReminders, (open) => { if (open) refreshReminders() })
const REMINDERS_POLL_MS = 5 * 60 * 1000 // periodic fallback between task edits and panel opens
let remindersPollHandle: ReturnType<typeof setInterval> | undefined
onMounted(() => { remindersPollHandle = setInterval(refreshReminders, REMINDERS_POLL_MS) })
onUnmounted(() => clearInterval(remindersPollHandle))
function goToTasks() {
  showReminders.value = false
  navigateTo("/tasks")
}

// ── Menu counts ─────────────────────────────────────────────────
const { counts: navCounts } = useNavCounts()
const { isAdmin } = useAuth()
const countFor = (to: string): NavCount | undefined => {
  if (to === "/tasks") {
    const o = overdueTasks.value.length, w = weekTasks.value.length
    return o ? { text: `${o} overdue`, tone: "attn" } : w ? { text: `${w} this week`, tone: "plain" } : undefined
  }
  return navCounts.value[to]
}
const countTone: Record<NavCount["tone"], string> = { down: "text-down", attn: "text-attn-ink", plain: "text-ink-2" }

// ── Dark mode toggle ────────────────────────────────────────────
const colorMode = useColorMode()
const isDark = computed({
  get: () => colorMode.value === "dark",
  set: (v: boolean) => { colorMode.preference = v ? "dark" : "light" },
})

// ── Profile modal ─────────────────────────────────────────────
const showProfileModal = ref(false)
const profileTab = ref("profile")
const profileTabs = [
  { value: "profile", slot: "profile", label: "Profile", icon: "i-heroicons-user" },
  { value: "password", slot: "password", label: "Change Password", icon: "i-heroicons-key" },
]

interface ProfileData { id: number; username: string; firstname: string; lastname: string; email: string; role: string; active: boolean }
const profileData = ref<ProfileData | null>(null)

async function openProfile() {
  profileTab.value = "profile"
  passwordForm.value = { current: "", new: "", confirm: "" }
  passwordError.value = null
  profileData.value = await get<ProfileData>("/users/me")
  showProfileModal.value = true
}

// ── Change password ───────────────────────────────────────────
const passwordForm = ref({ current: "", new: "", confirm: "" })
const passwordError = ref<string | null>(null)
const passwordSaving = ref(false)

async function submitChangePassword() {
  passwordError.value = null
  if (passwordForm.value.new !== passwordForm.value.confirm) {
    passwordError.value = "New passwords do not match"
    return
  }
  if (!passwordForm.value.new) {
    passwordError.value = "New password cannot be empty"
    return
  }
  passwordSaving.value = true
  try {
    await changePassword(passwordForm.value.current, passwordForm.value.new)
    showProfileModal.value = false
  } catch (e: unknown) {
    passwordError.value = (e as { data?: { detail?: string }; message?: string }).data?.detail ?? (e as { message?: string }).message ?? "Failed to change password"
  } finally {
    passwordSaving.value = false
  }
}

const navGroups = computed(() => [
  {
    label: "",
    items: [{ label: "Dashboard", icon: "i-heroicons-squares-2x2", to: "/" }],
  },
  {
    label: "Today",
    items: [
      { label: "Work orders", icon: "i-heroicons-clipboard-document-list", to: "/work-orders" },
      { label: "Tasks", icon: "i-heroicons-check-circle", to: "/tasks" },
      { label: "Issues", icon: "i-heroicons-flag", to: "/issues" },
      { label: "Downtime", icon: "i-heroicons-exclamation-triangle", to: "/downtime" },
    ],
  },
  {
    label: "Machines",
    items: [
      { label: "Assets", icon: "i-heroicons-cube", to: "/assets" },
      { label: "PM schedule", icon: "i-heroicons-calendar-days", to: "/maintenance" },
      { label: "Inspections", icon: "i-heroicons-magnifying-glass", to: "/inspections" },
      { label: "Parts", icon: "i-heroicons-archive-box", to: "/inventory" },
    ],
  },
  {
    label: "Money",
    items: [
      { label: "Finance", icon: "i-heroicons-banknotes", to: "/finance" },
      { label: "Suppliers", icon: "i-heroicons-building-storefront", to: "/suppliers" },
      { label: "Reports", icon: "i-heroicons-document-chart-bar", to: "/reports" },
    ],
  },
  ...(isAdmin.value ? [{
    label: "Setup",
    items: [
      { label: "Locations", icon: "i-heroicons-map-pin", to: "/locations" },
      { label: "Users", icon: "i-heroicons-users", to: "/users" },
      { label: "Settings", icon: "i-heroicons-cog-6-tooth", to: "/settings" },
    ],
  }] : []),
])

// ── Mobile nav ─────────────────────────────────────────────────
// Below lg the sidebar is an off-canvas drawer opened from the top bar.
const mobileNavOpen = ref(false)
const isDesktop = ref(true)
let desktopQuery: MediaQueryList | undefined
const syncDesktop = () => {
  isDesktop.value = desktopQuery?.matches ?? true
  if (isDesktop.value) mobileNavOpen.value = false
}
const onKeydown = (e: KeyboardEvent) => { if (e.key === "Escape") mobileNavOpen.value = false }
onMounted(() => {
  desktopQuery = window.matchMedia("(min-width: 1024px)")
  syncDesktop()
  desktopQuery.addEventListener("change", syncDesktop)
  window.addEventListener("keydown", onKeydown)
})
onUnmounted(() => {
  desktopQuery?.removeEventListener("change", syncDesktop)
  window.removeEventListener("keydown", onKeydown)
})
watch(() => route.fullPath, () => { mobileNavOpen.value = false })

const isActive = (to: string) =>
  to === "/" ? route.path === "/" : route.path.startsWith(to)

const pageTitles: Record<string, string> = {
  "/3d-models": "3D models", "/assets": "Assets", "/work-orders": "Work orders", "/tasks": "Tasks", "/issues": "Issues", "/downtime": "Downtime",
  "/maintenance": "PM schedule", "/inspections": "Inspections", "/inventory": "Parts", "/finance": "Finance",
  "/reports": "Reports", "/locations": "Locations", "/suppliers": "Suppliers", "/users": "Users", "/settings": "Settings",
}
const todayText = woToday().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })
const todayShort = woToday().toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })
const todayYear = woToday().getFullYear()
const pageTitle = computed(() => {
  if (route.path === "/") return "Dashboard"
  const key = "/" + route.path.split("/")[1]
  const t = pageTitles[key] ?? key.slice(1).replace(/-/g, " ")
  return t.charAt(0).toUpperCase() + t.slice(1)
})
// Low priority, so a page that sets its own title (such as a 3D model) wins.
useHead({ title: () => `${pageTitle.value} | Maintenance Manager` }, { tagPriority: "low" })
</script>

<template>
  <div class="flex h-screen overflow-hidden bg-ground">

    <!-- Mobile nav backdrop -->
    <Transition enter-from-class="opacity-0" enter-active-class="transition-opacity duration-200" leave-to-class="opacity-0" leave-active-class="transition-opacity duration-200">
      <div v-if="mobileNavOpen" class="fixed inset-0 z-30 bg-black/40 lg:hidden" aria-hidden="true" @click="mobileNavOpen = false" />
    </Transition>

    <!-- Sidebar: static from lg, off-canvas drawer below -->
    <aside
      id="app-sidebar"
      class="fixed inset-y-0 left-0 z-40 flex w-64 shrink-0 flex-col border-r border-rule bg-panel transition-transform duration-200 motion-reduce:transition-none lg:static lg:w-60 lg:translate-x-0"
      :class="mobileNavOpen ? 'translate-x-0' : '-translate-x-full'"
      :inert="!isDesktop && !mobileNavOpen"
      aria-label="Main navigation"
    >

      <!-- Brand -->
      <div class="flex h-16 shrink-0 items-center gap-3 border-b border-rule px-4">
        <NuxtLink to="/" class="flex-1 font-display text-lg font-semibold leading-tight text-ink focus-visible:outline-2 focus-visible:outline-plan">Maintenance Manager</NuxtLink>
        <UButton
          class="lg:hidden"
          variant="ghost"
          color="neutral"
          size="sm"
          icon="i-heroicons-x-mark"
          aria-label="Close menu"
          @click="mobileNavOpen = false"
        />
      </div>

      <!-- Nav groups -->
      <nav class="flex-1 space-y-3 overflow-y-auto px-3 py-3 [&::-webkit-scrollbar]:w-1 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-rule [&::-webkit-scrollbar-track]:bg-transparent">
        <div v-for="group in navGroups" :key="group.label || 'home'">
          <p v-if="group.label" class="mb-1 px-3 text-xs text-ink-2">{{ group.label }}</p>
          <div class="space-y-0.5">
            <NuxtLink
              v-for="item in group.items"
              :key="item.to"
              :to="item.to"
              :aria-current="isActive(item.to) ? 'page' : undefined"
              class="group flex items-center gap-3 rounded-[4px] px-3 py-1.5 text-sm focus-visible:outline-2 focus-visible:outline-plan"
              :class="isActive(item.to) ? 'bg-ink text-panel' : 'text-ink-2 hover:bg-ground hover:text-ink'"
            >
              <UIcon :name="item.icon" class="h-4 w-4 shrink-0" />
              <span class="min-w-0 flex-1 truncate">{{ item.label }}</span>
              <span
                v-if="countFor(item.to)"
                class="shrink-0 text-[13px] tabular-nums"
                :class="isActive(item.to) ? 'text-panel/80' : countTone[countFor(item.to)!.tone]"
              >{{ countFor(item.to)!.text }}</span>
            </NuxtLink>
          </div>
        </div>
      </nav>

      <!-- User / logout -->
      <div class="shrink-0 border-t border-rule px-3 py-3">
        <div class="flex items-center gap-3 rounded-lg px-3 py-2">
          <div class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-plan">
            <span class="text-[10px] font-bold text-white">
              {{ user ? user.firstname[0] + user.lastname[0] : "?" }}
            </span>
          </div>
          <div class="min-w-0 flex-1">
            <p class="truncate text-xs font-medium text-ink">{{ user?.firstname }} {{ user?.lastname }}</p>
            <p class="text-[11px] text-ink-2">{{ userRoleLabel[user?.role ?? "user"] }}</p>
          </div>
          <UButton
            variant="ghost"
            size="xs"
            icon="i-heroicons-arrow-right-on-rectangle"
            color="neutral"
            aria-label="Sign out"
            title="Sign out"
            @click="logout()"
          />
        </div>
      </div>
    </aside>

    <!-- Profile Modal -->
    <UModal v-model:open="showProfileModal">
      <template #content>
        <div class="w-full rounded-xl bg-white shadow-xl dark:bg-slate-900">
          <!-- Header -->
          <div class="flex items-center gap-4 border-b border-slate-100 px-6 py-5 dark:border-slate-800">
            <div class="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-plan">
              <span class="text-sm font-bold text-white">
                {{ user ? user.firstname[0] + user.lastname[0] : "?" }}
              </span>
            </div>
            <div class="flex-1">
              <h3 class="text-base font-semibold text-slate-900 dark:text-slate-100">{{ user?.firstname }} {{ user?.lastname }}</h3>
              <p class="text-sm capitalize text-slate-500 dark:text-slate-400">{{ user?.role }}</p>
            </div>
            <UButton variant="ghost" size="xs" icon="i-heroicons-x-mark" color="neutral" @click="showProfileModal = false" />
          </div>

          <!-- Tabs -->
          <div class="px-6 pt-4">
            <UTabs v-model="profileTab" :items="profileTabs">
              <template #leading="{ item }">
                <UIcon :name="item.icon" class="h-4 w-4" />
              </template>

              <template #profile>
                <div class="mt-4 space-y-3 pb-6">
                  <div class="grid grid-cols-2 gap-3">
                    <div class="rounded-lg bg-slate-50 px-4 py-3 dark:bg-slate-800">
                      <p class="text-[11px] font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">First Name</p>
                      <p class="mt-0.5 text-sm font-medium text-slate-900 dark:text-slate-100">{{ profileData?.firstname }}</p>
                    </div>
                    <div class="rounded-lg bg-slate-50 px-4 py-3 dark:bg-slate-800">
                      <p class="text-[11px] font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">Last Name</p>
                      <p class="mt-0.5 text-sm font-medium text-slate-900 dark:text-slate-100">{{ profileData?.lastname }}</p>
                    </div>
                    <div class="rounded-lg bg-slate-50 px-4 py-3 dark:bg-slate-800">
                      <p class="text-[11px] font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">Username</p>
                      <p class="mt-0.5 text-sm font-medium text-slate-900 dark:text-slate-100">{{ profileData?.username }}</p>
                    </div>
                    <div class="rounded-lg bg-slate-50 px-4 py-3 dark:bg-slate-800">
                      <p class="text-[11px] font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">Role</p>
                      <p class="mt-0.5 text-sm font-medium capitalize text-slate-900 dark:text-slate-100">{{ profileData?.role }}</p>
                    </div>
                    <div class="col-span-2 rounded-lg bg-slate-50 px-4 py-3 dark:bg-slate-800">
                      <p class="text-[11px] font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">Email</p>
                      <p class="mt-0.5 text-sm font-medium text-slate-900 dark:text-slate-100">{{ profileData?.email }}</p>
                    </div>
                  </div>
                </div>
              </template>

              <template #password>
                <div class="mt-4 space-y-4 pb-2">
                  <UFormField label="Current Password" required>
                    <UInput v-model="passwordForm.current" type="password" autocomplete="current-password" class="w-full" />
                  </UFormField>
                  <UFormField label="New Password" required>
                    <UInput v-model="passwordForm.new" type="password" autocomplete="new-password" class="w-full" />
                  </UFormField>
                  <UFormField label="Confirm New Password" required>
                    <UInput v-model="passwordForm.confirm" type="password" autocomplete="new-password" class="w-full" />
                  </UFormField>
                  <UAlert v-if="passwordError" color="error" variant="soft" :description="passwordError" />
                  <div class="flex justify-end pt-1 pb-4">
                    <UButton :loading="passwordSaving" @click="submitChangePassword">Change Password</UButton>
                  </div>
                </div>
              </template>
            </UTabs>
          </div>
        </div>
      </template>
    </UModal>

    <YourDay />

    <!-- Main area -->
    <div class="flex min-w-0 flex-1 flex-col overflow-hidden">

      <!-- Top bar -->
      <header class="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-rule bg-panel px-3 sm:px-6">
        <UButton
          class="lg:hidden"
          variant="ghost"
          color="neutral"
          icon="i-heroicons-bars-3"
          aria-label="Open menu"
          aria-controls="app-sidebar"
          :aria-expanded="mobileNavOpen"
          @click="mobileNavOpen = true"
        />
        <div class="min-w-0 flex-1">
          <p class="truncate font-display text-lg font-semibold text-ink">{{ pageTitle }}</p>
          <p class="truncate text-xs text-ink-2"><span class="sm:hidden">{{ todayShort }}</span><span class="hidden sm:inline">{{ todayText }}, {{ todayYear }}</span></p>
        </div>
        <div class="flex shrink-0 items-center gap-1 sm:gap-2">
          <ClientOnly>
            <UButton
              variant="ghost"
              size="sm"
              :icon="isDark ? 'i-heroicons-sun' : 'i-heroicons-moon'"
              color="neutral"
              :aria-label="isDark ? 'Switch to light mode' : 'Switch to dark mode'"
              :title="isDark ? 'Switch to light mode' : 'Switch to dark mode'"
              @click="isDark = !isDark"
            />
            <template #fallback><span class="inline-block h-8 w-8" /></template>
          </ClientOnly>
          <button
            v-if="yourDayOn"
            type="button"
            class="flex h-8 cursor-pointer items-center gap-1.5 rounded-[4px] border border-rule px-2 text-sm text-ink hover:bg-ground focus-visible:outline-2 focus-visible:outline-plan"
            aria-label="Your day"
            title="Your day"
            @click="showYourDay"
          >
            <UIcon name="i-heroicons-list-bullet" class="h-4 w-4 text-ink-2" />
            <span class="hidden sm:inline">Your day</span>
          </button>
          <UPopover v-model:open="showReminders" :content="{ align: 'end' }">
            <button
              type="button"
              class="flex h-8 cursor-pointer items-center gap-1.5 rounded-[4px] border border-rule px-2 text-sm text-ink hover:bg-ground focus-visible:outline-2 focus-visible:outline-plan"
              :aria-label="`Your tasks, ${dueSoonTasks.length} overdue or due this week`"
            >
              <UIcon name="i-heroicons-check-circle" class="h-4 w-4 text-ink-2" />
              <span>Tasks<template v-if="dueSoonTasks.length">, <span :class="overdueTasks.length ? 'text-attn-ink' : ''">{{ dueSoonTasks.length }}</span></template></span>
            </button>
            <template #content>
              <div class="w-80 max-w-[calc(100vw-1.5rem)] rounded-md border border-rule bg-panel text-ink">
                <p class="px-3 pt-2.5 text-sm font-semibold">Your tasks</p>
                <div class="max-h-96 overflow-y-auto">
                  <p v-if="!dueSoonTasks.length" class="px-3 pb-3 pt-1 text-sm text-ink-2">Nothing overdue or due this week.</p>
                  <template v-for="g in [{ label: 'Overdue', rows: overdueTasks }, { label: 'This week', rows: weekTasks }]" :key="g.label">
                    <template v-if="g.rows.length">
                      <p class="px-3 pb-1 pt-2 text-[13px] text-ink-2">{{ g.label }}</p>
                      <button
                        v-for="task in g.rows" :key="task.id" type="button"
                        class="block w-full cursor-pointer border-t border-rule px-3 py-2 text-left hover:bg-ground/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan"
                        @click="showReminders = false; navigateTo(`/tasks?open=${task.id}`)"
                      >
                        <span class="block truncate text-sm">{{ task.title }}</span>
                        <span class="block text-[13px]" :class="g.label === 'Overdue' ? 'text-attn-ink' : 'text-ink-2'">{{ taskDueText(task) }}</span>
                      </button>
                    </template>
                  </template>
                </div>
                <button type="button" class="block w-full cursor-pointer border-t border-rule px-3 py-2 text-left text-sm text-plan hover:underline" @click="goToTasks">Open tasks</button>
              </div>
            </template>
          </UPopover>
          <button
            class="flex h-8 w-8 items-center justify-center rounded-full bg-plan hover:opacity-90 transition-colors cursor-pointer"
            title="View profile"
            @click="openProfile"
          >
            <span class="text-xs font-bold text-white">
              {{ user ? user.firstname[0] + user.lastname[0] : '?' }}
            </span>
          </button>
        </div>
      </header>

      <!-- Idle warning banner -->
      <Transition enter-from-class="opacity-0 -translate-y-2" enter-active-class="transition duration-200" leave-to-class="opacity-0 -translate-y-2" leave-active-class="transition duration-200">
        <div v-if="showIdleWarning" class="flex items-center justify-between gap-4 bg-attn px-4 py-2 text-sm text-ink sm:px-6">
          <div class="flex items-center gap-2">
            <UIcon name="i-heroicons-clock" class="h-4 w-4 shrink-0" />
            <span>Nothing has happened for a while, so you'll be signed out in 2 minutes.</span>
          </div>
          <UButton size="xs" color="neutral" variant="solid" class="shrink-0" @click="showIdleWarning = false">
            Stay signed in
          </UButton>
        </div>
      </Transition>

      <!-- Page content -->
      <main class="flex flex-col flex-1 overflow-y-auto bg-ground p-4 sm:p-6">
        <slot />
      </main>
    </div>
  </div>
</template>
