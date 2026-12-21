import type { Asset, AssetPM, Holiday, Issue, Part, StockLevel, WorkOrder } from "~/types"

/**
 * The small counts beside the menu items. Loaded in the browser after the page, in one bundle,
 * and refreshed when the route changes (at most once a minute). Uses the same rules as each page.
 */
export interface NavCount { text: string; tone: "down" | "attn" | "plain" }

const REFRESH_MS = 60 * 1000

export function useNavCounts() {
  const { get } = useApi()
  const route = useRoute()
  const { user } = useAuth()

  const { data, refresh } = useLazyAsyncData("nav-counts", async () => {
    const safe = <T,>(p: Promise<T>, fallback: T) => p.catch(() => fallback)
    const [wos, assets, pms, issues, parts, levels, holidays] = await Promise.all([
      safe(get<WorkOrder[]>("/work-orders"), []),
      safe(get<Asset[]>("/assets"), []),
      safe(get<AssetPM[]>("/maintenance/asset-pms"), []),
      safe(get<Issue[]>("/issues"), []),
      safe(get<Part[]>("/inventory/parts"), []),
      safe(get<StockLevel[]>("/inventory/stock-levels"), []),
      safe(get<Holiday[]>("/holidays"), []),
    ])
    const byId = new Map(assets.map((a) => [a.asset_id, a]))
    const qty = new Map<string, number>()
    for (const l of levels) if (l.part_no) qty.set(l.part_no, (qty.get(l.part_no) ?? 0) + l.quantity)
    const today = woToday()
    const years = new Set(holidays.map((h) => Number(h.holiday_date.slice(0, 4))))
    const y = today.getFullYear()
    return {
      openWos: wos.filter((w) => !WO_DONE.includes(w.status)).length,
      down: assets.filter((a) => a.status === "out_of_service").length,
      pmOverdue: pms.filter((p) => pmDueState(p, byId.get(p.asset_id ?? "")) === "overdue").length,
      issuesOpen: issues.filter(issueNeedsDecision).length,
      partsOut: parts.filter((p) => p.is_active !== false && stockState(p, qty.get(p.part_no) ?? 0) === "out").length,
      holidaysNeeded: !years.has(y) ? y : today.getMonth() >= 9 && !years.has(y + 1) ? y + 1 : null,
    }
  }, { server: false })

  let last = Date.now()
  watch(() => route.path, () => {
    if (Date.now() - last < REFRESH_MS) return
    last = Date.now()
    refresh()
  })

  const counts = computed<Record<string, NavCount | undefined>>(() => {
    const d = data.value
    if (!d || !user.value) return {}
    const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
    return {
      "/work-orders": d.openWos ? { text: `${d.openWos} open`, tone: "plain" } : undefined,
      "/downtime": d.down ? { text: `${d.down} down`, tone: "down" } : undefined,
      "/issues": d.issuesOpen ? { text: plural(d.issuesOpen, "to decide", "to decide"), tone: "plain" } : undefined,
      "/maintenance": d.pmOverdue ? { text: `${d.pmOverdue} overdue`, tone: "attn" } : undefined,
      "/inventory": d.partsOut ? { text: `${d.partsOut} out`, tone: "attn" } : undefined,
      "/settings": d.holidaysNeeded ? { text: `needs ${d.holidaysNeeded}`, tone: "attn" } : undefined,
    }
  })

  return { counts, refresh }
}
