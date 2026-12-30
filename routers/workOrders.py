from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import HTMLResponse
from sqlmodel import Session

import crud.workOrders as work_orders

import utils.cache as cache
from auth.dependencies import require_admin
from schema.database import get_session
from schema.models import (
    ReactivityStats,
    ReactivityTrendMonth,
    User,
    WorkOrder,
    WorkOrderAssign,
    WorkOrderPart,
    WorkOrderRead,
)
from utils.work_order_print import generate_work_order_print_html

_WO_TTL = 300  # 5 minutes


def _bust_wo_cache() -> None:
    cache.bust_prefix("work-orders:")


def _read(session: Session, work_order: WorkOrder) -> WorkOrderRead:
    return work_orders.with_assignees(session, [work_order])[0]


router = APIRouter(prefix="/api/work-orders", tags=["WorkOrder"])
work_order_part_router = APIRouter(prefix="/api/work-order-parts", tags=["WorkOrderPart"])


# ------------------------------------------------------------------
# Work Order endpoints


@router.get("/reactivity", status_code=status.HTTP_200_OK, response_model=ReactivityStats)
async def get_reactivity_stats(session: Session = Depends(get_session)):
    cached = cache.get("work-orders:reactivity")
    if cached is not None:
        return cached
    result = work_orders.get_reactivity_stats(session)
    cache.set("work-orders:reactivity", result, ttl_seconds=_WO_TTL)
    return result


@router.get("/reactivity/trend", status_code=status.HTTP_200_OK, response_model=list[ReactivityTrendMonth])
async def get_reactivity_trend(months: int = 6, session: Session = Depends(get_session)):
    key = f"work-orders:reactivity-trend:{months}"
    cached = cache.get(key)
    if cached is not None:
        return cached
    result = work_orders.get_reactivity_trend(session, months)
    cache.set(key, result, ttl_seconds=_WO_TTL)
    return result


@router.get("", status_code=status.HTTP_200_OK, response_model=list[WorkOrderRead])
async def get_work_orders(session: Session = Depends(get_session)):
    cached = cache.get("work-orders:all")
    if cached is not None:
        return cached
    result = work_orders.with_assignees(session, work_orders.get_work_orders(session))
    cache.set("work-orders:all", result, ttl_seconds=_WO_TTL)
    return result


@router.get("/asset/{asset_id}", status_code=status.HTTP_200_OK, response_model=list[WorkOrderRead])
async def get_work_orders_by_asset(asset_id: str, session: Session = Depends(get_session)):
    key = f"work-orders:asset:{asset_id}"
    cached = cache.get(key)
    if cached is not None:
        return cached
    result = work_orders.with_assignees(session, work_orders.get_work_orders_by_asset(session, asset_id))
    cache.set(key, result, ttl_seconds=_WO_TTL)
    return result


@router.get("/supplier/{supplier_id}", status_code=status.HTTP_200_OK, response_model=list[WorkOrderRead])
async def get_work_orders_by_supplier(supplier_id: int, session: Session = Depends(get_session)):
    return work_orders.with_assignees(session, work_orders.get_work_orders_by_supplier(session, supplier_id))


@router.get("/{work_order_id}", status_code=status.HTTP_200_OK, response_model=WorkOrderRead)
async def get_work_order(work_order_id: int, session: Session = Depends(get_session)):
    wo = work_orders.get_work_order(session, work_order_id)
    if not wo:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Work order not found")
    return _read(session, wo)


@router.get("/{work_order_id}/print", response_class=HTMLResponse)
async def print_work_order(work_order_id: int, session: Session = Depends(get_session)):
    try:
        html = generate_work_order_print_html(session, work_order_id)
    except ValueError:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Work order not found")
    return HTMLResponse(content=html)


@router.post("", status_code=status.HTTP_201_CREATED, response_model=WorkOrderRead)
async def add_work_order(work_order: WorkOrder, session: Session = Depends(get_session)):
    work_order.auto_created = False  # only the app itself sets this
    work_order.pm_due_date = None
    result = work_orders.add_work_order(session, work_order)
    _bust_wo_cache()
    return _read(session, result)


@router.put("/{work_order_id}", status_code=status.HTTP_200_OK, response_model=WorkOrderRead)
async def update_work_order(
    work_order_id: int, data: WorkOrder, session: Session = Depends(get_session)
):
    wo = work_orders.update_work_order(session, work_order_id, data)
    if wo is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Work order not found")
    _bust_wo_cache()
    return _read(session, wo)


@router.put("/{work_order_id}/assignee", response_model=WorkOrderRead)
async def assign_work_order(
    work_order_id: int,
    body: WorkOrderAssign,
    session: Session = Depends(get_session),
    admin: User = Depends(require_admin),
):
    try:
        wo = work_orders.assign_work_order(session, work_order_id, body.user_id, admin.id)
    except work_orders.AssignmentError as e:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(e))
    if wo is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Work order not found")
    _bust_wo_cache()
    return _read(session, wo)


@router.delete("/{work_order_id}/assignee", response_model=WorkOrderRead, dependencies=[Depends(require_admin)])
async def unassign_work_order(work_order_id: int, session: Session = Depends(get_session)):
    try:
        wo = work_orders.unassign_work_order(session, work_order_id)
    except work_orders.AssignmentError as e:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(e))
    if wo is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Work order not found")
    _bust_wo_cache()
    return _read(session, wo)


@router.delete("/{work_order_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_work_order(work_order_id: int, session: Session = Depends(get_session)):
    deleted = work_orders.delete_work_order(session, work_order_id)
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Work order not found")
    _bust_wo_cache()


# ------------------------------------------------------------------
# Work Order Part endpoints


@work_order_part_router.get("", status_code=status.HTTP_200_OK, response_model=list[WorkOrderPart])
async def get_work_order_parts(session: Session = Depends(get_session)):
    return work_orders.get_work_order_parts(session)


@work_order_part_router.get("/work-order/{work_order_id}", status_code=status.HTTP_200_OK, response_model=list[WorkOrderPart])
async def get_work_order_parts_by_work_order(work_order_id: int, session: Session = Depends(get_session)):
    return work_orders.get_work_order_parts_by_work_order(session, work_order_id)


@work_order_part_router.get("/{work_order_part_id}", status_code=status.HTTP_200_OK, response_model=WorkOrderPart)
async def get_work_order_part(work_order_part_id: int, session: Session = Depends(get_session)):
    wop = work_orders.get_work_order_part(session, work_order_part_id)
    if not wop:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Work order part not found")
    return wop


@work_order_part_router.post("", status_code=status.HTTP_201_CREATED, response_model=WorkOrderPart)
async def add_work_order_part(work_order_part: WorkOrderPart, session: Session = Depends(get_session)):
    return work_orders.add_work_order_part(session, work_order_part)


@work_order_part_router.put("/{work_order_part_id}", status_code=status.HTTP_200_OK, response_model=WorkOrderPart)
async def update_work_order_part(
    work_order_part_id: int, data: WorkOrderPart, session: Session = Depends(get_session)
):
    wop = work_orders.update_work_order_part(session, work_order_part_id, data)
    if wop is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Work order part not found")
    return wop


@work_order_part_router.delete("/{work_order_part_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_work_order_part(work_order_part_id: int, session: Session = Depends(get_session)):
    deleted = work_orders.delete_work_order_part(session, work_order_part_id)
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Work order part not found")


if __name__ == "__main__":
    raise NotImplementedError("This functionality is not implemented.")
