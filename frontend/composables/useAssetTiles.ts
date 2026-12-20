import type { Asset } from "~/types"

/**
 * Status words, tile colours and tile labels shared by the dashboard board,
 * the assets table and the asset record, so an asset looks the same everywhere.
 */
export const assetStatusLabel: Record<string, string> = {
  operational: "Running",
  maintenance: "In maintenance",
  out_of_service: "Down",
  retired: "Retired",
  disposed: "Disposed",
}

export const assetTileClass: Record<string, string> = {
  operational: "bg-run text-white",
  maintenance: "bg-attn text-[#3A2800]",
  out_of_service: "bg-down text-white outline-2 outline-offset-2 outline-down",
  retired: "bg-transparent text-ink-2 ring-1 ring-inset ring-rule",
  disposed: "bg-transparent text-ink-2 ring-1 ring-inset ring-rule",
}

export const assetTypeLetter: Record<string, string> = { baler: "B", forklift: "F", scale: "S", conveyor: "C", bobcat: "K" }
export const assetTypeName: Record<string, string> = { B: "baler", F: "forklift", S: "scale", C: "conveyor", K: "bobcat" }

const letterOf = (cat: string) => assetTypeLetter[cat] ?? cat.charAt(0).toUpperCase()

/**
 * Tile labels are a type letter plus a number within the site (B2 = baler 2).
 * Assets whose alias (or id) ends in a number keep it; the rest take the next free number.
 */
export function assetTileLabels(groups: Asset[][]): Record<string, string> {
  const labels: Record<string, string> = {}
  for (const assets of groups) {
    const used = new Set<string>()
    for (const a of assets) {
      const n = a.alias?.match(/(\d+)\s*$/)?.[1] ?? a.asset_id.match(/-(\d{1,2})$/)?.[1]
      const label = n && `${letterOf(a.category)}${Number(n)}`
      if (label && !used.has(label)) { labels[a.asset_id] = label; used.add(label) }
    }
    for (const a of assets) {
      if (labels[a.asset_id]) continue
      let i = 1
      while (used.has(`${letterOf(a.category)}${i}`)) i++
      labels[a.asset_id] = `${letterOf(a.category)}${i}`
      used.add(labels[a.asset_id])
    }
  }
  return labels
}

/** Groups assets by site, the same way the dashboard board does. */
export function groupAssetsBySite(assets: Asset[]): Asset[][] {
  const bySite = new Map<string, Asset[]>()
  for (const a of assets) {
    const key = a.location_id != null ? String(a.location_id) : "unassigned"
    if (!bySite.has(key)) bySite.set(key, [])
    bySite.get(key)!.push(a)
  }
  for (const list of bySite.values()) list.sort((x, y) => x.asset_id.localeCompare(y.asset_id, undefined, { numeric: true }))
  return [...bySite.values()]
}
