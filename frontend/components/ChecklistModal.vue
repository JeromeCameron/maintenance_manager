<script setup lang="ts">
import type { InspectionTemplate, InspectionTemplateItem } from "~/types"

/**
 * One inspection checklist and its questions, edited on one page: reorder, mark critical,
 * group, add and remove. Nothing is saved until Save changes.
 */
const props = defineProps<{ templateId: number | null }>()
const open = defineModel<boolean>("open", { default: false })
const emit = defineEmits<{ saved: [] }>()

const { isAdmin } = useAuth()
const { getTemplates, createTemplate, updateTemplate, removeTemplate, getAllItems, createItem, updateItem, removeItem, getAll: getInspections } = useInspections()
const [{ data: templates }, { data: allItems }, { data: inspections }] = await Promise.all([
  useAsyncData("insp-templates", () => getTemplates()),
  useAsyncData("insp-items", () => getAllItems()),
  useAsyncData("inspections", () => getInspections()),
])

type Q = InspectionTemplateItem & { key: string }
const currentId = ref<number | null>(null)
const isCreate = computed(() => currentId.value == null)
const form = ref<Partial<InspectionTemplate>>({})
const original = ref("")
const questions = ref<Q[]>([])
const removed = ref<number[]>([])
const newQuestion = ref("")
const newCategory = ref("")
const saving = ref(false)
const error = ref<string | null>(null)
const confirmingDelete = ref(false)
const deleting = ref(false)
let seq = 0

watch([open, () => props.templateId], ([isOpen, id]) => {
  if (!isOpen) return
  error.value = null
  confirmingDelete.value = false
  removed.value = []
  newQuestion.value = ""
  currentId.value = id ?? null
  const t = (templates.value ?? []).find((x) => x.id === id)
  form.value = t ? { ...t } : { active: true, frequency: "daily", asset_type: "baler" }
  questions.value = (allItems.value ?? []).filter((i) => id != null && i.template_id === id)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.id ?? 0) - (b.id ?? 0))
    .map((i) => ({ ...i, key: `q${i.id}` }))
  newCategory.value = questions.value[questions.value.length - 1]?.category ?? ""
  original.value = snapshot()
}, { immediate: true })

function snapshot() { return JSON.stringify([form.value, questions.value.map(({ key: _k, ...q }) => q)]) }
const dirty = computed(() => snapshot() !== original.value || removed.value.length > 0)
const used = computed(() => (inspections.value ?? []).filter((i) => i.template_id === currentId.value && currentId.value != null).length)
const critical = computed(() => questions.value.filter((q) => q.is_critical).length)
const categories = computed(() => [...new Set(questions.value.map((q) => q.category).filter(Boolean))] as string[])

const title = computed(() => (isCreate.value ? "New checklist" : (templates.value ?? []).find((t) => t.id === currentId.value)?.name ?? "Checklist"))
const subtitle = computed(() => {
  const f = form.value
  const kind = machineKindPlural[f.asset_type ?? ""] ?? "Machines"
  const bits = [`${kind}, ${checkFrequencyLabel[f.frequency ?? ""] ?? ""}`, `${questions.value.length} ${questions.value.length === 1 ? "question" : "questions"}${critical.value ? `, ${critical.value} critical` : ""}`]
  if (!isCreate.value) bits.push(used.value ? `Used on ${used.value} ${used.value === 1 ? "inspection" : "inspections"}` : "Not used yet")
  if (f.active === false) bits.push("Switched off")
  return `${finSentences(bits)}.`
})
const criticalNote = computed(() => questions.value.length >= 4 && critical.value / questions.value.length > 0.6
  ? `${critical.value} of ${questions.value.length} questions are critical. A failed critical question suggests failing the whole inspection, so keep this for faults that should stop the machine.`
  : "")

function move(i: number, by: number) {
  const j = i + by
  if (j < 0 || j >= questions.value.length) return
  const list = [...questions.value]
  ;[list[i], list[j]] = [list[j], list[i]]
  questions.value = list
}
function drop(i: number) {
  const q = questions.value[i]
  if (q.id) removed.value.push(q.id)
  questions.value = questions.value.filter((_, k) => k !== i)
}
function add() {
  const text = newQuestion.value.trim()
  if (!text) return
  questions.value = [...questions.value, { key: `n${++seq}`, question: text, category: newCategory.value.trim() || undefined, is_critical: false, template_id: currentId.value ?? undefined }]
  newQuestion.value = ""
}

async function save() {
  error.value = null
  const f = form.value
  if (!f.name?.trim()) { error.value = "Name the checklist."; return }
  if (!questions.value.length) { error.value = "Add at least one question."; return }
  saving.value = true
  try {
    const body = { ...f, name: f.name.trim(), notes: f.notes?.trim() || undefined } as InspectionTemplate
    const t = isCreate.value ? await createTemplate(body) : await updateTemplate(currentId.value!, body)
    const tid = t.id ?? currentId.value!
    const before = new Map((allItems.value ?? []).filter((i) => i.template_id === tid).map((i) => [i.id, i]))
    for (const id of removed.value) await removeItem(id)
    for (const [n, q] of questions.value.entries()) {
      const { key: _k, ...item } = q
      const payload = { ...item, template_id: tid, order: n + 1, question: item.question.trim() } as InspectionTemplateItem
      if (!item.id) await createItem(payload)
      else {
        const b = before.get(item.id)
        if (!b || b.question !== payload.question || b.is_critical !== payload.is_critical || (b.category ?? "") !== (payload.category ?? "") || b.order !== payload.order) await updateItem(item.id, payload)
      }
    }
    emit("saved")
    open.value = false
  } catch (e) {
    error.value = (e as { message?: string }).message ?? "The checklist couldn't be saved. A removed question may already have answers; switch the checklist off instead."
  } finally { saving.value = false }
}
async function confirmDelete() {
  deleting.value = true
  try {
    await removeTemplate(currentId.value!)
    emit("saved")
    open.value = false
  } catch (e) {
    error.value = (e as { message?: string }).message ?? "The checklist couldn't be deleted."
    confirmingDelete.value = false
  } finally { deleting.value = false }
}
const segBase = "cursor-pointer border-l border-rule px-3 py-1 text-sm transition-colors first:border-l-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan"
const iconBtn = "cursor-pointer rounded-[3px] p-1 text-ink-2 hover:bg-ground hover:text-ink disabled:cursor-default disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-plan"
</script>

<template>
  <UModal v-model:open="open" :ui="{ content: 'max-w-2xl' }">
    <template #content>
      <div class="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-lg bg-panel text-ink">
        <header class="shrink-0 border-b border-rule px-5 pb-3 pt-4">
          <div class="flex items-start gap-3">
            <div class="min-w-0 flex-1">
              <h2 class="font-display text-[1.375rem] font-semibold leading-tight">{{ title }}</h2>
              <p class="mt-0.5 text-[13px] text-ink-2">{{ subtitle }}</p>
              <p v-if="criticalNote" class="mt-1 text-sm text-attn-ink">{{ criticalNote }}</p>
            </div>
            <UButton variant="ghost" color="neutral" size="sm" icon="i-heroicons-x-mark" aria-label="Close" class="shrink-0" @click="open = false" />
          </div>
        </header>

        <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <div class="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
            <UFormField label="Name" required class="sm:col-span-2"><UInput v-model="form.name" placeholder="Daily baler check" class="w-full" /></UFormField>
            <UFormField label="For">
              <USelect v-model="form.asset_type" :items="machineKinds.map((k) => ({ label: machineKindPlural[k], value: k }))" class="w-full" />
            </UFormField>
            <UFormField label="How often">
              <div class="inline-flex overflow-hidden rounded-[4px] border border-rule" role="radiogroup" aria-label="How often">
                <button
                  v-for="f in ['daily', 'weekly', 'monthly']" :key="f" type="button" role="radio" :aria-checked="form.frequency === f"
                  :class="[segBase, form.frequency === f ? 'bg-ink text-panel' : 'text-ink-2 hover:text-ink']"
                  @click="form.frequency = f as InspectionTemplate['frequency']"
                >{{ f.charAt(0).toUpperCase() + f.slice(1) }}</button>
              </div>
            </UFormField>
            <UFormField label="Notes" class="sm:col-span-2"><UTextarea v-model="form.notes" :rows="1" autoresize placeholder="Who does it and when" class="w-full" /></UFormField>
            <USwitch :model-value="form.active !== false" label="In use" description="Switched-off checklists can't be started, but their past inspections stay." class="sm:col-span-2" @update:model-value="(v: boolean) => (form.active = v)" />
          </div>

          <h3 class="mt-5 border-t border-ink pt-3 font-display text-base font-semibold">Questions</h3>
          <p class="text-[13px] text-ink-2">Asked in this order. Critical questions are the ones that should stop the machine if they fail.</p>
          <ol class="mt-2">
            <li v-for="(q, i) in questions" :key="q.key" class="flex flex-wrap items-start gap-2 border-t border-rule py-2">
              <span class="w-6 shrink-0 pt-1.5 text-right text-[13px] text-ink-2 tabular-nums">{{ i + 1 }}</span>
              <div class="min-w-0 flex-1 basis-60">
                <UInput v-model="q.question" variant="none" class="w-full" :ui="{ base: 'px-1 hover:bg-ground/60 focus:bg-ground/60' }" :aria-label="`Question ${i + 1}`" />
                <UInput v-model="q.category" variant="none" size="xs" placeholder="Group" class="w-40" :ui="{ base: 'px-1 text-ink-2 hover:bg-ground/60 focus:bg-ground/60' }" :aria-label="`Group for question ${i + 1}`" />
              </div>
              <div class="flex shrink-0 items-center gap-1 pl-8 sm:pl-0">
                <button
                  type="button" :aria-pressed="q.is_critical"
                  class="cursor-pointer rounded-[4px] border px-2 py-0.5 text-[13px] focus-visible:outline-2 focus-visible:outline-plan"
                  :class="q.is_critical ? 'border-down bg-down text-white' : 'border-rule text-ink-2 hover:text-ink'"
                  @click="q.is_critical = !q.is_critical"
                >Critical</button>
                <button type="button" :class="iconBtn" :disabled="i === 0" :aria-label="`Move question ${i + 1} up`" @click="move(i, -1)"><UIcon name="i-heroicons-arrow-up" class="h-4 w-4" /></button>
                <button type="button" :class="iconBtn" :disabled="i === questions.length - 1" :aria-label="`Move question ${i + 1} down`" @click="move(i, 1)"><UIcon name="i-heroicons-arrow-down" class="h-4 w-4" /></button>
                <button type="button" :class="iconBtn" :aria-label="`Remove question ${i + 1}`" @click="drop(i)"><UIcon name="i-heroicons-x-mark" class="h-4 w-4" /></button>
              </div>
            </li>
          </ol>
          <form class="flex flex-wrap items-end gap-2 border-t border-rule pt-2" @submit.prevent="add">
            <UFormField label="Add a question" class="min-w-0 flex-1 basis-64"><UInput v-model="newQuestion" placeholder="Are the platen guides worn?" class="w-full" /></UFormField>
            <UFormField label="Group" class="w-40">
              <UInputMenu v-model="newCategory" :items="categories" create-item placeholder="Optional" class="w-full" @create="(v: string) => (newCategory = v)" />
            </UFormField>
            <UButton type="submit" variant="outline" color="neutral" :disabled="!newQuestion.trim()">Add</UButton>
          </form>
          <p v-if="removed.length" class="mt-2 text-[13px] text-attn-ink">{{ removed.length }} {{ removed.length === 1 ? "question" : "questions" }} will be removed when you save.</p>
          <p v-if="error" class="mt-4 rounded-[4px] bg-down/10 px-3 py-2 text-sm text-down" role="alert">{{ error }}</p>
        </div>

        <footer v-if="confirmingDelete" class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-rule bg-down/10 px-5 py-3">
          <p class="text-sm">Delete this checklist and its questions?</p>
          <div class="flex gap-2">
            <UButton variant="ghost" color="neutral" @click="confirmingDelete = false">Keep it</UButton>
            <UButton color="error" :loading="deleting" @click="confirmDelete">Delete checklist</UButton>
          </div>
        </footer>
        <footer v-else class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-rule px-5 py-3">
          <span>
            <UButton v-if="!isCreate && isAdmin && !used" variant="ghost" color="error" @click="confirmingDelete = true">Delete</UButton>
            <span v-else-if="!isCreate && used" class="text-[13px] text-ink-2">Used on inspections, so switch it off instead of deleting.</span>
          </span>
          <div class="flex gap-2">
            <UButton variant="ghost" color="neutral" @click="open = false">Cancel</UButton>
            <UButton v-if="isCreate" :loading="saving" @click="save">Add checklist</UButton>
            <UButton v-else :variant="dirty ? 'solid' : 'outline'" :color="dirty ? 'primary' : 'neutral'" :loading="saving" @click="dirty ? save() : (open = false)">{{ dirty ? "Save changes" : "Done" }}</UButton>
          </div>
        </footer>
      </div>
    </template>
  </UModal>
</template>
