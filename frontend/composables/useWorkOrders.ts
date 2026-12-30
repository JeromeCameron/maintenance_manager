import type { WorkOrder, WorkOrderPart } from "~/types"

export function useWorkOrders() {
  const { get, post, put, del } = useApi()

  const getAll = () => get<WorkOrder[]>("/work-orders")
  const getOne = (id: number) => get<WorkOrder>(`/work-orders/${id}`)
  const create = (data: WorkOrder) => post<WorkOrder>("/work-orders", data)
  const update = (id: number, data: WorkOrder) => put<WorkOrder>(`/work-orders/${id}`, data)
  const remove = (id: number) => del(`/work-orders/${id}`)

  // Admins only. The person gets the work order as a task.
  const assign = (id: number, userId: number) => put<WorkOrder>(`/work-orders/${id}/assignee`, { user_id: userId })
  const unassign = (id: number) => del(`/work-orders/${id}/assignee`)

  const getByAsset = (assetId: string) => get<WorkOrder[]>(`/work-orders/asset/${assetId}`)
  const getBySupplier = (supplierId: number) => get<WorkOrder[]>(`/work-orders/supplier/${supplierId}`)

  const getParts = () => get<WorkOrderPart[]>("/work-order-parts")
  const getPartsByWorkOrder = (workOrderId: number) => get<WorkOrderPart[]>(`/work-order-parts/work-order/${workOrderId}`)
  const addPart = (data: WorkOrderPart) => post<WorkOrderPart>("/work-order-parts", data)
  const updatePart = (id: number, data: WorkOrderPart) => put<WorkOrderPart>(`/work-order-parts/${id}`, data)
  const removePart = (id: number) => del(`/work-order-parts/${id}`)

  return { getAll, getOne, getByAsset, getBySupplier, create, update, remove, assign, unassign, getParts, getPartsByWorkOrder, addPart, updatePart, removePart }
}
