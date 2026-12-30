<script setup lang="ts">
import type { AutoPmStatus } from "~/types"

/** Whether PM work orders are raised each morning, how early, and what the next run would raise. */
const { isAdmin } = useAuth()
const { getAutoPm, saveAutoPm } = useMaintenance()
const { getAll: getAssets } = useAssets()

const [{ data: status }, { data: assets }] = await Promise.all([
  useAsyncData("auto-pm", () => getAutoPm()),
  useAsyncData("assets", () => getAssets()),
])
const machine = (id: string) => (assets.value ?? []).find((a) => a.asset_id === id)?.alias || id

const enabled = ref(false)
const notice = ref<number | string>(7)
watch(status, (s) => { if (s) { enabled.value = s.enabled; notice.value = s.notice_days } }, { immediate: true })
const dirty = computed(() => !!status.value && (enabled.value !== status.value.enabled || Number(notice.value) !== status.value.notice_days))
const saving = ref(false)
const error = ref<string | null>(null)
async function save() {
  const days = Number(notice.value)
  error.value = null
  if (notice.value === "" || !Number.isInteger(days) || days < 0 || days > 60) { error.value = "Days' notice has to be a whole number from 0 to 60."; return }
  saving.value = true
  try { status.value = await saveAutoPm({ enabled: enabled.value, notice_days: days }) }
  catch (e) { error.value = apiErrorText(e, "The change couldn't be saved.") }
  finally { saving.value = false }
}

const rows = computed(() => status.value?.preview ?? [])
const stateText = computed(() => {
  const s = status.value
  if (!s) return ""
  if (!s.enabled) return "Off. Work orders are only made by hand."
  if (!s.server_ready) return "Switched on here, but this server isn't set up to run it yet, so nothing will be raised."
  return `On. Work orders are raised each morning after 5 am.${s.last_run ? ` Last run ${woShortDate(s.last_run)}.` : ""}`
})
function dueText(s: AutoPmStatus["preview"][number]) {
  const late = woDaysBetween(woParseDay(s.next_service)!, woToday())
  return late > 0 ? `${woSpan(late)} late` : `Due ${woShortDate(s.next_service)}`
}
</script>

<template>
  <div>
    <div class="px-3 py-3">
      <p v-if="!status" class="text-sm text-down" role="alert">These settings couldn't be loaded.</p>
      <template v-else>
        <p class="text-sm" :class="status.enabled && !status.server_ready ? 'text-attn-ink' : ''">{{ stateText }}</p>
        <form class="mt-3 flex flex-wrap items-end gap-x-6 gap-y-3" @submit.prevent="save">
          <USwitch v-model="enabled" label="Raise PM work orders automatically" :disabled="!isAdmin" class="pb-1.5" />
          <UFormField label="Days' notice"><UInput v-model="notice" type="number" min="0" max="60" class="w-24" :disabled="!isAdmin" /></UFormField>
          <UButton v-if="isAdmin" type="submit" :loading="saving" :disabled="!dirty">Save changes</UButton>
        </form>
        <p v-if="error" class="mt-3 rounded-[4px] bg-down/10 px-3 py-2 text-sm text-down" role="alert">{{ error }}</p>
        <p class="mt-3 text-[13px] text-ink-2">Daily services and ones done by operators are left out, and so are paused schedules and any with an open work order. Short services, such as weekly ones, are raised no earlier than halfway to their due date.</p>
      </template>
    </div>
    <template v-if="status">
      <h3 class="border-t border-rule px-3 pb-1.5 pt-2.5 text-[13px] text-ink-2">{{ status.enabled && status.server_ready ? "Next run would raise" : "Would be raised if it ran now" }}, {{ rows.length }}</h3>
      <ul>
        <li v-for="r in rows" :key="r.asset_pm_id" class="flex items-center gap-3 border-t border-rule px-3 py-2.5">
          <span class="min-w-0 flex-1">
            <span class="block text-[14px]">{{ machine(r.asset_id) }}</span>
            <span class="block text-[13px] text-ink-2">{{ r.title }}</span>
          </span>
          <span class="shrink-0 text-sm" :class="r.next_service < woTodayIso() ? 'text-attn-ink' : 'text-ink-2'">{{ dueText(r) }}</span>
        </li>
      </ul>
      <p v-if="!rows.length" class="border-t border-rule px-3 py-6 text-center text-sm text-ink-2">Nothing needs a work order right now.</p>
    </template>
  </div>
</template>
