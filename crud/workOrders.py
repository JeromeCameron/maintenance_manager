from datetime import date, datetime
from typing import Optional, Sequence

from sqlalchemy import func
from sqlmodel import Session, select

from crud.inventory import _apply_transaction
from crud.maintenance import record_service_from_work_order
from schema.models import (
    AssetPM,
    ReactivityStats,
    ReactivityTrendMonth,
    StockTransaction,
    Task,
    TaskPriority,
    TaskStatus,
    TransactionType,
    User,
    UserRole,
    WorkOrder,
    WorkOrderPart,
    WorkOrderRead,
    WorkOrderStatus,
)
from utils.utils import clean_update_payload, now_local


def _next_work_order_id(session: Session) -> int:
    max_id = session.exec(select(func.max(WorkOrder.work_order_id))).first()
    return max(max_id or 0, 999) + 1


def _pm_service(work_order: WorkOrder) -> tuple[Optional[int], Optional[date]]:
    """The PM schedule this work order has serviced and when, or (None, None) if it hasn't."""
    done = work_order.status in (WorkOrderStatus.completed, WorkOrderStatus.closed)
    if done and work_order.asset_pm_id and work_order.date_completed:
        return work_order.asset_pm_id, work_order.date_completed
    return None, None


# ------------------------------------------------------------------
# Assignment: a work order is assigned through one task, which follows the work order

_TASK_STATUS = {
    WorkOrderStatus.requested: TaskStatus.not_started,
    WorkOrderStatus.scheduled: TaskStatus.not_started,
    WorkOrderStatus.in_progress: TaskStatus.in_progress,
    WorkOrderStatus.awaiting_parts: TaskStatus.on_hold,
    WorkOrderStatus.awaiting_po: TaskStatus.on_hold,
    WorkOrderStatus.on_hold: TaskStatus.on_hold,
    WorkOrderStatus.completed: TaskStatus.completed,
    WorkOrderStatus.closed: TaskStatus.completed,
    WorkOrderStatus.cancelled: TaskStatus.archived,
}
_FINISHED = (WorkOrderStatus.completed, WorkOrderStatus.closed, WorkOrderStatus.cancelled)


class AssignmentError(ValueError):
    """The assignment isn't allowed; the message says why."""


def _get_assignment(session: Session, work_order_id: int) -> Optional[Task]:
    return session.exec(
        select(Task).where(Task.work_order_id == work_order_id, Task.is_wo_assignment)
    ).first()


def _follow_work_order(task: Task, work_order: WorkOrder) -> None:
    """Copy onto the assignment task everything the work order decides."""
    first_line = (work_order.description or "").strip().split("\n")[0].strip()
    if len(first_line) > 120:
        first_line = f"{first_line[:119].rstrip()}…"
    task.title = first_line or f"Work order {work_order.work_order_id}"
    task.asset_id = work_order.asset_id
    task.due_date = work_order.expected_date
    priority = (work_order.priority or "").lower()
    task.priority = TaskPriority(priority) if priority in ("low", "medium", "high") else TaskPriority.medium

    task.status = _TASK_STATUS[work_order.status]
    if task.status != TaskStatus.completed:
        task.completed_at = None
    else:
        done_on = work_order.date_completed or (task.completed_at or now_local()).date()
        if task.completed_at is None or task.completed_at.date() != done_on:
            task.completed_at = datetime.combine(done_on, now_local().time())


def with_assignees(session: Session, found: Sequence[WorkOrder]) -> list[WorkOrderRead]:
    ids = [w.work_order_id for w in found]
    assigned = dict(
        session.exec(
            select(Task.work_order_id, Task.assigned_to).where(
                Task.is_wo_assignment, Task.work_order_id.in_(ids)  # type: ignore[union-attr]
            )
        ).all()
    ) if ids else {}
    result = []
    for w in found:
        read = WorkOrderRead.model_validate(w)
        read.assigned_to = assigned.get(w.work_order_id)
        result.append(read)
    return result


def assign_work_order(
    session: Session, work_order_id: int, user_id: int, assigned_by: Optional[int]
) -> Optional[WorkOrder]:
    """Assign, or reassign, a work order. The person gets it as a task."""
    work_order = session.get(WorkOrder, work_order_id)
    if work_order is None:
        return None
    if work_order.status in _FINISHED:
        raise AssignmentError("This work order is finished. Reopen it to change who it's assigned to.")
    user = session.get(User, user_id)
    if user is None or not user.active:
        raise AssignmentError("That person doesn't have an active account.")
    if user.role == UserRole.moderator:
        raise AssignmentError("Moderators can only view work orders, so they can't be assigned one.")

    task = _get_assignment(session, work_order_id)
    if task is None:
        task = Task(title="", work_order_id=work_order_id, user_id=assigned_by, is_wo_assignment=True)
    task.assigned_to = user_id
    _follow_work_order(task, work_order)
    task.updated_at = now_local()
    session.add(task)
    session.commit()
    session.refresh(work_order)
    return work_order


def unassign_work_order(session: Session, work_order_id: int) -> Optional[WorkOrder]:
    work_order = session.get(WorkOrder, work_order_id)
    if work_order is None:
        return None
    task = _get_assignment(session, work_order_id)
    if task is not None:
        if work_order.status in _FINISHED:
            raise AssignmentError("This work order is finished. Reopen it to change who it's assigned to.")
        session.delete(task)
        session.commit()
        session.refresh(work_order)
    return work_order


def _pm_due_date(session: Session, asset_pm_id: Optional[int]) -> Optional[date]:
    """The due date a work order for this schedule is dealing with."""
    schedule = session.get(AssetPM, asset_pm_id) if asset_pm_id else None
    return schedule.next_service if schedule else None


# ------------------------------------------------------------------
# Work Order


def get_reactivity_stats(session: Session) -> ReactivityStats:
    total = session.exec(select(func.count(WorkOrder.work_order_id))).first() or 0
    planned = session.exec(
        select(func.count(WorkOrder.work_order_id)).where(WorkOrder.planned == True)  # noqa: E712
    ).first() or 0
    unplanned = total - planned
    return ReactivityStats(
        total=total,
        planned=planned,
        unplanned=unplanned,
        planned_pct=round((planned / total * 100), 1) if total else 0,
        unplanned_pct=round((unplanned / total * 100), 1) if total else 0,
    )


def get_reactivity_trend(session: Session, months: int = 6) -> list[ReactivityTrendMonth]:
    from datetime import date as date_type

    today = date_type.today()
    month_list: list[tuple[int, int]] = []
    for i in range(months - 1, -1, -1):
        m = today.month - i
        y = today.year
        while m <= 0:
            m += 12
            y -= 1
        month_list.append((y, m))

    start_date = date_type(month_list[0][0], month_list[0][1], 1)

    all_wos = session.exec(
        select(WorkOrder)
        .where(WorkOrder.issue_date.is_not(None))  # type: ignore[union-attr]
        .where(WorkOrder.issue_date >= start_date)
    ).all()

    planned_counts: dict[tuple[int, int], int] = {k: 0 for k in month_list}
    unplanned_counts: dict[tuple[int, int], int] = {k: 0 for k in month_list}

    for wo in all_wos:
        if wo.issue_date is None:
            continue
        key = (wo.issue_date.year, wo.issue_date.month)
        if key not in planned_counts:
            continue
        if wo.planned:
            planned_counts[key] += 1
        else:
            unplanned_counts[key] += 1

    result = []
    for (y, m) in month_list:
        planned = planned_counts[(y, m)]
        unplanned = unplanned_counts[(y, m)]
        total = planned + unplanned
        result.append(ReactivityTrendMonth(
            month=f"{y:04d}-{m:02d}",
            planned=planned,
            unplanned=unplanned,
            total=total,
            planned_pct=round(planned / total * 100, 1) if total else 0,
            unplanned_pct=round(unplanned / total * 100, 1) if total else 0,
        ))
    return result


def get_work_orders(session: Session) -> Sequence[WorkOrder]:
    return session.exec(select(WorkOrder)).all()


def get_work_orders_by_asset(session: Session, asset_id: str) -> Sequence[WorkOrder]:
    return session.exec(select(WorkOrder).where(WorkOrder.asset_id == asset_id)).all()


def get_work_orders_by_supplier(session: Session, supplier_id: int) -> Sequence[WorkOrder]:
    return session.exec(select(WorkOrder).where(WorkOrder.supplier_id == supplier_id)).all()


def get_work_order(session: Session, work_order_id: int) -> Optional[WorkOrder]:
    return session.get(WorkOrder, work_order_id)


def add_work_order(session: Session, work_order: WorkOrder) -> WorkOrder:
    work_order.work_order_id = _next_work_order_id(session)
    session.add(work_order)
    session.flush()
    session.refresh(work_order)  # dates sent as text come back as dates
    if work_order.pm_due_date is None:
        work_order.pm_due_date = _pm_due_date(session, work_order.asset_pm_id)
    pm_id, done_on = _pm_service(work_order)
    if pm_id and done_on:
        record_service_from_work_order(session, pm_id, done_on)
    session.commit()
    session.refresh(work_order)
    return work_order


def update_work_order(
    session: Session, work_order_id: int, data: WorkOrder
) -> Optional[WorkOrder]:
    db_work_order: Optional[WorkOrder] = session.get(WorkOrder, work_order_id)
    if db_work_order is None:
        return None
    service_before = _pm_service(db_work_order)
    schedule_before = db_work_order.asset_pm_id
    payload = clean_update_payload(data.model_dump(exclude_unset=True))
    payload.pop("pm_due_date", None)  # both managed here, not client-settable
    payload.pop("auto_created", None)
    for key, value in payload.items():
        setattr(db_work_order, key, value)
    session.add(db_work_order)
    session.flush()
    session.refresh(db_work_order)  # dates sent as text come back as dates
    if db_work_order.asset_pm_id != schedule_before:
        db_work_order.pm_due_date = _pm_due_date(session, db_work_order.asset_pm_id)
    pm_id, done_on = service = _pm_service(db_work_order)
    # Only when this save finished the job or changed when it was done, not on every later edit
    if pm_id and done_on and service != service_before:
        previously = service_before[1] if service_before[0] == pm_id else None
        record_service_from_work_order(session, pm_id, done_on, previously)
    assignment = _get_assignment(session, work_order_id)
    if assignment is not None:
        _follow_work_order(assignment, db_work_order)
        if session.is_modified(assignment):
            assignment.updated_at = now_local()
            session.add(assignment)
    session.commit()
    session.refresh(db_work_order)
    return db_work_order


def delete_work_order(session: Session, work_order_id: int) -> bool:
    work_order = session.get(WorkOrder, work_order_id)
    if work_order is None:
        return False
    # The assignment goes with the work order; follow-up tasks stay, without the link
    for task in session.exec(select(Task).where(Task.work_order_id == work_order_id)).all():
        if task.is_wo_assignment:
            session.delete(task)
        else:
            task.work_order_id = None
            session.add(task)
    session.flush()
    session.delete(work_order)
    session.commit()
    return True


# ------------------------------------------------------------------
# Work Order Part


def get_work_order_parts(session: Session) -> Sequence[WorkOrderPart]:
    return session.exec(select(WorkOrderPart)).all()


def get_work_order_parts_by_work_order(session: Session, work_order_id: int) -> Sequence[WorkOrderPart]:
    return session.exec(select(WorkOrderPart).where(WorkOrderPart.work_order_id == work_order_id)).all()


def get_work_order_part(session: Session, work_order_part_id: int) -> Optional[WorkOrderPart]:
    return session.get(WorkOrderPart, work_order_part_id)


def add_work_order_part(session: Session, work_order_part: WorkOrderPart) -> WorkOrderPart:
    session.add(work_order_part)
    session.flush()  # assign work_order_part.id before it's referenced by the transaction

    if work_order_part.part_no:
        tx = StockTransaction(
            part_no=work_order_part.part_no,
            location_id=work_order_part.location_id,
            transaction_type=TransactionType.issue,
            quantity=work_order_part.quantity_used,
            work_order_id=work_order_part.work_order_id,
            notes=f"Auto-issued for WO #{work_order_part.work_order_id}"
            if work_order_part.work_order_id
            else "Auto-issued for work order",
        )
        session.add(tx)
        _apply_transaction(session, tx)
        session.flush()
        work_order_part.stock_transaction_id = tx.id
        session.add(work_order_part)

    session.commit()
    session.refresh(work_order_part)
    return work_order_part


def update_work_order_part(
    session: Session, work_order_part_id: int, data: WorkOrderPart
) -> Optional[WorkOrderPart]:
    db_wop: Optional[WorkOrderPart] = session.get(WorkOrderPart, work_order_part_id)
    if db_wop is None:
        return None

    payload = clean_update_payload(data.model_dump(exclude_unset=True))
    payload.pop("stock_transaction_id", None)  # managed internally, not client-settable

    linked_tx = (
        session.get(StockTransaction, db_wop.stock_transaction_id)
        if db_wop.stock_transaction_id
        else None
    )
    if linked_tx is not None:
        _apply_transaction(session, linked_tx, reverse=True)  # undo old quantity

    for key, value in payload.items():
        setattr(db_wop, key, value)

    if db_wop.part_no:
        if linked_tx is None:
            linked_tx = StockTransaction(transaction_type=TransactionType.issue)
        linked_tx.part_no = db_wop.part_no
        linked_tx.location_id = db_wop.location_id
        linked_tx.quantity = db_wop.quantity_used
        linked_tx.work_order_id = db_wop.work_order_id
        session.add(linked_tx)
        _apply_transaction(session, linked_tx)  # apply new quantity
        session.flush()
        db_wop.stock_transaction_id = linked_tx.id
    elif linked_tx is not None:
        # part_no was cleared — the line no longer represents a stock issue
        session.delete(linked_tx)
        db_wop.stock_transaction_id = None

    session.add(db_wop)
    session.commit()
    session.refresh(db_wop)
    return db_wop


def delete_work_order_part(session: Session, work_order_part_id: int) -> bool:
    wop = session.get(WorkOrderPart, work_order_part_id)
    if wop is None:
        return False
    if wop.stock_transaction_id:
        linked_tx = session.get(StockTransaction, wop.stock_transaction_id)
        if linked_tx is not None:
            _apply_transaction(session, linked_tx, reverse=True)
            session.delete(linked_tx)
    session.delete(wop)
    session.commit()
    return True


if __name__ == "__main__":
    raise NotImplementedError("This functionality is not implemented.")
