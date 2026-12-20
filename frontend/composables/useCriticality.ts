import type { AssetScores } from "~/types"

/** Criticality scoring shared by the assets list and the asset modal. */
export function useCriticality() {
  const criticalityTotal = (s: AssetScores): number =>
    (s.safety_score ?? 0) + (s.operational_score ?? 0) + (s.backup_score ?? 0) + (s.repair_score ?? 0) + (s.usage_score ?? 0)

  function getCriticalityTier(total: number): { label: string; color: string } {
    if (total >= 10) return { label: "Critical", color: "text-red-600" }
    if (total >= 7)  return { label: "High",     color: "text-orange-500" }
    if (total >= 4)  return { label: "Medium",   color: "text-amber-500" }
    return              { label: "Low",      color: "text-green-600" }
  }

  function getRiskFlag(s: { usage_score?: number | null; operational_score?: number | null }): { label: string; color: string; bg: string } {
    const u = s.usage_score ?? 0
    const o = s.operational_score ?? 0
    if (u === 2 && o >= 2) return { label: "High Risk",   color: "text-red-700",    bg: "bg-red-50 border-red-200" }
    if (u >= 1 && o >= 1)  return { label: "Medium Risk", color: "text-amber-700",  bg: "bg-amber-50 border-amber-200" }
    return                         { label: "Low Risk",    color: "text-green-700",  bg: "bg-green-50 border-green-200" }
  }

  return { criticalityTotal, getCriticalityTier, getRiskFlag }
}
