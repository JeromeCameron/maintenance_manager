<script setup lang="ts">
import type { SettingField } from "~/composables/useSettingsMeta"
/**
 * A small record for one row of a settings list (a holiday, a downtime cause, a cost centre…).
 * The page describes the fields and supplies the save and delete calls.
 */

const props = defineProps<{
  title: string
  subtitle?: string
  note?: string
  fields: SettingField[]
  initial: Record<string, unknown>
  isCreate: boolean
  addLabel: string
  save: (body: Record<string, unknown>) => Promise<unknown>
  remove?: () => Promise<unknown>
  deleteText?: string
  /** Why this can't be deleted, if it can't */
  blockDelete?: string
  validate?: (body: Record<string, unknown>) => string | null
}>()
const open = defineModel<boolean>("open", { default: false })
const emit = defineEmits<{ done: [] }>()

const { isAdmin } = useAuth()
const form = ref<Record<string, unknown>>({})
const original = ref("")
const saving = ref(false)
const error = ref<string | null>(null)
const confirmingDelete = ref(false)
const deleting = ref(false)

watch([open, () => props.initial], ([isOpen]) => {
  if (!isOpen) return
  form.value = { ...props.initial }
  original.value = JSON.stringify(form.value)
  error.value = null
  confirmingDelete.value = false
}, { immediate: true })

const visible = computed(() => props.fields.filter((f) => !f.show || f.show(form.value)))
const dirty = computed(() => JSON.stringify(form.value) !== original.value)

async function save() {
  error.value = null
  for (const f of visible.value) {
    const v = form.value[f.key]
    if (f.required && (v == null || (typeof v === "string" && !v.trim()))) { error.value = `Add the ${f.label.toLowerCase()}.`; return }
  }
  const body: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(form.value)) body[k] = typeof v === "string" ? (v.trim() || undefined) : v
  const problem = props.validate?.(body)
  if (problem) { error.value = problem; return }
  saving.value = true
  try {
    await props.save(body)
    emit("done")
    open.value = false
  } catch (e) {
    error.value = (e as { message?: string }).message ?? "That couldn't be saved."
  } finally { saving.value = false }
}
async function confirmDelete() {
  deleting.value = true
  try {
    await props.remove!()
    emit("done")
    open.value = false
  } catch (e) {
    error.value = (e as { message?: string }).message ?? "That couldn't be deleted. Something still uses it."
    confirmingDelete.value = false
  } finally { deleting.value = false }
}
const segBase = "cursor-pointer border-l border-rule px-3 py-1 text-sm transition-colors first:border-l-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan"
</script>

<template>
  <UModal v-model:open="open" :ui="{ content: 'max-w-lg' }">
    <template #content>
      <div class="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-lg bg-panel text-ink">
        <header class="shrink-0 border-b border-rule px-5 pb-3 pt-4">
          <div class="flex items-start gap-3">
            <div class="min-w-0 flex-1">
              <h2 class="font-display text-[1.375rem] font-semibold leading-tight">{{ title }}</h2>
              <p v-if="subtitle" class="mt-0.5 text-[13px] text-ink-2">{{ subtitle }}</p>
              <p v-if="note" class="mt-1 text-sm text-attn-ink">{{ note }}</p>
            </div>
            <UButton variant="ghost" color="neutral" size="sm" icon="i-heroicons-x-mark" aria-label="Close" class="shrink-0" @click="open = false" />
          </div>
        </header>

        <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <div class="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
            <template v-for="f in visible" :key="f.key">
              <UFormField v-if="f.type !== 'switch'" :label="f.label" :required="f.required" :help="f.help" :class="f.wide || f.type === 'textarea' || f.type === 'seg' ? 'sm:col-span-2' : ''">
                <UTextarea v-if="f.type === 'textarea'" v-model="(form[f.key] as string)" :rows="2" autoresize :placeholder="f.placeholder" class="w-full" />
                <USelect v-else-if="f.type === 'select'" v-model="(form[f.key] as string)" :items="(f.options as { label: string; value: string }[])" :placeholder="f.placeholder" class="w-full" />
                <div v-else-if="f.type === 'seg'" class="inline-flex max-w-full flex-wrap overflow-hidden rounded-[4px] border border-rule" role="radiogroup" :aria-label="f.label">
                  <button
                    v-for="o in f.options" :key="String(o.value)" type="button" role="radio" :aria-checked="form[f.key] === o.value"
                    :class="[segBase, form[f.key] === o.value ? 'bg-ink text-panel' : 'text-ink-2 hover:text-ink']"
                    @click="form[f.key] = o.value"
                  >{{ o.label }}</button>
                </div>
                <UInput
                  v-else-if="f.type === 'number'" :model-value="(form[f.key] as number)" type="number" :step="f.step ?? 'any'" :placeholder="f.placeholder" class="w-full"
                  @update:model-value="(v) => (form[f.key] = v === '' || v == null ? undefined : Number(v))"
                />
                <UInput v-else v-model="(form[f.key] as string)" :type="f.type" :disabled="f.fixed && !isCreate" :placeholder="f.placeholder" class="w-full" />
              </UFormField>
              <USwitch
                v-else :model-value="form[f.key] !== false" :label="f.label" :description="f.help" class="sm:col-span-2"
                @update:model-value="(v: boolean) => (form[f.key] = v)"
              />
            </template>
          </div>
          <slot />
          <p v-if="error" class="mt-4 rounded-[4px] bg-down/10 px-3 py-2 text-sm text-down" role="alert">{{ error }}</p>
        </div>

        <footer v-if="confirmingDelete" class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-rule bg-down/10 px-5 py-3">
          <p class="text-sm">{{ deleteText ?? "Delete this? It can't be recovered." }}</p>
          <div class="flex gap-2">
            <UButton variant="ghost" color="neutral" @click="confirmingDelete = false">Keep it</UButton>
            <UButton color="error" :loading="deleting" @click="confirmDelete">Delete</UButton>
          </div>
        </footer>
        <footer v-else class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-rule px-5 py-3">
          <span class="min-w-0">
            <UButton v-if="!isCreate && isAdmin && remove && !blockDelete" variant="ghost" color="error" @click="confirmingDelete = true">Delete</UButton>
            <span v-else-if="!isCreate && blockDelete" class="text-[13px] text-ink-2">{{ blockDelete }}</span>
          </span>
          <div class="flex gap-2">
            <UButton variant="ghost" color="neutral" @click="open = false">Cancel</UButton>
            <UButton v-if="isCreate" :loading="saving" @click="save">{{ addLabel }}</UButton>
            <UButton v-else :variant="dirty ? 'solid' : 'outline'" :color="dirty ? 'primary' : 'neutral'" :loading="saving" @click="dirty ? save() : (open = false)">{{ dirty ? "Save changes" : "Done" }}</UButton>
          </div>
        </footer>
      </div>
    </template>
  </UModal>
</template>
