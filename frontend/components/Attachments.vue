<script setup lang="ts">
import type { Attachment, AttachmentOwner } from "~/types"

/**
 * The photos and files on one record. Changes save straight away. While the record is still
 * being created (`id` is null) they wait here; the parent calls `sendWaiting(id)` once it's saved.
 */
const props = defineProps<{ owner: AttachmentOwner; id: number | string | null }>()

const { user, isAdmin, canWrite } = useAuth()
const { list, add, remove, getFile } = useAttachments()

/** The parent can read these, to count them or show them elsewhere. */
const files = defineModel<Attachment[]>("files", { default: () => [] })
const waiting = ref<File[]>([])
const loading = ref(false)
const loadError = ref(false)
const busy = ref("")
const errors = ref<string[]>([])

async function load() {
  const id = props.id
  if (id == null) { files.value = []; return }
  loading.value = true
  loadError.value = false
  try {
    const found = await list(props.owner, id)
    if (id === props.id) files.value = found
  } catch { if (id === props.id) loadError.value = true }
  finally { if (id === props.id) loading.value = false }
}
watch(() => props.id, (id, before) => {
  errors.value = []
  // Just created: sendWaiting() loads the list once they're up
  if (before == null && id != null && waiting.value.length) return
  waiting.value = []
  files.value = []
  load()
}, { immediate: true })

const photos = computed(() => files.value.filter((f) => f.content_type.startsWith("image/")))
const documents = computed(() => files.value.filter((f) => !f.content_type.startsWith("image/")))
/** On a work order, says when a file belongs to its issue or invoice instead. */
const from = (f: Attachment) => props.owner !== "work_order_id" || f.work_order_id ? "" : f.issue_id ? "From the issue" : "From the invoice"
const line = (f: Attachment) => [from(f), `${from(f) ? "added" : "Added"} ${woShortDate(f.uploaded_at)}${f.uploaded_by_name ? ` by ${f.uploaded_by_name}` : ""}`, attachmentSize(f.size)].filter(Boolean).join(", ")
const canDelete = (f: Attachment) => !from(f) && canWrite.value && (isAdmin.value || f.uploaded_by === user.value?.user_id)

// ── Adding ─────────────────────────────────────────────────────
const picker = ref<HTMLInputElement | null>(null)
const camera = ref<HTMLInputElement | null>(null)
async function picked(e: Event) {
  const input = e.target as HTMLInputElement
  const chosen = [...(input.files ?? [])]
  input.value = "" // so the same file can be chosen again
  if (!chosen.length) return
  errors.value = []
  if (props.id == null) waiting.value.push(...chosen)
  else await send(props.id, chosen)
}
/** Sends them one at a time. True when all of them went. */
async function send(id: number | string, chosen: File[]): Promise<boolean> {
  const failed: string[] = []
  for (const [i, file] of chosen.entries()) {
    busy.value = chosen.length === 1 ? `Adding ${file.name}…` : `Adding ${i + 1} of ${chosen.length}…`
    try { await add(props.owner, id, await shrinkPhoto(file)) }
    catch (e) { failed.push(apiErrorText(e, `${file.name} couldn't be added. Check your connection and try again.`)) }
  }
  busy.value = ""
  await load()
  errors.value = failed
  return !failed.length
}
async function sendWaiting(id: number | string): Promise<boolean> {
  const chosen = waiting.value
  waiting.value = []
  return chosen.length ? send(id, chosen) : true
}

// ── Opening ────────────────────────────────────────────────────
const viewing = ref<Attachment | null>(null)
const showPhoto = ref(false)
const photoUrl = ref("")
const photoError = ref(false)
const confirming = ref<number | null>(null)
const deleting = ref(false)
function dropPhoto() { if (photoUrl.value) URL.revokeObjectURL(photoUrl.value); photoUrl.value = "" }
async function openPhoto(f: Attachment) {
  dropPhoto()
  viewing.value = f
  photoError.value = false
  confirming.value = null
  showPhoto.value = true
  try {
    const url = URL.createObjectURL(await getFile(f.id))
    if (viewing.value?.id === f.id && showPhoto.value) photoUrl.value = url
    else URL.revokeObjectURL(url)
  } catch { if (viewing.value?.id === f.id) photoError.value = true }
}
watch(showPhoto, (s) => { if (!s) dropPhoto() })
onUnmounted(dropPhoto)
const place = computed(() => photos.value.findIndex((p) => p.id === viewing.value?.id))
function step(n: number) { const next = photos.value[place.value + n]; if (next) openPhoto(next) }

/** False when it couldn't be opened. */
async function openDocument(f: Attachment): Promise<boolean> {
  errors.value = []
  // A PDF opens in a new tab, which has to be opened now or the browser blocks it
  const tab = f.content_type === "application/pdf" ? window.open("", "_blank") : null
  try {
    const url = URL.createObjectURL(await getFile(f.id))
    if (tab) tab.location.href = url
    else {
      const a = document.createElement("a")
      a.href = url
      a.download = f.file_name
      a.click()
    }
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
    return true
  } catch {
    tab?.close()
    errors.value = [`${f.file_name} couldn't be opened. Try again.`]
    return false
  }
}

const openFile = (f: Attachment) => f.content_type.startsWith("image/") ? openPhoto(f) : openDocument(f)
defineExpose({ sendWaiting, openFile, reload: load })

async function confirmDelete(f: Attachment) {
  deleting.value = true
  errors.value = []
  try {
    await remove(f.id)
    files.value = files.value.filter((x) => x.id !== f.id)
  } catch (e) { errors.value = [apiErrorText(e, `${f.file_name} couldn't be deleted. Try again.`)] }
  finally {
    deleting.value = false
    confirming.value = null
    showPhoto.value = false
  }
}
</script>

<template>
  <div>
    <div v-if="canWrite" class="flex flex-wrap items-center gap-2">
      <UButton variant="outline" color="neutral" size="sm" icon="i-heroicons-camera" class="hidden [@media(pointer:coarse)]:inline-flex" :disabled="!!busy" @click="camera?.click()">Take a photo</UButton>
      <UButton variant="outline" color="neutral" size="sm" icon="i-heroicons-paper-clip" :disabled="!!busy" @click="picker?.click()">Add photos or files</UButton>
      <span class="text-[13px] text-ink-2" aria-live="polite">{{ busy || `Photos, PDF, Word or Excel, up to ${ATTACHMENT_MAX_MB} MB each` }}</span>
      <input ref="camera" type="file" accept="image/*" capture="environment" class="hidden" aria-label="Take a photo" @change="picked">
      <input ref="picker" type="file" multiple :accept="ATTACHMENT_ACCEPT" class="hidden" aria-label="Add photos or files" @change="picked">
    </div>
    <div v-if="errors.length" class="mt-3 rounded-[4px] bg-down/10 px-3 py-2 text-sm text-down" role="alert">
      <p v-for="e in errors" :key="e">{{ e }}</p>
    </div>

    <ul v-if="waiting.length" class="mt-3 text-sm" aria-label="Added when you save">
      <li v-for="(f, i) in waiting" :key="i" class="flex items-center gap-2 border-t border-rule py-1.5">
        <span class="min-w-0 flex-1 truncate">{{ f.name }}</span>
        <span class="shrink-0 text-[13px] text-ink-2">Added when you save</span>
        <UButton variant="ghost" color="neutral" size="xs" icon="i-heroicons-x-mark" :aria-label="`Remove ${f.name}`" :disabled="!!busy" @click="waiting.splice(i, 1)" />
      </li>
    </ul>

    <p v-if="loading && !files.length" class="mt-3 text-sm text-ink-2">Loading…</p>
    <p v-else-if="loadError" class="mt-3 text-sm" role="alert">Photos and files couldn't be loaded. <button type="button" class="cursor-pointer text-plan hover:underline" @click="load">Try again</button></p>
    <p v-else-if="id != null && !files.length && !busy" class="mt-3 text-sm text-ink-2">No photos or files yet.</p>

    <ul v-if="photos.length" class="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))]" aria-label="Photos">
      <li v-for="f in photos" :key="f.id">
        <button type="button" class="block w-full cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plan" :aria-label="`Open ${f.file_name}`" @click="openPhoto(f)">
          <img :src="f.thumbnail ?? undefined" :alt="f.file_name" class="aspect-square w-full rounded-[4px] border border-rule bg-ground object-cover">
          <span class="mt-1 block truncate text-[12px] text-ink-2">{{ from(f) || woShortDate(f.uploaded_at) }}</span>
        </button>
      </li>
    </ul>

    <ul v-if="documents.length" class="mt-3 text-sm" aria-label="Files">
      <li v-for="f in documents" :key="f.id" class="flex items-center gap-2 border-t border-rule py-2">
        <button type="button" class="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left hover:text-plan focus-visible:outline-2 focus-visible:outline-plan" @click="openDocument(f)">
          <UIcon name="i-heroicons-document-text" class="h-5 w-5 shrink-0 text-ink-2" />
          <span class="min-w-0 flex-1">
            <span class="block truncate">{{ f.file_name }}</span>
            <span class="block truncate text-[13px] text-ink-2">{{ line(f) }}</span>
          </span>
          <UIcon name="i-heroicons-eye" class="h-4 w-4 shrink-0 text-ink-2" />
        </button>
        <template v-if="canDelete(f)">
          <template v-if="confirming === f.id">
            <UButton size="xs" color="error" :loading="deleting" @click="confirmDelete(f)">Delete</UButton>
            <UButton size="xs" variant="ghost" color="neutral" @click="confirming = null">Keep</UButton>
          </template>
          <UButton v-else variant="ghost" color="neutral" size="xs" icon="i-heroicons-trash" :aria-label="`Delete ${f.file_name}`" @click="confirming = f.id" />
        </template>
      </li>
    </ul>

    <UModal v-model:open="showPhoto" :title="viewing?.file_name" :description="viewing ? line(viewing) : ''" :ui="{ content: 'max-w-4xl' }">
      <template #content>
        <div v-if="viewing" class="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-lg bg-panel text-ink" @keydown.left="step(-1)" @keydown.right="step(1)">
          <header class="flex shrink-0 items-start gap-3 border-b border-rule px-5 pb-3 pt-4">
            <div class="min-w-0 flex-1">
              <h2 class="truncate font-display text-lg font-semibold leading-tight">{{ viewing.file_name }}</h2>
              <p class="mt-0.5 text-[13px] text-ink-2">{{ line(viewing) }}</p>
            </div>
            <UButton variant="ghost" color="neutral" size="sm" icon="i-heroicons-x-mark" aria-label="Close photo" class="shrink-0" @click="showPhoto = false" />
          </header>
          <div class="flex min-h-48 flex-1 items-center justify-center overflow-hidden bg-ground">
            <p v-if="photoError" class="px-5 text-sm">This photo couldn't be loaded. <button type="button" class="cursor-pointer text-plan hover:underline" @click="openPhoto(viewing)">Try again</button></p>
            <img v-else :src="photoUrl || viewing.thumbnail || undefined" :alt="viewing.file_name" class="max-h-[70vh] max-w-full object-contain" :class="photoUrl ? '' : 'min-h-64 opacity-60'">
          </div>
          <footer class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-rule px-5 py-3" :class="confirming === viewing.id ? 'bg-down/10' : ''">
            <template v-if="confirming === viewing.id">
              <p class="text-sm">Delete this photo? It can't be recovered.</p>
              <div class="flex gap-2">
                <UButton variant="ghost" color="neutral" @click="confirming = null">Keep it</UButton>
                <UButton color="error" :loading="deleting" @click="confirmDelete(viewing)">Delete photo</UButton>
              </div>
            </template>
            <template v-else>
              <UButton v-if="canDelete(viewing)" variant="ghost" color="error" @click="confirming = viewing.id">Delete</UButton>
              <span v-else />
              <div v-if="photos.length > 1" class="flex items-center gap-2 text-sm">
                <UButton variant="outline" color="neutral" icon="i-heroicons-chevron-left" aria-label="Previous photo" :disabled="place <= 0" @click="step(-1)" />
                <span class="tabular-nums text-ink-2">{{ place + 1 }} of {{ photos.length }}</span>
                <UButton variant="outline" color="neutral" icon="i-heroicons-chevron-right" aria-label="Next photo" :disabled="place >= photos.length - 1" @click="step(1)" />
              </div>
            </template>
          </footer>
        </div>
      </template>
    </UModal>
  </div>
</template>
