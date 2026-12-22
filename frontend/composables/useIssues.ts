import type { Issue, WorkOrder } from "~/types"

/** The starting details for a work order made from an issue */
export function workOrderFromIssue(i: Issue): Partial<WorkOrder> {
  return {
    asset_id: i.asset_id,
    description: i.description.split("\n")[0]!.trim(),
    notes: i.description.includes("\n") ? i.description : undefined,
    priority: i.severity === "critical" || i.severity === "high" ? "High" : i.severity === "medium" ? "Medium" : "Low",
    typ: "corrective",
    planned: false,
  }
}

export function useIssues() {
  const { get, post, put, del } = useApi()

  const getAll = () => get<Issue[]>("/issues")
  const getOne = (id: number) => get<Issue>(`/issues/${id}`)
  const getByAsset = (assetId: string) => get<Issue[]>(`/issues/asset/${assetId}`)
  const create = (data: Issue) => post<Issue>("/issues", data)
  const update = (id: number, data: Partial<Issue>) => put<Issue>(`/issues/${id}`, data)
  const remove = (id: number) => del(`/issues/${id}`)

  return { getAll, getOne, getByAsset, create, update, remove }
}
