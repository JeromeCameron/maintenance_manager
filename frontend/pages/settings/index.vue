<script setup lang="ts">
import type { AssetModel, CostCentre, DowntimeCause, DowntimeFactor, DowntimeFactorType, Holiday, PartCategory, PmPlans, PmTask } from "~/types"
import type { CommodityRate } from "~/composables/useCommodityRates"
import type { SettingField } from "~/composables/useSettingsMeta"

const route = useRoute()
const router = useRouter()
const { isAdmin } = useAuth()
const holidaysApi = useHolidays()
const modelsApi = useAssetModels()
const { getAll: getAssets } = useAssets()
const { getAll: getDowntimes, getCauses, createCause, updateCause, removeCause, getFactorTypes, createFactorType, updateFactorType, removeFactorType, getFactors } = useDowntime()
const { getParts, getCategories, createCategory, updateCategory, removeCategory } = useInventory()
const { getTemplates, getAllItems, getAll: getInspections } = useInspections()
const { getPlans, createPlan, updatePlan, removePlan, getTasksByPlan, createTask, removeTask, getAllPMs } = useMaintenance()
const { getCostCentres, createCostCentre, updateCostCentre, removeCostCentre } = useFinance()
const { getAll: getLocations } = useLocations()
const ratesApi = useCommodityRates()

const [
  { data: holidays, refresh: refreshHolidays }, { data: models, refresh: refreshModels }, { data: assets },
  { data: downtimes }, { data: causes, refresh: refreshCauses }, { data: factorTypes, refresh: refreshFactorTypes }, { data: factors },
  { data: parts }, { data: categories, refresh: refreshCategories },
  { data: templates, refresh: refreshTemplates }, { data: items, refresh: refreshItems }, { data: inspections },
  { data: plans, refresh: refreshPlans }, { data: pmTasks, refresh: refreshPmTasks }, { data: assetPms },
  { data: costCentres, refresh: refreshCostCentres }, { data: locations }, { data: rates, refresh: refreshRates },
] = await Promise.all([
  useAsyncData("settings-holidays", () => holidaysApi.getAll()),
  useAsyncData("all-asset-models", () => modelsApi.getAll()),
  useAsyncData("assets", () => getAssets()),
  useAsyncData("downtimes", () => getDowntimes()),
  useAsyncData("downtime-causes", () => getCauses()),
  useAsyncData("downtime-factor-types", () => getFactorTypes()),
  useAsyncData("settings-factors", () => getFactors().catch(() => [] as DowntimeFactor[])),
  useAsyncData("parts", () => getParts()),
  useAsyncData("part-cats", () => getCategories()),
  useAsyncData("insp-templates", () => getTemplates()),
  useAsyncData("insp-items", () => getAllItems()),
  useAsyncData("inspections", () => getInspections()),
  useAsyncData("pm-plans", () => getPlans()),
  useAsyncData("settings-pm-tasks", async () => {
    const ps = await getPlans()
    return (await Promise.all(ps.map((p) => getTasksByPlan(p.pm_id).catch(() => [] as PmTask[])))).flat()
  }),
  useAsyncData("asset-pms", () => getAllPMs()),
  useAsyncData("cost-centres", () => getCostCentres()),
  useAsyncData("locations-select", () => getLocations()),
  useAsyncData("commodity-rates", () => ratesApi.getAll()),
])

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const countBy = <T,>(list: T[] | null | undefined, key: (x: T) => unknown) => {
  const m = new Map<unknown, number>()
  for (const x of list ?? []) m.set(key(x), (m.get(key(x)) ?? 0) + 1)
  return m
}
const today = woToday()
const thisYear = today.getFullYear()

// ── Holidays ───────────────────────────────────────────────────
const holidayYears = computed(() => {
  const by = new Map<number, Holiday[]>()
  for (const h of holidays.value ?? []) {
    const y = Number(h.holiday_date.slice(0, 4))
    by.set(y, [...(by.get(y) ?? []), h])
  }
  for (const list of by.values()) list.sort((a, b) => a.holiday_date.localeCompare(b.holiday_date))
  return by
})
const latestYear = computed(() => Math.max(0, ...holidayYears.value.keys()))
// From October on, next year's holidays should be in; before that, this year's
const yearNeeded = computed(() => {
  if (!holidayYears.value.has(thisYear)) return thisYear
  if (today.getMonth() >= 9 && !holidayYears.value.has(thisYear + 1)) return thisYear + 1
  return null
})
const shownYears = computed(() => {
  const ys = [...holidayYears.value.keys()].sort((a, b) => b - a)
  return ys.filter((y) => y >= thisYear - 1)
})
const weekday = (iso: string) => woParseDay(iso)?.toLocaleDateString("en-US", { weekday: "short" }) ?? ""
const holidayDate = (iso: string) => `${weekday(iso)}, ${woShortDate(iso)}`
const copyPreview = ref<ReturnType<typeof holidaysForYear> | null>(null)
const copying = ref(false)
const copyError = ref<string | null>(null)
function startCopy() {
  const source = holidayYears.value.get(latestYear.value) ?? []
  copyPreview.value = holidaysForYear(source, yearNeeded.value ?? latestYear.value + 1)
  copyError.value = null
}
async function addCopied() {
  if (!copyPreview.value) return
  copying.value = true
  copyError.value = null
  try {
    for (const h of copyPreview.value) await holidaysApi.create({ name: h.name, holiday_date: h.holiday_date })
    copyPreview.value = null
    await refreshHolidays()
  } catch (e) {
    copyError.value = (e as { message?: string }).message ?? "Some holidays couldn't be added. Check the list before trying again."
    await refreshHolidays()
  } finally { copying.value = false }
}

// ── Machines ───────────────────────────────────────────────────
const inService = computed(() => (assets.value ?? []).filter((a) => !["retired", "disposed"].includes(String(a.status))))
const assetsByModel = computed(() => {
  const m = new Map<string, string[]>()
  for (const a of assets.value ?? []) if (a.model_no) m.set(a.model_no, [...(m.get(a.model_no) ?? []), a.asset_id])
  return m
})
const byKind = <T,>(list: T[], kind: (x: T) => string | undefined, name: (x: T) => string) =>
  [...machineKinds, "other"].map((k) => ({ kind: k, rows: list.filter((x) => (kind(x) && machineKinds.includes(kind(x)!) ? kind(x) : "other") === k).sort((a, b) => name(a).localeCompare(name(b))) })).filter((g) => g.rows.length)
const modelGroups = computed(() => byKind(models.value ?? [], (m) => m.category, (m) => `${m.manufacturer} ${m.model_no}`))
const unusedModels = computed(() => (models.value ?? []).filter((m) => !assetsByModel.value.get(m.model_no)?.length))
const balersNoSpec = computed(() => (models.value ?? []).filter((m) => m.category === "baler" && !(m.bale_time && m.bale_weight) && assetsByModel.value.get(m.model_no)?.length))
function modelLine(m: AssetModel) {
  const on = assetsByModel.value.get(m.model_no) ?? []
  const bits = [on.length ? `On ${on.length > 3 ? plural(on.length, "machine", "machines") : on.join(", ")}` : "Not on any machine"]
  if (model3dForModel(m.model_no)) bits.push("Has a 3D model")
  if (m.category === "baler") bits.push(m.bale_time && m.bale_weight ? `${m.bale_weight.toLocaleString()} lb bale every ${m.bale_time} min` : "No bale time or weight, so it isn't in baling capacity")
  return finSentences(bits)
}

const tasksByPlan = computed(() => countBy(pmTasks.value, (t) => t.pm_id))
const machinesByPlan = computed(() => countBy(assetPms.value, (a) => a.pm_plan_id))
const planGroups = computed(() => byKind(plans.value ?? [], (p) => p.asset_type, (p) => p.pm_id))
const plansNoTasks = computed(() => (plans.value ?? []).filter((p) => !tasksByPlan.value.get(p.pm_id)))
const plansUnused = computed(() => (plans.value ?? []).filter((p) => !machinesByPlan.value.get(p.pm_id)))
function planLine(p: PmPlans) {
  const t = tasksByPlan.value.get(p.pm_id) ?? 0
  const m = machinesByPlan.value.get(p.pm_id) ?? 0
  return [`${p.pm_id}. ${pmPlanCadence(p)}`, t ? plural(t, "task", "tasks") : "", m ? `On ${plural(m, "machine", "machines")}` : ""].filter(Boolean).join(". ")
}
const planWarn = (p: PmPlans) => finSentences([!tasksByPlan.value.get(p.pm_id) ? "No task list" : "", !machinesByPlan.value.get(p.pm_id) ? "Not on any machine" : ""])

const itemsByTemplate = computed(() => countBy(items.value, (i) => i.template_id))
const criticalByTemplate = computed(() => countBy((items.value ?? []).filter((i) => i.is_critical), (i) => i.template_id))
const usesByTemplate = computed(() => countBy(inspections.value, (i) => i.template_id))
const checklistGroups = computed(() => byKind(templates.value ?? [], (t) => t.asset_type, (t) => `${t.frequency === "daily" ? 0 : t.frequency === "weekly" ? 1 : 2}${t.name}`))
const kindsNoChecklist = computed(() => {
  const kinds = new Set(inService.value.map((a) => String(a.category)))
  const covered = new Set((templates.value ?? []).filter((t) => t.active !== false).map((t) => t.asset_type))
  return machineKinds.filter((k) => kinds.has(k) && !covered.has(k as never))
})

// ── Downtime and stock ─────────────────────────────────────────
const stopsByCause = computed(() => countBy(downtimes.value, (d) => d.cause_id))
const causeRows = computed(() => [...(causes.value ?? [])].sort((a, b) => Number(b.active !== false) - Number(a.active !== false) || (stopsByCause.value.get(b.cause_id) ?? 0) - (stopsByCause.value.get(a.cause_id) ?? 0)))
const usesByFactor = computed(() => countBy(factors.value, (f) => f.factor_type_id))
const factorRows = computed(() => [...(factorTypes.value ?? [])].sort((a, b) => Number(b.active !== false) - Number(a.active !== false) || (usesByFactor.value.get(b.factor_type_id) ?? 0) - (usesByFactor.value.get(a.factor_type_id) ?? 0)))
const partsByCategory = computed(() => countBy(parts.value, (p) => p.category_id))
const catKey = (n: string) => n.trim().toLowerCase().replace(/(es|s)$/, "")
const duplicateCats = computed(() => {
  const m = new Map<string, PartCategory[]>()
  for (const c of categories.value ?? []) m.set(catKey(c.name), [...(m.get(catKey(c.name)) ?? []), c])
  return [...m.values()].filter((l) => l.length > 1)
})
const categoryRows = computed(() => [...(categories.value ?? [])].sort((a, b) => a.name.localeCompare(b.name)))

// ── Money ──────────────────────────────────────────────────────
const siteName = (id?: number) => (locations.value ?? []).find((l) => l.location_id === id)?.name
const costCentreRows = computed(() => [...(costCentres.value ?? [])].sort((a, b) => a.gl_code.localeCompare(b.gl_code)))
const rateRows = computed(() => [...(rates.value ?? [])].sort((a, b) => b.effective_date.localeCompare(a.effective_date)))
const currentRate = computed(() => rateRows.value.find((r) => r.effective_date <= woTodayIso()) ?? rateRows.value[rateRows.value.length - 1])
const rateText = (r: CommodityRate) => `US$${r.rate_per_lb.toFixed(2)} a pound`

// ── Sections ───────────────────────────────────────────────────
interface Section { id: string; group: string; label: string; count?: number; note?: string; about: string }
const sections = computed<Section[]>(() => [
  { id: "holidays", group: "Calendar", label: "Holidays", count: holidayYears.value.get(thisYear)?.length, note: yearNeeded.value ? `needs ${yearNeeded.value}` : "", about: "Days the sites close. Downtime on these days isn't counted as lost time." },
  { id: "models", group: "Machines", label: "Machine models", count: models.value?.length, note: balersNoSpec.value.length ? "bale times missing" : unusedModels.value.length ? `${unusedModels.value.length} unused` : "", about: "Makes and models of machine. Bale time and weight drive each site's baling capacity." },
  { id: "plans", group: "Machines", label: "PM plans", count: plans.value?.length, note: plansNoTasks.value.length ? `${plansNoTasks.value.length} without tasks` : "", about: "Planned services and their task lists. Each machine follows the plans set on its record." },
  { id: "auto-pm", group: "Machines", label: "Automatic PM work orders", about: "Raise a work order for each planned service as it comes due, instead of making them by hand." },
  { id: "checklists", group: "Machines", label: "Inspection checklists", count: templates.value?.filter((t) => t.active !== false).length, note: kindsNoChecklist.value.length ? `none for ${kindsNoChecklist.value.map((k) => machineKindPlural[k].toLowerCase()).join(", ")}` : "", about: "The questions asked on each inspection. Critical questions are the ones that should stop a machine." },
  { id: "causes", group: "Downtime", label: "Causes", count: causes.value?.filter((c) => c.active !== false).length, about: "What stopped a machine. Every downtime record picks one." },
  { id: "delays", group: "Downtime", label: "Delay reasons", count: factorTypes.value?.filter((c) => c.active !== false).length, about: "Why a repair took longer than it should, such as waiting on parts or a contractor." },
  { id: "categories", group: "Stock", label: "Part categories", count: categories.value?.length, note: duplicateCats.value.length ? "duplicates" : "", about: "How spare parts are grouped on the inventory page." },
  { id: "cost-centres", group: "Money", label: "Cost centres", count: costCentres.value?.length, about: "GL codes that budgets and invoices are charged to." },
  { id: "rate", group: "Money", label: "Recycling rate", about: "What a pound of recyclables is worth. Used to put a value on bales lost to downtime." },
])
const groups = computed(() => [...new Set(sections.value.map((s) => s.group))].map((g) => ({ group: g, items: sections.value.filter((s) => s.group === g) })))
const view = computed({
  get: () => (sections.value.some((s) => s.id === route.query.view) ? String(route.query.view) : "holidays"),
  set: (v: string) => router.replace({ query: { ...route.query, view: v === "holidays" ? undefined : v } }),
})
const section = computed(() => sections.value.find((s) => s.id === view.value)!)
const viewOptions = computed(() => sections.value.map((s) => ({ label: `${s.group}: ${s.label}${s.note ? `, ${s.note}` : ""}`, value: s.id })))

const problems = computed(() => {
  const out: { view: string; text: string }[] = []
  if (yearNeeded.value) out.push({ view: "holidays", text: yearNeeded.value > thisYear
    ? `No holidays are set for ${yearNeeded.value}, so downtime from January 1 will count holidays as working days.`
    : `No holidays are set for ${thisYear}, so downtime this year counts holidays as working days.` })
  if (plansNoTasks.value.length) out.push({ view: "plans", text: `${plansNoTasks.value.length} of the ${plans.value?.length} PM plans ${plansNoTasks.value.length === 1 ? "has" : "have"} no task list, so the work order for them can't be ticked off step by step.` })
  if (balersNoSpec.value.length) out.push({ view: "models", text: `${plural(balersNoSpec.value.length, "baler model has", "baler models have")} no bale time, so ${balersNoSpec.value.length === 1 ? "it's" : "they're"} left out of baling capacity.` })
  if (kindsNoChecklist.value.length) out.push({ view: "checklists", text: `${kindsNoChecklist.value.map((k) => machineKindPlural[k]).join(" and ")} have no inspection checklist.` })
  if (duplicateCats.value.length) out.push({ view: "categories", text: `Part categories ${duplicateCats.value.map((l) => l.map((c) => `"${c.name}"`).join(" and ")).join(", ")} look like the same thing.` })
  return out
})
const headline = computed(() => problems.value[0]?.text ?? "Settings are up to date.")
const subline = computed(() => problems.value.slice(1, 3).map((p) => p.text).join(" "))

// ── Records ────────────────────────────────────────────────────
interface Rec {
  title: string; subtitle?: string; note?: string; fields: SettingField[]; initial: Record<string, unknown>; isCreate: boolean; addLabel: string
  save: (b: Record<string, unknown>) => Promise<unknown>; remove?: () => Promise<unknown>; deleteText?: string; blockDelete?: string
  validate?: (b: Record<string, unknown>) => string | null; done: () => unknown; plan?: PmPlans
}
const rec = ref<Rec | null>(null)
const showRec = ref(false)
function openRec(r: Rec) { rec.value = r; showRec.value = true }
const kindOptions = machineKinds.map((k) => ({ label: machineKindLabel[k], value: k }))
const dupName = <T extends { name: string }>(list: T[] | null | undefined, self?: T) => (b: Record<string, unknown>) => {
  const n = String(b.name ?? "").toLowerCase()
  return (list ?? []).some((x) => x !== self && x.name.toLowerCase() === n) ? `There's already one called ${b.name}.` : null
}

function openHoliday(h?: Holiday) {
  openRec({
    title: h ? h.name : "New holiday", subtitle: h ? holidayDate(h.holiday_date) + (h.holiday_date < woTodayIso() ? ", passed" : "") : "A day the sites close.",
    fields: [{ key: "name", label: "Name", type: "text", required: true, placeholder: "Emancipation Day" }, { key: "holiday_date", label: "Date", type: "date", required: true }],
    initial: h ? { ...h } : {}, isCreate: !h, addLabel: "Add holiday",
    save: (b) => (h ? holidaysApi.update(h.holiday_id!, b as unknown as Holiday) : holidaysApi.create(b as unknown as Holiday)),
    remove: h ? () => holidaysApi.remove(h.holiday_id!) : undefined, deleteText: `Delete ${h?.name}? Downtime on that day will count as working time.`,
    validate: (b) => ((holidays.value ?? []).some((x) => x !== h && x.holiday_date === b.holiday_date) ? "There's already a holiday on that date." : null),
    done: refreshHolidays,
  })
}
function openModel(m?: AssetModel) {
  const on = m ? assetsByModel.value.get(m.model_no) ?? [] : []
  openRec({
    title: m ? `${m.manufacturer} ${m.model_no}` : "New machine model", subtitle: m ? `${machineKindLabel[m.category ?? ""] ?? "Machine"}. ${modelLine(m)}.` : "A make and model of machine, set on each machine's record.",
    note: m && m.category === "baler" && !(m.bale_time && m.bale_weight) ? "Add the bale time and weight so balers of this model count towards baling capacity." : "",
    fields: [
      { key: "category", label: "Kind", type: "seg", options: kindOptions },
      { key: "manufacturer", label: "Maker", type: "text", required: true },
      { key: "model_no", label: "Model", type: "text", required: true, fixed: true, help: m ? "Can't change once added, as machines refer to it." : "" },
      { key: "bale_time", label: "Minutes per bale", type: "number", show: (f) => f.category === "baler" },
      { key: "bale_weight", label: "Bale weight, lb", type: "number", show: (f) => f.category === "baler" },
      { key: "baler_type", label: "Baler type", type: "seg", options: [{ label: "Vertical", value: "vertical" }, { label: "Horizontal", value: "horizontal" }], show: (f) => f.category === "baler" },
      { key: "baler_size", label: "Size", type: "seg", options: [{ label: "Small", value: "small" }, { label: "Medium", value: "medium" }, { label: "Large", value: "large" }], show: (f) => f.category === "baler" },
      { key: "ram_force", label: "Ram force, kN", type: "number", show: (f) => f.category === "baler" },
      { key: "bale_size", label: "Bale size", type: "text", placeholder: "1200 × 800 × 700 mm", show: (f) => f.category === "baler" },
      { key: "description", label: "Notes", type: "textarea" },
    ],
    initial: m ? { ...m } : { category: "baler" }, isCreate: !m, addLabel: "Add model",
    save: (b) => (m ? modelsApi.update(m.model_no, b as unknown as AssetModel) : modelsApi.create(b as unknown as AssetModel)),
    remove: m ? () => modelsApi.remove(m.model_no) : undefined, blockDelete: on.length ? `On ${plural(on.length, "machine", "machines")}, so it can't be deleted.` : undefined,
    validate: (b) => (!m && (models.value ?? []).some((x) => x.model_no.toLowerCase() === String(b.model_no).toLowerCase()) ? `Model ${b.model_no} is already listed.` : null),
    done: refreshModels,
  })
}
const planTasks = computed(() => (rec.value?.plan ? (pmTasks.value ?? []).filter((t) => t.pm_id === rec.value!.plan!.pm_id) : []))
const planSteps = computed(() => (rec.value?.plan?.description ?? "").split("\n").map((l) => l.trim()).filter((l) => /^\d+\s*[.)]/.test(l)).map((l) => l.replace(/^\d+\s*[.)]\s*/, "").trim()).filter(Boolean))
const newPlanTask = ref("")
const planTaskError = ref<string | null>(null)
const planTaskBusy = ref(false)
async function planTaskDo(fn: () => Promise<unknown>) {
  planTaskBusy.value = true
  planTaskError.value = null
  try { await fn(); await refreshPmTasks() } catch (e) { planTaskError.value = (e as { message?: string }).message ?? "The task list couldn't be changed." } finally { planTaskBusy.value = false }
}
const addPlanTask = () => { const t = newPlanTask.value.trim(); if (!t) return; planTaskDo(async () => { await createTask({ pm_id: rec.value!.plan!.pm_id, task: t }); newPlanTask.value = "" }) }
const stepsToTasks = () => planTaskDo(async () => { for (const s of planSteps.value) await createTask({ pm_id: rec.value!.plan!.pm_id, task: s }) })
function openPlan(p?: PmPlans) {
  const m = p ? machinesByPlan.value.get(p.pm_id) ?? 0 : 0
  newPlanTask.value = ""
  planTaskError.value = null
  openRec({
    title: p ? pmPlanTitle(p) : "New PM plan", subtitle: p ? `${planLine(p)}.` : "A planned service, with the tasks done each time.",
    fields: [
      { key: "pm_id", label: "Plan code", type: "text", required: true, fixed: true, placeholder: "Baler-PM0005" },
      { key: "asset_type", label: "For", type: "select", required: true, options: kindOptions.map((o) => ({ ...o, label: machineKindPlural[o.value] })) },
      { key: "frequency", label: "How often", type: "select", required: true, options: Object.entries(pmFrequencyLabel).map(([value, label]) => ({ value, label: label.charAt(0).toUpperCase() + label.slice(1) })) },
      { key: "owner", label: "Done by", type: "seg", options: Object.entries(pmOwnerLabel).map(([value, label]) => ({ value, label: label.charAt(0).toUpperCase() + label.slice(1) })) },
      { key: "trigger", label: "Comes due", type: "seg", options: Object.entries(pmTriggerLabel).map(([value, label]) => ({ value, label: label.charAt(0).toUpperCase() + label.slice(1) })) },
      { key: "description", label: "Description", type: "textarea" },
      { key: "notes", label: "Notes", type: "textarea" },
    ],
    initial: p ? { ...p } : { asset_type: "baler", frequency: "quarterly", owner: "maintenance_team", trigger: "calendar_based" }, isCreate: !p, addLabel: "Add plan",
    save: (b) => (p ? updatePlan(p.pm_id, b as unknown as PmPlans) : createPlan(b as unknown as PmPlans)),
    remove: p ? () => removePlan(p.pm_id) : undefined, blockDelete: m ? `On ${plural(m, "machine", "machines")}, so it can't be deleted.` : undefined,
    validate: (b) => (!p && (plans.value ?? []).some((x) => x.pm_id.toLowerCase() === String(b.pm_id).toLowerCase()) ? `There's already a plan ${b.pm_id}.` : null),
    done: () => Promise.all([refreshPlans(), refreshPmTasks()]), plan: p,
  })
}
function openCause(c?: DowntimeCause) {
  const n = c ? stopsByCause.value.get(c.cause_id) ?? 0 : 0
  openRec({
    title: c ? c.name : "New cause", subtitle: c ? (n ? `Picked on ${plural(n, "stop", "stops")}.` : "Not picked on any stop yet.") : "Something that stops a machine.",
    fields: [{ key: "name", label: "Name", type: "text", required: true }, { key: "description", label: "When to pick it", type: "textarea" }, { key: "active", label: "Offered on new downtime", type: "switch", help: "Switch off to stop offering it. Past stops keep it." }],
    initial: c ? { ...c } : { active: true }, isCreate: !c, addLabel: "Add cause",
    save: (b) => (c ? updateCause(c.cause_id!, b as unknown as DowntimeCause) : createCause(b as unknown as DowntimeCause)),
    remove: c ? () => removeCause(c.cause_id!) : undefined, blockDelete: n ? "Used on downtime, so switch it off instead." : undefined,
    validate: dupName(causes.value, c), done: refreshCauses,
  })
}
function openFactor(f?: DowntimeFactorType) {
  const n = f ? usesByFactor.value.get(f.factor_type_id) ?? 0 : 0
  openRec({
    title: f ? f.name : "New delay reason", subtitle: f ? (n ? `Given on ${plural(n, "delay", "delays")}.` : "Not given on any delay yet.") : "A reason a repair took longer.",
    fields: [{ key: "name", label: "Name", type: "text", required: true }, { key: "description", label: "When to pick it", type: "textarea" }, { key: "active", label: "Offered on new downtime", type: "switch", help: "Switch off to stop offering it. Past delays keep it." }],
    initial: f ? { ...f } : { active: true }, isCreate: !f, addLabel: "Add reason",
    save: (b) => (f ? updateFactorType(f.factor_type_id!, b as unknown as DowntimeFactorType) : createFactorType(b as unknown as DowntimeFactorType)),
    remove: f ? () => removeFactorType(f.factor_type_id!) : undefined, blockDelete: n ? "Used on downtime, so switch it off instead." : undefined,
    validate: dupName(factorTypes.value, f), done: refreshFactorTypes,
  })
}
function openCategory(c?: PartCategory) {
  const n = c ? partsByCategory.value.get(c.id) ?? 0 : 0
  const twin = c ? duplicateCats.value.find((l) => l.includes(c))?.find((x) => x !== c) : undefined
  openRec({
    title: c ? c.name : "New part category", subtitle: c ? (n ? `${plural(n, "part", "parts")} in it.` : "No parts in it.") : "A group of spare parts.",
    note: twin ? `Looks the same as "${twin.name}". Move its parts across on the inventory page, then delete the empty one.` : "",
    fields: [{ key: "name", label: "Name", type: "text", required: true }],
    initial: c ? { ...c } : {}, isCreate: !c, addLabel: "Add category",
    save: (b) => (c ? updateCategory(c.id!, b as unknown as PartCategory) : createCategory(b as unknown as PartCategory)),
    remove: c ? () => removeCategory(c.id!) : undefined, blockDelete: n ? `Has ${plural(n, "part", "parts")}, so it can't be deleted.` : undefined,
    validate: dupName(categories.value, c), done: refreshCategories,
  })
}
function openCostCentre(c?: CostCentre) {
  openRec({
    title: c ? c.gl_code : "New cost centre", subtitle: c ? finSentences([c.description ?? "", siteName(c.location_id) ?? ""]) + "." : "A GL code budgets and invoices are charged to.",
    fields: [
      { key: "gl_code", label: "GL code", type: "text", required: true, fixed: true },
      { key: "location_id", label: "Site", type: "select", options: (locations.value ?? []).map((l) => ({ label: l.name, value: l.location_id })), placeholder: "Not tied to a site" },
      { key: "description", label: "What it covers", type: "textarea" },
    ],
    initial: c ? { ...c } : {}, isCreate: !c, addLabel: "Add cost centre",
    save: (b) => (c ? updateCostCentre(c.gl_code, b as unknown as CostCentre) : createCostCentre(b as unknown as CostCentre)),
    remove: c ? () => removeCostCentre(c.gl_code) : undefined, deleteText: `Delete ${c?.gl_code}? Budgets charged to it may stop showing.`,
    validate: (b) => (!c && (costCentres.value ?? []).some((x) => x.gl_code === b.gl_code) ? `${b.gl_code} is already listed.` : null),
    done: refreshCostCentres,
  })
}
function openRate(r?: CommodityRate) {
  openRec({
    title: r ? rateText(r) : "New rate", subtitle: r ? `From ${woShortDate(r.effective_date, true)}.` : "Applies from its date until the next rate.",
    fields: [
      { key: "rate_per_lb", label: "US$ a pound", type: "number", step: "0.01", required: true },
      { key: "effective_date", label: "From", type: "date", required: true },
      { key: "notes", label: "Where it comes from", type: "textarea", placeholder: "Average across PET, HDPE and glass" },
    ],
    initial: r ? { ...r } : { effective_date: woTodayIso() }, isCreate: !r, addLabel: "Add rate",
    save: (b) => (r ? ratesApi.update(r.id!, b as unknown as CommodityRate) : ratesApi.create(b as unknown as CommodityRate)),
    remove: r ? () => ratesApi.remove(r.id!) : undefined, deleteText: "Delete this rate? Downtime in its period will be valued at the rate before it.",
    validate: (b) => (Number(b.rate_per_lb) <= 0 ? "The rate has to be more than nothing." : null),
    done: refreshRates,
  })
}

const showChecklist = ref(false)
const checklistMounted = ref(false)
const checklistId = ref<number | null>(null)
function openChecklist(id: number | null) { checklistId.value = id; checklistMounted.value = true; showChecklist.value = true }

function add() {
  const v = view.value
  if (v === "holidays") openHoliday()
  else if (v === "models") openModel()
  else if (v === "plans") openPlan()
  else if (v === "checklists") openChecklist(null)
  else if (v === "causes") openCause()
  else if (v === "delays") openFactor()
  else if (v === "categories") openCategory()
  else if (v === "cost-centres") openCostCentre()
  else openRate()
}
const addLabel = computed(() => ({ holidays: "Add a holiday", models: "Add a model", plans: "Add a plan", checklists: "Add a checklist", causes: "Add a cause", delays: "Add a reason", categories: "Add a category", "cost-centres": "Add a cost centre", rate: "Set a new rate" } as Record<string, string>)[view.value])

const rowBtn = "flex w-full cursor-pointer items-center gap-3 px-3 py-2.5 text-left hover:bg-ground/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan"
const groupHead = "px-3 pb-1.5 pt-2.5 text-[13px] text-ink-2"
</script>

<template>
  <div class="mx-auto w-full max-w-5xl text-ink">
    <div class="mb-5 max-w-3xl">
      <h1 class="font-display text-2xl font-semibold leading-tight sm:text-[1.75rem]">{{ headline }}</h1>
      <p v-if="subline" class="mt-0.5 text-sm text-ink-2">{{ subline }}</p>
    </div>

    <div class="flex flex-col gap-4 md:flex-row md:gap-6">
      <nav class="hidden w-56 shrink-0 md:block" aria-label="Settings">
        <div v-for="g in groups" :key="g.group" class="mb-3">
          <p class="px-3 pb-1 text-[13px] text-ink-2">{{ g.group }}</p>
          <button
            v-for="s in g.items" :key="s.id" type="button" :aria-current="view === s.id ? 'page' : undefined"
            class="block w-full cursor-pointer border-l-2 px-3 py-1 text-left text-sm focus-visible:outline-2 focus-visible:outline-plan"
            :class="view === s.id ? 'border-ink text-ink' : 'border-transparent text-ink-2 hover:text-ink'"
            @click="view = s.id"
          >
            {{ s.label }}<span v-if="s.count != null" class="text-ink-2">, {{ s.count }}</span>
            <span v-if="s.note" class="block text-[13px] text-attn-ink">{{ s.note.charAt(0).toUpperCase() + s.note.slice(1) }}</span>
          </button>
        </div>
      </nav>
      <USelect v-model="view" :items="viewOptions" class="w-full md:hidden" aria-label="Settings section" />

      <section class="min-w-0 flex-1" :aria-labelledby="`sec-${view}`">
        <div class="mb-2 flex flex-wrap items-end justify-between gap-3">
          <div class="min-w-0 max-w-xl">
            <h2 :id="`sec-${view}`" class="font-display text-lg font-semibold">{{ section.label }}</h2>
            <p class="text-[13px] text-ink-2">{{ section.about }}</p>
          </div>
          <UButton v-if="view !== 'auto-pm' && (isAdmin || view !== 'rate')" variant="outline" color="neutral" icon="i-heroicons-plus" @click="add">{{ addLabel }}</UButton>
        </div>

        <div class="rounded-md bg-panel">
          <!-- Holidays -->
          <template v-if="view === 'holidays'">
            <div v-if="yearNeeded && !copyPreview" class="flex flex-wrap items-center gap-3 px-3 py-3">
              <p class="min-w-0 flex-1 basis-64 text-sm text-attn-ink">
                No holidays for {{ yearNeeded }} yet.
                <template v-if="holidayYears.get(latestYear)?.length">Copy {{ latestYear }}'s {{ holidayYears.get(latestYear)!.length }} holidays to {{ yearNeeded }}, with Easter and the moving days worked out.</template>
              </p>
              <UButton v-if="holidayYears.get(latestYear)?.length" variant="outline" color="neutral" @click="startCopy">Copy to {{ yearNeeded }}</UButton>
            </div>
            <div v-if="copyPreview" class="px-3 pb-3 pt-2.5">
              <h3 class="text-sm font-medium">{{ yearNeeded ?? latestYear + 1 }}, to be added</h3>
              <p class="text-[13px] text-ink-2">Check these against the government's list before adding them.</p>
              <ul class="mt-2">
                <li v-for="h in copyPreview" :key="h.name" class="flex flex-wrap items-baseline gap-x-3 border-t border-rule py-1.5 text-sm">
                  <span class="min-w-0 flex-1">{{ h.name }}</span>
                  <span class="text-[13px]" :class="h.check ? 'text-attn-ink' : 'text-ink-2'">{{ h.check ? "Same date, check it" : h.rule }}</span>
                  <span class="w-28 text-right tabular-nums">{{ holidayDate(h.holiday_date) }}</span>
                </li>
              </ul>
              <p v-if="copyError" class="mt-2 rounded-[4px] bg-down/10 px-3 py-2 text-sm text-down" role="alert">{{ copyError }}</p>
              <div class="mt-2 flex justify-end gap-2">
                <UButton variant="ghost" color="neutral" @click="copyPreview = null">Cancel</UButton>
                <UButton :loading="copying" @click="addCopied">Add these {{ copyPreview.length }} holidays</UButton>
              </div>
            </div>
            <div v-for="(y, yi) in shownYears" :key="y" :class="yi || yearNeeded || copyPreview ? 'border-t border-rule' : ''">
              <h3 :class="groupHead">{{ y }}</h3>
              <ul>
                <li v-for="h in holidayYears.get(y)" :key="h.holiday_id" class="border-t border-rule">
                  <button type="button" :class="rowBtn" @click="openHoliday(h)">
                    <span class="min-w-0 flex-1 text-[14px]" :class="h.holiday_date < woTodayIso() ? 'text-ink-2' : ''">{{ h.name }}</span>
                    <span class="shrink-0 text-sm tabular-nums text-ink-2">{{ holidayDate(h.holiday_date) }}{{ h.holiday_date < woTodayIso() ? ", passed" : "" }}</span>
                  </button>
                </li>
              </ul>
            </div>
          </template>

          <!-- Machine models -->
          <template v-else-if="view === 'models'">
            <div v-for="(g, gi) in modelGroups" :key="g.kind" :class="gi ? 'border-t border-rule' : ''">
              <h3 :class="groupHead">{{ machineKindPlural[g.kind] ?? "Other" }}</h3>
              <ul>
                <li v-for="m in g.rows" :key="m.model_no" class="border-t border-rule">
                  <button type="button" :class="rowBtn" @click="openModel(m)">
                    <span class="min-w-0 flex-1">
                      <span class="block text-[14px]">{{ m.manufacturer }} {{ m.model_no }}</span>
                      <span class="block text-[13px]" :class="m.category === 'baler' && !(m.bale_time && m.bale_weight) && assetsByModel.get(m.model_no)?.length ? 'text-attn-ink' : 'text-ink-2'">{{ modelLine(m) }}</span>
                    </span>
                  </button>
                </li>
              </ul>
            </div>
          </template>

          <!-- PM plans -->
          <template v-else-if="view === 'plans'">
            <div v-for="(g, gi) in planGroups" :key="g.kind" :class="gi ? 'border-t border-rule' : ''">
              <h3 :class="groupHead">{{ machineKindPlural[g.kind] ?? "Other" }}</h3>
              <ul>
                <li v-for="p in g.rows" :key="p.pm_id" class="border-t border-rule">
                  <button type="button" :class="rowBtn" @click="openPlan(p)">
                    <span class="min-w-0 flex-1">
                      <span class="block text-[14px]">{{ pmPlanTitle(p) }}</span>
                      <span class="block text-[13px] text-ink-2">{{ planLine(p) }}</span>
                      <span v-if="planWarn(p)" class="block text-[13px] text-attn-ink sm:hidden">{{ planWarn(p) }}</span>
                    </span>
                    <span v-if="planWarn(p)" class="hidden shrink-0 text-right text-[13px] text-attn-ink sm:block">{{ planWarn(p) }}</span>
                  </button>
                </li>
              </ul>
            </div>
          </template>

          <!-- Checklists -->
          <template v-else-if="view === 'checklists'">
            <div v-for="(g, gi) in checklistGroups" :key="g.kind" :class="gi ? 'border-t border-rule' : ''">
              <h3 :class="groupHead">{{ machineKindPlural[g.kind] ?? "Other" }}</h3>
              <ul>
                <li v-for="t in g.rows" :key="t.id" class="border-t border-rule">
                  <button type="button" :class="rowBtn" @click="openChecklist(t.id!)">
                    <span class="min-w-0 flex-1" :class="t.active === false ? 'text-ink-2' : ''">
                      <span class="block text-[14px]">{{ t.name }}</span>
                      <span class="block text-[13px] text-ink-2">{{ finSentences([
                        (checkFrequencyLabel[t.frequency] ?? "").replace(/^./, (c) => c.toUpperCase()),
                        `${plural(itemsByTemplate.get(t.id) ?? 0, "question", "questions")}${criticalByTemplate.get(t.id) ? `, ${criticalByTemplate.get(t.id)} critical` : ""}`,
                        usesByTemplate.get(t.id) ? `Used ${plural(usesByTemplate.get(t.id)!, "time", "times")}` : "Not used yet",
                        t.active === false ? "Switched off" : "",
                      ]) }}</span>
                    </span>
                  </button>
                </li>
              </ul>
            </div>
            <p v-if="kindsNoChecklist.length" class="border-t border-rule px-3 py-2.5 text-sm text-attn-ink">
              {{ kindsNoChecklist.map((k) => machineKindPlural[k]).join(" and ") }} have no checklist, so they can't be inspected here.
            </p>
          </template>

          <!-- Automatic PM work orders -->
          <AutoPmSettings v-else-if="view === 'auto-pm'" />

          <!-- Causes -->
          <ul v-else-if="view === 'causes'">
            <li v-for="(c, i) in causeRows" :key="c.cause_id" :class="i ? 'border-t border-rule' : ''">
              <button type="button" :class="rowBtn" @click="openCause(c)">
                <span class="min-w-0 flex-1" :class="c.active === false ? 'text-ink-2' : ''">
                  <span class="block text-[14px]">{{ c.name }}</span>
                  <span v-if="c.description || c.active === false" class="block text-[13px] text-ink-2">{{ finSentences([c.active === false ? "Switched off" : "", c.description ?? ""]) }}</span>
                </span>
                <span class="shrink-0 text-sm tabular-nums text-ink-2">{{ stopsByCause.get(c.cause_id) ? plural(stopsByCause.get(c.cause_id)!, "stop", "stops") : "Not used" }}</span>
              </button>
            </li>
          </ul>

          <!-- Delay reasons -->
          <ul v-else-if="view === 'delays'">
            <li v-for="(f, i) in factorRows" :key="f.factor_type_id" :class="i ? 'border-t border-rule' : ''">
              <button type="button" :class="rowBtn" @click="openFactor(f)">
                <span class="min-w-0 flex-1" :class="f.active === false ? 'text-ink-2' : ''">
                  <span class="block text-[14px]">{{ f.name }}</span>
                  <span v-if="f.description || f.active === false" class="block truncate text-[13px] text-ink-2">{{ finSentences([f.active === false ? "Switched off" : "", f.description ?? ""]) }}</span>
                </span>
                <span class="shrink-0 text-sm tabular-nums text-ink-2">{{ usesByFactor.get(f.factor_type_id) ? plural(usesByFactor.get(f.factor_type_id)!, "delay", "delays") : "Not used" }}</span>
              </button>
            </li>
          </ul>

          <!-- Part categories -->
          <template v-else-if="view === 'categories'">
            <p v-for="l in duplicateCats" :key="l[0].id" class="px-3 py-2.5 text-sm text-attn-ink">
              {{ l.map((c) => `"${c.name}"`).join(" and ") }} look like the same thing. Move the parts into one, then delete the other.
            </p>
            <ul :class="duplicateCats.length ? 'border-t border-rule' : ''">
              <li v-for="(c, i) in categoryRows" :key="c.id" :class="i ? 'border-t border-rule' : ''">
                <button type="button" :class="rowBtn" @click="openCategory(c)">
                  <span class="min-w-0 flex-1 text-[14px]">{{ c.name }}</span>
                  <span class="shrink-0 text-sm tabular-nums" :class="duplicateCats.some((l) => l.includes(c)) ? 'text-attn-ink' : 'text-ink-2'">{{ partsByCategory.get(c.id) ? plural(partsByCategory.get(c.id)!, "part", "parts") : "Empty" }}</span>
                </button>
              </li>
            </ul>
          </template>

          <!-- Cost centres -->
          <ul v-else-if="view === 'cost-centres'">
            <li v-for="(c, i) in costCentreRows" :key="c.gl_code" :class="i ? 'border-t border-rule' : ''">
              <button type="button" :class="rowBtn" @click="openCostCentre(c)">
                <span class="w-28 shrink-0 text-[14px] tabular-nums">{{ c.gl_code }}</span>
                <span class="min-w-0 flex-1 truncate text-sm text-ink-2">{{ c.description }}</span>
                <span class="hidden shrink-0 text-sm text-ink-2 sm:block">{{ siteName(c.location_id) }}</span>
              </button>
            </li>
          </ul>

          <!-- Recycling rate -->
          <template v-else>
            <div v-if="currentRate" class="px-3 py-3">
              <p class="font-display text-xl font-semibold">{{ rateText(currentRate) }}</p>
              <p class="text-[13px] text-ink-2">{{ finSentences([`Since ${woShortDate(currentRate.effective_date, true)}`, currentRate.notes ?? ""]) }}</p>
            </div>
            <h3 :class="[groupHead, 'border-t border-rule']">Every rate, newest first</h3>
            <ul>
              <li v-for="r in rateRows" :key="r.id" class="border-t border-rule">
                <button type="button" :class="rowBtn" @click="openRate(r)">
                  <span class="min-w-0 flex-1">
                    <span class="block text-[14px]">{{ rateText(r) }}</span>
                    <span v-if="r.notes" class="block truncate text-[13px] text-ink-2">{{ r.notes }}</span>
                  </span>
                  <span class="shrink-0 text-sm tabular-nums text-ink-2">From {{ woShortDate(r.effective_date, true) }}</span>
                </button>
              </li>
            </ul>
          </template>
        </div>
      </section>
    </div>

    <SettingModal
      v-if="rec" v-model:open="showRec" :title="rec.title" :subtitle="rec.subtitle" :note="rec.note" :fields="rec.fields" :initial="rec.initial"
      :is-create="rec.isCreate" :add-label="rec.addLabel" :save="rec.save" :remove="rec.remove" :delete-text="rec.deleteText"
      :block-delete="rec.blockDelete" :validate="rec.validate" @done="rec?.done()"
    >
      <div v-if="rec.plan" class="mt-5">
        <h3 class="border-t border-ink pt-3 font-display text-base font-semibold">Tasks, {{ planTasks.length }}</h3>
        <p class="text-[13px] text-ink-2">Ticked off on each work order for this plan. Changes here save straight away.</p>
        <div v-if="!planTasks.length && planSteps.length" class="mt-2 rounded-[4px] bg-attn/15 px-3 py-2 text-sm">
          The description has {{ planSteps.length }} numbered steps.
          <button type="button" class="cursor-pointer text-plan underline-offset-2 hover:underline" :disabled="planTaskBusy" @click="stepsToTasks">Turn them into tasks</button>
        </div>
        <ol class="mt-2">
          <li v-for="(t, i) in planTasks" :key="t.id" class="flex items-start gap-2 border-t border-rule py-1.5 text-sm">
            <span class="w-6 shrink-0 text-right text-ink-2 tabular-nums">{{ i + 1 }}</span>
            <span class="min-w-0 flex-1">{{ t.task }}</span>
            <button type="button" class="shrink-0 cursor-pointer rounded-[3px] p-0.5 text-ink-2 hover:text-down focus-visible:outline-2 focus-visible:outline-plan" :aria-label="`Remove task ${i + 1}`" :disabled="planTaskBusy" @click="planTaskDo(() => removeTask(t.id!))">
              <UIcon name="i-heroicons-x-mark" class="h-4 w-4" />
            </button>
          </li>
        </ol>
        <form class="mt-1 flex gap-2 border-t border-rule pt-2" @submit.prevent="addPlanTask">
          <UInput v-model="newPlanTask" placeholder="Add a task" class="min-w-0 flex-1" aria-label="New task" />
          <UButton type="submit" variant="outline" color="neutral" :loading="planTaskBusy" :disabled="!newPlanTask.trim()">Add</UButton>
        </form>
        <p v-if="planTaskError" class="mt-2 text-sm text-down" role="alert">{{ planTaskError }}</p>
      </div>
    </SettingModal>
    <ChecklistModal v-if="checklistMounted" v-model:open="showChecklist" :template-id="checklistId" @saved="refreshTemplates(); refreshItems()" />
  </div>
</template>
