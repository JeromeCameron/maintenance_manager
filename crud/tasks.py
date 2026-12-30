from typing import Optional, Sequence

from sqlmodel import Session, or_, select

from schema.models import Task, TaskStatus
from utils.utils import clean_update_payload, now_local


# What an assignment task takes from its work order. Changed on the work order, never on the task.
_FROM_WORK_ORDER = (
    "title", "status", "priority", "due_date", "assigned_to", "asset_id", "work_order_id",
)


class ManagedByWorkOrder(Exception):
    """The change belongs on the work order this task is the assignment for."""


def _plain(value) -> str:
    """Compares a stored value with one from a request, where dates and enums may be text."""
    return "" if value is None else str(getattr(value, "value", value))


def get_tasks(session: Session) -> Sequence[Task]:
    return session.exec(
        select(Task).order_by(Task.due_date.asc().nulls_last(), Task.id)
    ).all()


def get_tasks_for_user(session: Session, user_id: int) -> Sequence[Task]:
    return session.exec(
        select(Task)
        .where(or_(Task.user_id == user_id, Task.assigned_to == user_id))
        .order_by(Task.due_date.asc().nulls_last(), Task.id)
    ).all()


def get_task(session: Session, task_id: int) -> Optional[Task]:
    return session.get(Task, task_id)


def add_task(session: Session, task: Task) -> Task:
    session.add(task)
    session.commit()
    session.refresh(task)
    return task


def update_task(session: Session, task_id: int, data: Task) -> Optional[Task]:
    db_task = session.get(Task, task_id)
    if db_task is None:
        return None

    payload = clean_update_payload(data.model_dump(exclude_unset=True))
    payload.pop("user_id", None)  # owner is immutable once a task is created
    payload.pop("completed_at", None)  # derived from status transitions below, not client-settable
    payload.pop("is_wo_assignment", None)  # set only by assigning a work order

    if db_task.is_wo_assignment:
        for key in _FROM_WORK_ORDER:
            if key in payload and _plain(payload.pop(key)) != _plain(getattr(db_task, key)):
                raise ManagedByWorkOrder

    new_status = payload.get("status", db_task.status)
    if new_status == TaskStatus.completed and db_task.status != TaskStatus.completed:
        payload["completed_at"] = now_local()
    elif new_status != TaskStatus.completed and db_task.status == TaskStatus.completed:
        payload["completed_at"] = None

    for key, value in payload.items():
        setattr(db_task, key, value)
    db_task.updated_at = now_local()

    session.add(db_task)
    session.commit()
    session.refresh(db_task)
    return db_task


def delete_task(session: Session, task_id: int) -> bool:
    task = session.get(Task, task_id)
    if task is None:
        return False
    if task.is_wo_assignment:
        raise ManagedByWorkOrder
    session.delete(task)
    session.commit()
    return True
