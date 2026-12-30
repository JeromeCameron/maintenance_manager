<script setup lang="ts">
import type { Task, User } from "~/types"

/**
 * One person who can sign in: who they are, what their role lets them do, and whether they
 * can sign in at all. The password field only appears when one is being set.
 */
const props = defineProps<{ userId: number | null }>()
const open = defineModel<boolean>("open", { default: false })
const emit = defineEmits<{ saved: [u: User]; deleted: [id: number] }>()

const { user: me, isAdmin } = useAuth()
const { getAll, getOne, create, update, remove } = useUsers()
const { getAll: getTasks } = useTasks()

const [{ data: users }, { data: tasks }] = await Promise.all([
  useAsyncData("users-select", () => getAll()),
  useAsyncData("tasks", () => getTasks().catch(() => [] as Task[])),
])

// ── State ──────────────────────────────────────────────────────
const currentId = ref<number | null>(null)
const isCreate = computed(() => currentId.value == null)
const isMe = computed(() => currentId.value != null && currentId.value === me.value?.user_id)
const form = ref<Partial<User>>({ role: "user", active: true, show_your_day: true })
const original = ref<Partial<User>>({})
const settingPassword = ref(false)
const password = ref("")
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
    const { password: _, ...rest } = await getOne(id)
    form.value = { ...rest }
    original.value = { ...rest }
  } catch {
    loadError.value = "This person couldn't be loaded."
  } finally { loading.value = false }
}

watch([open, () => props.userId], ([isOpen, id]) => {
  if (!isOpen) return
  error.value = null
  confirmingDelete.value = false
  password.value = ""
  currentId.value = id ?? null
  settingPassword.value = id == null
  if (id == null) { form.value = { role: "user", active: true, show_your_day: true }; original.value = { ...form.value } }
  else load(id)
}, { immediate: true })

// ── Header words ───────────────────────────────────────────────
const title = computed(() => (isCreate.value ? "New person" : `${original.value.firstname ?? ""} ${original.value.lastname ?? ""}`.trim() || original.value.username || "Person"))
const theirTasks = computed(() => (tasks.value ?? []).filter((t) => t.assigned_to === currentId.value && currentId.value != null))
const subtitle = computed(() => {
  if (isCreate.value) return "Someone who signs in to log and follow up maintenance work."
  const o = original.value
  const openN = theirTasks.value.filter(taskIsOpen).length
  const doneN = theirTasks.value.filter((t) => t.status === "completed").length
  return `${finSentences([
    userRoleLabel[o.role ?? "user"],
    o.active === false ? "Can't sign in" : "Can sign in",
    openN ? `${openN} open ${openN === 1 ? "task" : "tasks"}` : "",
    doneN ? `${doneN} ${doneN === 1 ? "task" : "tasks"} done` : "",
    isMe.value ? "This is you" : "",
  ])}.`
})
const admins = computed(() => (users.value ?? []).filter((u) => u.role === "admin" && u.active !== false))
// The last admin who can sign in can't be demoted, switched off or deleted, or nobody could manage people
const lastAdmin = computed(() => !isCreate.value && original.value.role === "admin" && original.value.active !== false && admins.value.length <= 1)

// ── Saving ─────────────────────────────────────────────────────
const dirty = computed(() => JSON.stringify(form.value) !== JSON.stringify(original.value) || !!password.value)
async function save() {
  error.value = null
  const f = form.value
  if (!f.firstname?.trim() || !f.lastname?.trim()) { error.value = "Add their first and last name."; return }
  if (!f.username?.trim()) { error.value = "Add a username for them to sign in with."; return }
  if (/\s/.test(f.username.trim())) { error.value = "Usernames can't have spaces."; return }
  if (!f.email?.trim() || !/^\S+@\S+\.\S+$/.test(f.email.trim())) { error.value = "Add an email address that works."; return }
  const taken = (users.value ?? []).find((u) => u.id !== currentId.value && u.username.toLowerCase() === f.username!.trim().toLowerCase())
  if (taken) { error.value = `${taken.firstname} ${taken.lastname} already uses the username ${taken.username}.`; return }
  if (isCreate.value && !password.value) { error.value = "Set a password for them to sign in with the first time."; return }
  if (password.value && password.value.length < 8) { error.value = "Passwords need at least 8 characters."; return }
  if (lastAdmin.value && (f.role !== "admin" || f.active === false)) { error.value = "This is the only admin who can sign in. Make someone else an admin first."; return }
  saving.value = true
  try {
    const body = { ...f, firstname: f.firstname.trim(), lastname: f.lastname.trim(), username: f.username.trim(), email: f.email.trim() } as User
    if (password.value) body.password = password.value
    else delete (body as Partial<User>).password
    const saved = isCreate.value ? await create(body) : await update(currentId.value!, body)
    if (isMe.value && me.value) me.value = { ...me.value, show_your_day: saved.show_your_day }
    emit("saved", saved)
    open.value = false
  } catch (e) {
    error.value = (e as { message?: string }).message ?? "The person couldn't be saved."
  } finally { saving.value = false }
}
async function confirmDelete() {
  deleting.value = true
  try {
    await remove(currentId.value!)
    emit("deleted", currentId.value!)
    open.value = false
  } catch (e) {
    error.value = (e as { message?: string }).message ?? "This person couldn't be deleted. Switch off their sign-in instead."
    confirmingDelete.value = false
  } finally { deleting.value = false }
}

const roles: User["role"][] = ["admin", "user", "moderator"]
const segBase = "cursor-pointer border-l border-rule px-3 py-1 text-sm transition-colors first:border-l-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan disabled:cursor-not-allowed disabled:opacity-50"
</script>

<template>
  <UModal v-model:open="open" :ui="{ content: 'max-w-lg' }">
    <template #content>
      <div class="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-lg bg-panel text-ink">
        <header class="shrink-0 border-b border-rule px-5 pb-3 pt-4">
          <div class="flex items-start gap-3">
            <div class="min-w-0 flex-1">
              <h2 class="font-display text-[1.375rem] font-semibold leading-tight">{{ title }}</h2>
              <p v-if="!loading && !loadError" class="mt-0.5 text-[13px] text-ink-2">{{ subtitle }}</p>
            </div>
            <UButton variant="ghost" color="neutral" size="sm" icon="i-heroicons-x-mark" aria-label="Close" class="shrink-0" @click="open = false" />
          </div>
        </header>

        <div v-if="loading" class="flex min-h-48 flex-1 items-center justify-center text-sm text-ink-2">Loading…</div>
        <div v-else-if="loadError" class="flex min-h-48 flex-1 flex-col items-center justify-center gap-2 px-6 text-center text-sm">
          <p>{{ loadError }}</p>
          <UButton variant="outline" color="neutral" size="sm" @click="load(currentId!)">Try again</UButton>
        </div>

        <template v-else>
          <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <UFormField label="Role">
              <div class="inline-flex overflow-hidden rounded-[4px] border border-rule" role="radiogroup" aria-label="Role">
                <button
                  v-for="r in roles" :key="r" type="button" role="radio" :aria-checked="form.role === r"
                  :disabled="!isAdmin"
                  :class="[segBase, form.role === r ? 'bg-ink text-panel' : 'text-ink-2 hover:text-ink']"
                  @click="form.role = r"
                >{{ userRoleLabel[r] }}</button>
              </div>
              <template #help>{{ userRoleMeans[form.role ?? "user"] }}</template>
            </UFormField>
            <p v-if="lastAdmin" class="mt-1 text-[13px] text-attn-ink">The only admin who can sign in, so this role can't change until someone else is an admin.</p>

            <div class="mt-4 grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
              <UFormField label="First name" required><UInput v-model="form.firstname" class="w-full" /></UFormField>
              <UFormField label="Last name" required><UInput v-model="form.lastname" class="w-full" /></UFormField>
              <UFormField label="Username" required help="What they type to sign in."><UInput v-model="form.username" autocomplete="off" placeholder="adavis" class="w-full" /></UFormField>
              <UFormField label="Email" required><UInput v-model="form.email" type="email" class="w-full" /></UFormField>
            </div>

            <div class="mt-4">
              <USwitch
                :model-value="form.active !== false" :disabled="!isAdmin || isMe"
                label="Can sign in"
                :description="isMe ? 'You can\'t switch off your own sign-in.' : form.active === false ? 'Their account and history stay, but they can\'t sign in.' : 'Switch this off when someone leaves, rather than deleting them.'"
                @update:model-value="(v: boolean) => (form.active = v)"
              />
            </div>

            <div class="mt-4">
              <USwitch
                :model-value="form.show_your_day !== false" :disabled="!isAdmin"
                label="Show Your day at sign-in"
                description="A summary of their tasks and the services due, once a day. Switching it off also takes its button off their dashboard."
                @update:model-value="(v: boolean) => (form.show_your_day = v)"
              />
            </div>

            <div class="mt-4 border-t border-rule pt-3">
              <template v-if="settingPassword">
                <UFormField :label="isCreate ? 'Password' : 'New password'" :required="isCreate" help="At least 8 characters. Tell them to change it after they sign in.">
                  <UInput v-model="password" type="password" autocomplete="new-password" class="w-full" />
                </UFormField>
                <button v-if="!isCreate" type="button" class="mt-1 cursor-pointer text-[13px] text-ink-2 hover:underline" @click="settingPassword = false; password = ''">Keep their current password</button>
              </template>
              <button v-else-if="isAdmin" type="button" class="cursor-pointer text-sm text-plan hover:underline" @click="settingPassword = true">Set a new password</button>
            </div>

            <p v-if="error" class="mt-4 rounded-[4px] bg-down/10 px-3 py-2 text-sm text-down" role="alert">{{ error }}</p>
          </div>

          <footer v-if="confirmingDelete" class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-rule bg-down/10 px-5 py-3">
            <p class="text-sm">Delete {{ title }}? Switching off their sign-in keeps their history.</p>
            <div class="flex gap-2">
              <UButton variant="ghost" color="neutral" @click="confirmingDelete = false">Keep them</UButton>
              <UButton color="error" :loading="deleting" @click="confirmDelete">Delete person</UButton>
            </div>
          </footer>
          <footer v-else class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-rule px-5 py-3">
            <UButton v-if="!isCreate && isAdmin && !isMe && !lastAdmin" variant="ghost" color="error" @click="confirmingDelete = true">Delete</UButton>
            <span v-else />
            <div class="flex gap-2">
              <UButton variant="ghost" color="neutral" @click="open = false">Cancel</UButton>
              <UButton v-if="isCreate" :loading="saving" @click="save">Add person</UButton>
              <UButton v-else :variant="dirty ? 'solid' : 'outline'" :color="dirty ? 'primary' : 'neutral'" :loading="saving" @click="dirty ? save() : (open = false)">{{ dirty ? "Save changes" : "Done" }}</UButton>
            </div>
          </footer>
        </template>
      </div>
    </template>
  </UModal>
</template>
