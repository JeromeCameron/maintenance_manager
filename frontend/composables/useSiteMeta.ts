import type { Asset, AssetModel, AssetScores, Location } from "~/types"

/** Site words and sums shared by the locations page and the site record. */

export const siteTypeLabel: Record<string, string> = { depot: "Depot", redemption_centre: "Redemption centre" }

/** Machines that still count at a site: retired and disposed ones are left off. */
export const siteInService = (a: Asset) => !["retired", "disposed"].includes(a.status as string)

/** Pounds a site's running balers can bale in one shift, from their models' bale time and weight. */
export function siteShiftCapacity(loc: Partial<Location>, machines: Asset[], models: AssetModel[]) {
  const minutes = (loc.shift_length || 8) * 60
  let lb = 0
  let counted = 0
  let missing = 0
  for (const a of machines) {
    if (a.category !== "baler" || a.status !== "operational") continue
    const m = models.find((x) => x.model_no === a.model_no)
    if (!m?.bale_time || !m.bale_weight) { missing++; continue }
    lb += Math.floor(minutes / m.bale_time) * m.bale_weight
    counted++
  }
  return { lb, counted, missing }
}
export const siteLb = (lb: number) => `${Math.round(lb).toLocaleString()} lb`

/** Criticality out of 12, the same sum the assets page uses. */
export const siteCriticality = (s?: AssetScores) =>
  s ? (s.safety_score ?? 0) + (s.operational_score ?? 0) + (s.backup_score ?? 0) + (s.repair_score ?? 0) + (s.usage_score ?? 0) : null

export function siteListNames(names: string[]): string {
  return names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`
}
