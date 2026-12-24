<script setup lang="ts">
import type { Inspection, InspectionResult, InspectionTemplateItem, WorkOrder } from "~/types"

/**
 * One inspection as a single checklist: pass an id to open it, or null to start one (`prefill` picks
 * the machine and checklist). Each question is answered Pass, Fail or N/A; the overall result follows
 * from the answers, and a failed item can raise a work order that stays linked to it.
 */
const props = defineProps<{ inspectionId: number | null; prefill?: Partial<Inspection> }>()
const open = defineModel<boolean>("open", { default: false })
const emit = defineEmits<{ saved: [i: Inspection]; deleted: [id: number] }>()

const { user, isAdmin } = useAuth()
const { getOne, create, update, remove, getAll, getTemplates, getAllItems, getAllResults, createResult, updateResult } = useInspections()
const { getAll: getAssets } = useAssets()
const { getAll: getUsers } = useUsers()
const { getAll: getLocations } = useLocations()

const [{ data: inspections }, { data: templates }, { data: allItems }, { data: allResults }, { data: assets }, { data: users }, { data: locations }] = await Promise.all([
  useAsyncData("inspections", () => getAll()),
  useAsyncData("insp-templates", () => getTemplates()),
  useAsyncData("insp-items", () => getAllItems()),
  useAsyncData("insp-results", () => getAllResults()),
  useAsyncData("assets", () => getAssets()),
  useAsyncData("users-select", () => getUsers()),
  useAsyncData("locations-select", () => getLocations()),
])

// ── Lookups and choices ────────────────────────────────────────
const assetById = computed(() => new Map((assets.value ?? []).map((a) => [a.asset_id, a])))
const siteName = computed(() => new Map((locations.value ?? []).map((l) => [l.location_id, l.name])))
const templateById = computed(() => new Map((templates.value ?? []).map((t) => [t.id, t])))
const userName = computed(() => new Map((users.value ?? []).map((u) => [u.id, `${u.firstname} ${u.lastname}`])))
const machine = (id?: string) => { const a = assetById.value.get(id ?? ""); return a ? a.alias || a.asset_id : id || "No machine" }

const assetOptions = computed(() => [...(assets.value ?? [])]
  .filter((a) => !["retired", "disposed"].includes(a.status as string) || a.asset_id === form.value.asset_id)
  .filter((a) => (templates.value ?? []).some((t) => t.active && t.asset_type === a.category) || a.asset_id === form.value.asset_id)
  .sort((a, b) => (a.alias || a.asset_id).localeCompare(b.alias || b.asset_id, undefined, { numeric: true }))
  .map((a) => ({
    label: `${a.alias ? `${a.alias} (${a.asset_id})` : a.asset_id}${a.location_id != null ? `, ${siteName.value.get(a.location_id) ?? ""}` : ""}`,
    value: a.asset_id,
  })))
const templateChoices = computed(() => {
  const cat = assetById.value.get(form.value.asset_id ?? "")?.category
  return (templates.value ?? []).filter((t) => (t.active && (!cat || t.asset_type === cat)) || t.id === form.value.template_id)
})
const userOptions = computed(() => [{ label: "Not recorded", value: null as number | null }, ...(users.value ?? [])
  .map((u) => ({ label: `${u.firstname} ${u.lastname}`, value: u.id ?? null }))])

// ── State ──────────────────────────────────────────────────────
type Answer = { result: "" | "pass" | "fail" | "na"; notes: string; id?: number; work_order_id?: number }
const currentId = ref<number | null>(null)
const isCreate = computed(() => currentId.value == null)
const form = ref<Partial<Inspection>>({})
const original = ref<Partial<Inspection>>({})
const answers = ref<Record<number, Answer>>({})
const originalAnswers = ref<string>("{}")
const loading = ref(false)
const loadError = ref<string | null>(null)
const saving = ref<"" | "draft" | "submit">("")
const error = ref<string | null>(null)
const confirmingDelete = ref(false)
const deleting = ref(false)
const showUnanswered = ref(false)

const nowTime = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` }

function resetAnswers(existing: InspectionResult[] = []) {
  const a: Record<number, Answer> = {}
  for (const item of items.value) if (item.id != null) a[item.id] = { result: "", notes: "" }
  for (const r of existing) {
    if (r.template_item_id == null) continue
    a[r.template_item_id] = { result: (r.result as Answer["result"]) ?? "", notes: r.notes ?? "", id: r.id, work_order_id: r.work_order_id }
  }
  answers.value = a
  originalAnswers.value = JSON.stringify(a)
}

async function load(id: number) {
  loading.value = true
  loadError.value = null
  try {
    const i = await getOne(id)
    form.value = { ...i }
    original.value = { ...i }
    chosen.value = (i.overall_result as Overall) ?? ""
    resetAnswers((allResults.value ?? []).filter((r) => r.inspection_id === id))
  } catch {
    loadError.value = "This inspection couldn't be loaded."
  } finally { loading.value = false }
}

// ── Checklist ──────────────────────────────────────────────────
const template = computed(() => templateById.value.get(form.value.template_id))
const items = computed<InspectionTemplateItem[]>(() => (allItems.value ?? [])
  .filter((i) => i.template_id === form.value.template_id)
  .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.id ?? 0) - (b.id ?? 0)))
const groups = computed(() => {
  const m = new Map<string, InspectionTemplateItem[]>()
  for (const i of items.value) {
    const c = (i.category ?? "").trim() || "General"
    if (!m.has(c)) m.set(c, [])
    m.get(c)!.push(i)
  }
  return [...m.entries()].map(([name, list]) => ({ name, list }))
})
const answered = computed(() => items.value.filter((i) => answers.value[i.id!]?.result).length)
const unanswered = computed(() => items.value.length - answered.value)
const outcome = computed(() => inspOutcome(items.value.map((i) => ({ result: answers.value[i.id!]?.result || null, critical: i.is_critical }))))
const failedNow = computed(() => items.value.filter((i) => answers.value[i.id!]?.result === "fail"))

// The answers suggest a result; the inspector makes the call. "" follows the suggestion.
type Overall = "" | "pass" | "fail" | "na"
const chosen = ref<Overall>("")
const suggested = computed(() => inspOutcomeToOverall(outcome.value))
const finalResult = computed<Inspection["overall_result"]>(() => chosen.value || suggested.value)
const overriding = computed(() => answered.value > 0 && finalResult.value !== suggested.value)
// A reason is needed when the call goes against the answers and was made now, not on an older record
const reasonNeeded = computed(() => overriding.value && (isCreate.value || finalResult.value !== original.value.overall_result))
const suggestionText = computed(() => {
  const f = failedNow.value
  if (outcome.value === "fail") {
    const crit = f.filter((i) => i.is_critical)
    return `The answers suggest Fail: ${crit.length === 1 ? "a critical item" : `${crit.length} critical items`} failed.`
  }
  if (outcome.value === "pass_with_fails") return `The answers suggest Pass, with ${f.length} ${f.length === 1 ? "item" : "items"} to fix.`
  if (outcome.value === "pass") return "The answers suggest Pass."
  if (outcome.value === "na") return "Every item is N/A, so the answers suggest N/A."
  return ""
})
function choose(r: Overall) { chosen.value = r === suggested.value ? "" : r }

watch([open, () => props.inspectionId], ([isOpen, id]) => {
  if (!isOpen) return
  error.value = null
  confirmingDelete.value = false
  showUnanswered.value = false
  currentId.value = id ?? null
  if (id == null) {
    form.value = {
      inspection_date: woTodayIso(), inspection_time: nowTime(), submitted: false, overall_result: "na",
      inspected_by: user.value?.user_id, ...(props.prefill ?? {}),
    }
    if (form.value.asset_id && !form.value.template_id) form.value.template_id = templateChoices.value[0]?.id
    original.value = { ...form.value }
    chosen.value = ""
    resetAnswers()
  } else {
    load(id)
  }
}, { immediate: true })

// Picking a machine picks its checklist when there's only one; changing the checklist starts its answers afresh
watch(() => form.value.asset_id, () => {
  if (!isCreate.value) return
  const choices = templateChoices.value
  if (!choices.some((t) => t.id === form.value.template_id)) form.value.template_id = choices.length === 1 ? choices[0].id : undefined
})
watch(() => form.value.template_id, () => { if (isCreate.value) resetAnswers() })

// How this item has gone on the same machine's earlier checks, newest first
const history = computed(() => {
  const mine = (inspections.value ?? [])
    .filter((i) => i.asset_id === form.value.asset_id && i.template_id === form.value.template_id && i.id !== currentId.value && i.submitted)
    .sort((a, b) => `${b.inspection_date}${b.inspection_time ?? ""}`.localeCompare(`${a.inspection_date}${a.inspection_time ?? ""}`))
    .slice(0, 15)
  const byItem = new Map<number, string[]>()
  for (const insp of mine) {
    for (const r of (allResults.value ?? []).filter((x) => x.inspection_id === insp.id)) {
      if (r.template_item_id == null) continue
      if (!byItem.has(r.template_item_id)) byItem.set(r.template_item_id, [])
      byItem.get(r.template_item_id)!.push(r.result)
    }
  }
  return byItem
})
function pastText(itemId?: number) {
  const list = history.value.get(itemId ?? -1) ?? []
  if (!list.length) return ""
  let streak = 0
  for (const r of list) { if (r === "fail") streak++; else break }
  const fails = list.filter((r) => r === "fail").length
  if (streak >= 2) return `Failed the last ${streak} checks`
  if (fails >= 2) return `Failed ${fails} of the last ${list.length} checks`
  if (streak === 1) return "Failed the last check"
  return ""
}

function setAnswer(itemId: number, result: Answer["result"]) {
  const a = answers.value[itemId]
  a.result = a.result === result ? "" : result
}
function passTheRest() {
  for (const i of items.value) if (i.id != null && !answers.value[i.id].result) answers.value[i.id].result = "pass"
}

// ── Header words ───────────────────────────────────────────────
const title = computed(() => {
  if (!form.value.asset_id) return "New inspection"
  return `${machine(form.value.asset_id)}${template.value ? `, ${inspTemplateLower(template.value)}` : ""}`
})
const subtitle = computed(() => {
  const bits = [
    form.value.inspection_date ? woShortDate(form.value.inspection_date, form.value.inspection_date.slice(0, 4) !== woTodayIso().slice(0, 4)) : null,
    inspTime(form.value.inspection_time),
    form.value.inspected_by ? userName.value.get(form.value.inspected_by) : "Inspector not recorded",
    items.value.length ? `${answered.value} of ${items.value.length} answered` : null,
  ]
  return `${bits.filter(Boolean).join(". ")}.`
})
const outcomeLine = computed(() => {
  const f = failedNow.value
  const names = f.slice(0, 2).map((i) => inspShortQuestion(i.question).toLowerCase()).join(" and ")
  const more = f.length > 2 ? ` and ${f.length - 2} more` : ""
  if (!answered.value) return { text: items.value.length ? "Not started." : "", tone: "text-ink-2" }
  if (finalResult.value === "fail") return { text: f.length ? `Failed: ${names}${more}.` : "Failed.", tone: "text-down" }
  if (finalResult.value === "na") return { text: "Result N/A.", tone: "text-ink-2" }
  if (f.length) return { text: `Passed, with ${f.length} ${f.length === 1 ? "item" : "items"} to fix: ${names}${more}.`, tone: "text-attn-ink" }
  return { text: unanswered.value ? "Passing so far." : "Passed.", tone: "text-run" }
})
const stateText = computed(() => {
  if (isCreate.value) return ""
  if (!original.value.submitted) return "Draft, not submitted yet."
  return original.value.submitted_date ? `Submitted ${woShortDate(String(original.value.submitted_date))}.` : "Submitted."
})

// ── Saving ─────────────────────────────────────────────────────
const dirty = computed(() => JSON.stringify(form.value) !== JSON.stringify(original.value) || JSON.stringify(answers.value) !== originalAnswers.value
  || (!isCreate.value && finalResult.value !== original.value.overall_result))

async function persist(submit: boolean): Promise<boolean> {
  error.value = null
  if (!form.value.asset_id || !form.value.template_id) { error.value = "Choose the machine and its checklist."; return false }
  if (!form.value.inspection_date) { error.value = "Add the inspection date."; return false }
  if (submit && unanswered.value) {
    showUnanswered.value = true
    error.value = `${unanswered.value} ${unanswered.value === 1 ? "item is" : "items are"} still unanswered. Answer ${unanswered.value === 1 ? "it" : "them"} to submit, or save this as a draft.`
    return false
  }
  if (reasonNeeded.value && !(form.value.notes ?? "").trim()) {
    error.value = `Add a note saying why the result is ${inspResultLabel[finalResult.value]} when the answers suggest ${inspResultLabel[suggested.value]}.`
    return false
  }
  saving.value = submit ? "submit" : "draft"
  try {
    const body = {
      ...form.value,
      inspection_time: form.value.inspection_time ? inspTime(form.value.inspection_time) : undefined,
      overall_result: finalResult.value,
      submitted: submit || !!form.value.submitted,
      submitted_date: submit && !original.value.submitted ? new Date().toISOString() : form.value.submitted_date,
    } as Inspection
    const saved = isCreate.value ? await create(body) : await update(currentId.value!, body)
    const id = saved.id!
    const before = JSON.parse(originalAnswers.value) as Record<number, Answer>
    for (const item of items.value) {
      const a = answers.value[item.id!]
      if (!a?.result) continue
      const b = before[item.id!]
      const payload: InspectionResult = { inspection_id: id, template_item_id: item.id, result: a.result, notes: a.notes.trim() || undefined, work_order_id: a.work_order_id }
      if (a.id) {
        if (!b || b.result !== a.result || b.notes !== a.notes || b.work_order_id !== a.work_order_id) await updateResult(a.id, payload)
      } else {
        const r = await createResult(payload)
        a.id = r.id
      }
    }
    currentId.value = id
    form.value = { ...saved }
    original.value = { ...saved }
    chosen.value = (saved.overall_result as Overall) ?? ""
    originalAnswers.value = JSON.stringify(answers.value)
    emit("saved", saved)
    return true
  } catch (e: unknown) {
    const err = e as { statusCode?: number }
    error.value = err.statusCode === 401 || err.statusCode === 403
      ? "You don't have permission to record inspections."
      : "The inspection couldn't be saved. Check the details and try again."
    return false
  } finally { saving.value = "" }
}
async function saveDraft() { if (await persist(false)) open.value = false }
async function submit() { if (await persist(true)) open.value = false }
async function saveChanges() {
  if (!dirty.value) { open.value = false; return }
  if (await persist(!!original.value.submitted)) open.value = false
}
async function confirmDelete() {
  if (!currentId.value) return
  deleting.value = true
  try {
    await remove(currentId.value)
    emit("deleted", currentId.value)
    open.value = false
  } catch {
    error.value = "The inspection couldn't be deleted. Try again."
    confirmingDelete.value = false
  } finally { deleting.value = false }
}

// ── Work order from a failed item ──────────────────────────────
const showWo = ref(false)
const woMounted = ref(false)
const woId = ref<number | null>(null)
const woPrefill = ref<Partial<WorkOrder> | undefined>()
const woForItem = ref<number | null>(null)
function makeWorkOrder(item: InspectionTemplateItem) {
  const a = answers.value[item.id!]
  woForItem.value = item.id!
  woId.value = null
  woPrefill.value = {
    asset_id: form.value.asset_id,
    description: `${inspShortQuestion(item.question)} failed on inspection`,
    notes: [a.notes.trim(), pastText(item.id)].filter(Boolean).join(". ") || undefined,
    priority: item.is_critical ? "High" : "Medium",
    typ: "corrective",
    planned: false,
  }
  woMounted.value = true
  showWo.value = true
}
function openWorkOrder(id: number) { woForItem.value = null; woPrefill.value = undefined; woId.value = id; woMounted.value = true; showWo.value = true }
function onWoSaved(w: WorkOrder) {
  if (woForItem.value != null && w.work_order_id) answers.value[woForItem.value].work_order_id = w.work_order_id
  woForItem.value = null
}

// ── Print ──────────────────────────────────────────────────────
const esc = (s?: string | null) => (s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!))
function printChecklist() {
  // Ticks are drawn as lines, not background colour: browsers leave backgrounds out of print by default
  const tick = '<svg viewBox="0 0 12 12"><path d="M2 6.5 4.8 9.2 10 3" fill="none" stroke="#1E2A2F" stroke-width="2.2"/></svg>'
  const mark = (on: boolean, label: string) => `<span class="opt${on ? " on" : ""}"><span class="box">${on ? tick : ""}</span>${label}</span>`
  const row = (i: InspectionTemplateItem) => {
    const a = answers.value[i.id!]
    return `<tr><td>${esc(inspQuestion(i.question))}${i.is_critical ? ' <b class="crit">Critical</b>' : ""}</td>
      <td class="res">${mark(a?.result === "pass", "Pass")}${mark(a?.result === "fail", "Fail")}${mark(a?.result === "na", "N/A")}</td>
      <td class="note">${esc(a?.notes)}</td></tr>`
  }
  // A category heading shares a block with its first question, so it never sits alone at the foot of a page
  const rows = groups.value.map((g) =>
    `<tbody class="keep"><tr><th colspan="3" class="cat">${esc(g.name)}</th></tr>${g.list.slice(0, 1).map(row).join("")}</tbody>`
    + `<tbody>${g.list.slice(1).map(row).join("")}</tbody>`).join("")

  const f = form.value
  const site = siteName.value.get(assetById.value.get(f.asset_id ?? "")?.location_id)
  const date = f.inspection_date ? woShortDate(f.inspection_date, true) : ""
  const details = ([
    ["Machine", f.asset_id ? machine(f.asset_id) : ""],
    ["Site", site],
    ["Inspection no.", f.inspection_no],
    ["Date", date],
    ["Time", inspTime(f.inspection_time)],
    ["Inspector", f.inspected_by ? userName.value.get(f.inspected_by) : ""],
  ] as [string, string | undefined][]).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")
  // A blank or part-filled form has no result yet, so none is printed
  const decided = !!original.value.submitted || (answered.value > 0 && !unanswered.value)
  const result = decided ? `<b class="result${finalResult.value === "fail" ? " crit" : ""}">Result: ${inspResultLabel[finalResult.value]}</b>` : ""
  // Later pages carry this line at the top, so a loose sheet can be matched to its inspection
  const running = [title.value, site, date, f.inspection_no].filter(Boolean).join("  |  ").replace(/[\\"<>\n\r]/g, " ")

  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(title.value)}</title>
  <link href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;600&family=Barlow+Semi+Condensed:wght@600&display=swap" rel="stylesheet">
  <style>
    @page { size: A4; margin: 16mm 14mm;
      @top-left { content: "${running}"; font: 9px Barlow, Arial, sans-serif; color: #56646A; }
      @bottom-right { content: "Page " counter(page) " of " counter(pages); font: 9px Barlow, Arial, sans-serif; color: #56646A; } }
    @page :first { margin-top: 12mm; @top-left { content: ""; } }
    * { box-sizing: border-box; }
    body { font-family: Barlow, Arial, sans-serif; font-size: 12px; line-height: 1.35; color: #1E2A2F; margin: 0; }
    h1 { font-family: 'Barlow Semi Condensed', Barlow, sans-serif; font-size: 24px; line-height: 1.15; margin: 0; }
    .top { display: flex; align-items: baseline; justify-content: space-between; gap: 24px; padding-bottom: 8px; border-bottom: 2px solid #1E2A2F; }
    .top p { margin: 0; white-space: nowrap; color: #56646A; }
    .result { font-size: 16px; margin-right: 14px; }
    .result:not(.crit) { color: #1E2A2F; }
    dl { display: grid; grid-template-columns: repeat(3, 1fr); column-gap: 24px; margin: 0 0 14px; }
    dl div { padding: 7px 0 5px; border-bottom: 1px solid #C9CFC6; }
    dt { font-size: 10.5px; color: #56646A; }
    dd { margin: 0; min-height: 19px; font-size: 14px; font-weight: 600; overflow-wrap: anywhere; }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; }
    .c-res { width: 178px; } .c-note { width: 35%; }
    thead { display: table-header-group; }
    thead th { text-align: left; font-size: 10.5px; font-weight: 400; color: #56646A; padding: 0 8px 4px 0; }
    tr, .keep { break-inside: avoid; }
    td { height: 34px; padding: 8px 8px 8px 0; border-bottom: 1px solid #C9CFC6; vertical-align: top; overflow-wrap: anywhere; }
    th.cat { text-align: left; font-family: 'Barlow Semi Condensed', Barlow, sans-serif; font-size: 15px; padding: 12px 0 4px; border-bottom: 1.5px solid #1E2A2F; }
    td.res { white-space: nowrap; color: #56646A; }
    td.note { border-left: 1px solid #C9CFC6; padding-left: 8px; }
    .crit { color: #C2372B; font-weight: 600; white-space: nowrap; }
    .opt { display: inline-flex; align-items: center; gap: 5px; margin-right: 13px; }
    .opt.on { color: #1E2A2F; font-weight: 600; }
    .box { width: 14px; height: 14px; border: 1.2px solid #56646A; border-radius: 2px; }
    .on .box { border-color: #1E2A2F; }
    .box svg { display: block; width: 100%; height: 100%; }
    .notes { margin: 16px 0 0; white-space: pre-line; }
    .sig { display: flex; gap: 32px; margin-top: 52px; break-inside: avoid; }
    .sig div { flex: 1; border-top: 1px solid #1E2A2F; padding-top: 4px; color: #56646A; }
  </style></head><body>
  <div class="top"><h1>${esc(inspTemplateName(template.value))}</h1><p>${result}${answered.value} of ${items.value.length} answered</p></div>
  <dl>${details}</dl>
  <table><colgroup><col><col class="c-res"><col class="c-note"></colgroup>
    <thead><tr><th>Check</th><th>Result</th><th style="padding-left:8px">Notes</th></tr></thead>${rows}</table>
  ${f.notes ? `<p class="notes"><b>Notes.</b> ${esc(f.notes)}</p>` : ""}
  <div class="sig"><div>Inspected by</div><div>Signature</div><div>Date</div></div>
  </body></html>`
  const win = window.open("", "_blank", "width=860,height=900")
  if (!win) return
  win.document.write(html)
  win.document.close()
  win.focus()
  setTimeout(() => win.print(), 600)
}

const segBase = "cursor-pointer border-l border-rule px-2.5 py-1 text-sm transition-colors first:border-l-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan"
const segOff = "text-ink-2 hover:text-ink"
const segOn: Record<string, string> = { pass: "bg-ink text-panel", fail: "bg-down text-white", na: "bg-ink-2 text-panel" }
</script>

<template>
  <UModal v-model:open="open" :ui="{ content: 'max-w-2xl' }">
    <template #content>
      <div class="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-lg bg-panel text-ink">
        <header class="shrink-0 border-b border-rule px-5 pb-3 pt-4">
          <div class="flex items-start gap-3">
            <div class="min-w-0 flex-1">
              <h2 class="font-display text-[1.375rem] font-semibold leading-tight">{{ title }}</h2>
              <p v-if="!loading && !loadError" class="mt-0.5 text-[13px] text-ink-2">{{ stateText ? `${subtitle} ${stateText}` : subtitle }}</p>
              <p v-if="!loading && !loadError && outcomeLine.text" class="mt-1 text-sm" :class="outcomeLine.tone">{{ outcomeLine.text }}</p>
            </div>
            <UButton v-if="items.length" variant="ghost" color="neutral" size="sm" icon="i-heroicons-printer" aria-label="Print checklist" class="shrink-0" @click="printChecklist" />
            <UButton variant="ghost" color="neutral" size="sm" icon="i-heroicons-x-mark" aria-label="Close" class="shrink-0" @click="open = false" />
          </div>
        </header>

        <div v-if="loading" class="flex min-h-48 flex-1 items-center justify-center text-sm text-ink-2">Loading inspection…</div>
        <div v-else-if="loadError" class="flex min-h-48 flex-1 flex-col items-center justify-center gap-2 px-6 text-center text-sm">
          <p>{{ loadError }}</p>
          <UButton variant="outline" color="neutral" size="sm" @click="load(currentId!)">Try again</UButton>
        </div>

        <template v-else>
          <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <!-- What, when and who -->
            <div class="grid grid-cols-1 gap-x-5 gap-y-3 sm:grid-cols-2">
              <UFormField label="Machine" :class="isCreate ? '' : 'sm:col-span-1'">
                <USelectMenu v-model="form.asset_id" :items="assetOptions" value-key="value" placeholder="Search machines" :disabled="!isCreate" class="w-full" />
              </UFormField>
              <UFormField label="Checklist">
                <USelect
                  v-model="form.template_id"
                  :items="templateChoices.map((t) => ({ label: inspTemplateName(t), value: t.id }))"
                  :placeholder="form.asset_id ? 'Choose a checklist' : 'Choose the machine first'"
                  :disabled="!isCreate || !form.asset_id" class="w-full"
                />
              </UFormField>
              <div class="grid grid-cols-2 gap-3">
                <UFormField label="Date">
                  <UInput v-model="form.inspection_date" type="date" class="w-full" />
                </UFormField>
                <UFormField label="Time">
                  <UInput :model-value="inspTime(form.inspection_time)" type="time" class="w-full" @update:model-value="(v) => (form.inspection_time = String(v))" />
                </UFormField>
              </div>
              <UFormField label="Inspected by">
                <USelect v-model="form.inspected_by" :items="userOptions" class="w-full" />
              </UFormField>
            </div>

            <!-- The checklist -->
            <p v-if="form.asset_id && !templateChoices.length" class="mt-5 text-sm text-ink-2">There's no checklist for this kind of machine. Add one in Settings, under inspection templates.</p>
            <template v-else-if="items.length">
              <div class="mt-5 flex flex-wrap items-baseline justify-between gap-2 border-b border-ink pb-1">
                <h3 class="font-display text-base font-semibold">Checklist<span class="font-normal text-ink-2">, {{ items.length }} items</span></h3>
                <button v-if="unanswered" type="button" class="cursor-pointer text-[13px] text-plan hover:underline" @click="passTheRest">Mark the other {{ unanswered }} passed</button>
              </div>
              <section v-for="g in groups" :key="g.name" :aria-label="g.name">
                <h4 class="pb-1 pt-3 text-[13px] text-ink-2">{{ g.name }}</h4>
                <ul>
                  <li v-for="item in g.list" :key="item.id" class="border-t border-rule py-2">
                    <div class="flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-3">
                      <div class="min-w-0 flex-1 text-[14px]">
                        <span :class="showUnanswered && !answers[item.id!]?.result ? 'underline decoration-attn decoration-2 underline-offset-2' : ''">{{ inspQuestion(item.question) }}</span>
                        <span v-if="item.is_critical" class="ml-1.5 text-[13px] text-down">Critical</span>
                        <span v-if="pastText(item.id)" class="block text-[13px] text-attn-ink">{{ pastText(item.id) }}</span>
                      </div>
                      <div class="inline-flex shrink-0 self-start overflow-hidden rounded-[4px] border border-rule" role="radiogroup" :aria-label="inspQuestion(item.question)">
                        <button
                          v-for="r in ['pass', 'fail', 'na']" :key="r" type="button" role="radio"
                          :aria-checked="answers[item.id!]?.result === r"
                          :class="[segBase, answers[item.id!]?.result === r ? segOn[r] : segOff]"
                          @click="setAnswer(item.id!, r as 'pass' | 'fail' | 'na')"
                        >{{ inspResultLabel[r] }}</button>
                      </div>
                    </div>
                    <div v-if="answers[item.id!]?.result === 'fail' || answers[item.id!]?.notes" class="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
                      <UInput v-model="answers[item.id!].notes" size="sm" placeholder="What did you find?" :aria-label="`Note on ${inspQuestion(item.question)}`" class="min-w-0 flex-1" />
                      <template v-if="answers[item.id!]?.result === 'fail'">
                        <UButton v-if="answers[item.id!].work_order_id" size="sm" variant="outline" color="neutral" @click="openWorkOrder(answers[item.id!].work_order_id!)">Open WO {{ answers[item.id!].work_order_id }}</UButton>
                        <UButton v-else size="sm" variant="outline" color="neutral" icon="i-heroicons-plus" @click="makeWorkOrder(item)">Make work order</UButton>
                      </template>
                    </div>
                  </li>
                </ul>
              </section>
              <div class="mt-5 border-t border-ink pt-3">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <h3 class="font-display text-base font-semibold">Overall result</h3>
                  <div class="inline-flex overflow-hidden rounded-[4px] border border-rule" role="radiogroup" aria-label="Overall result">
                    <button
                      v-for="r in ['pass', 'fail', 'na']" :key="r" type="button" role="radio"
                      :aria-checked="finalResult === r"
                      :class="[segBase, finalResult === r ? segOn[r] : segOff]"
                      @click="choose(r as Overall)"
                    >{{ r === "pass" && failedNow.length ? "Pass, items to fix" : inspResultLabel[r] }}</button>
                  </div>
                </div>
                <p v-if="suggestionText" class="mt-1.5 text-[13px]" :class="overriding ? 'text-attn-ink' : 'text-ink-2'">
                  {{ suggestionText }}
                  <template v-if="overriding">
                    You've chosen {{ inspResultLabel[finalResult] }}.
                    <button type="button" class="cursor-pointer text-plan hover:underline" @click="chosen = ''">Use the suggestion</button>
                  </template>
                </p>
              </div>
              <UFormField
                :label="reasonNeeded ? 'Why the result differs from the answers' : 'Notes on the machine'"
                :required="reasonNeeded"
                class="mt-4"
              >
                <UTextarea v-model="form.notes" :rows="2" autoresize :placeholder="reasonNeeded ? 'Minor weep at the tilt cylinder, baler running normally' : 'Runs normally, cylinder repair still pending'" class="w-full" />
              </UFormField>
            </template>
            <p v-else-if="form.template_id" class="mt-5 text-sm text-ink-2">This checklist has no items yet. Add them in Settings, under inspection templates.</p>

            <p v-if="error" class="mt-4 rounded-[4px] bg-down/10 px-3 py-2 text-sm text-down" role="alert">{{ error }}</p>
          </div>

          <footer v-if="confirmingDelete" class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-rule bg-down/10 px-5 py-3">
            <p class="text-sm">Delete this inspection and its answers? It can't be recovered.</p>
            <div class="flex gap-2">
              <UButton variant="ghost" color="neutral" @click="confirmingDelete = false">Keep it</UButton>
              <UButton color="error" :loading="deleting" @click="confirmDelete">Delete inspection</UButton>
            </div>
          </footer>
          <footer v-else class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-rule px-5 py-3">
            <UButton v-if="!isCreate && isAdmin" variant="ghost" color="error" @click="confirmingDelete = true">Delete</UButton>
            <span v-else />
            <div class="flex flex-wrap gap-2">
              <UButton variant="ghost" color="neutral" @click="open = false">Cancel</UButton>
              <template v-if="isCreate || !original.submitted">
                <UButton variant="outline" color="neutral" :loading="saving === 'draft'" @click="saveDraft">Save as draft</UButton>
                <UButton :loading="saving === 'submit'" @click="submit">Submit</UButton>
              </template>
              <UButton v-else :variant="dirty ? 'solid' : 'outline'" :color="dirty ? 'primary' : 'neutral'" :loading="!!saving" @click="saveChanges">{{ dirty ? "Save changes" : "Done" }}</UButton>
            </div>
          </footer>
        </template>
      </div>
    </template>
  </UModal>
  <WorkOrderModal v-if="woMounted" v-model:open="showWo" :work-order-id="woId" :prefill="woPrefill" @saved="onWoSaved" />
</template>
