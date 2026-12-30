"""Raises work orders for PM services that are due soon or overdue."""

import logging
import re
from datetime import date, timedelta
from typing import NamedTuple, Optional

from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from crud.workOrders import add_work_order
from schema.models import (
    AppSetting,
    Asset,
    AssetPM,
    AssetStatus,
    AutoPmSettings,
    PmFrequency,
    PmOwner,
    PmPlans,
    WorkOrder,
    WorkOrderStatus,
)
from utils.pm_schedule import next_service_date

logger = logging.getLogger(__name__)

DEFAULT_NOTICE_DAYS = 7
_ENABLED, _NOTICE, _LAST_RUN = "pm_auto_enabled", "pm_auto_notice_days", "pm_auto_last_run"
_FINISHED = (WorkOrderStatus.completed, WorkOrderStatus.closed, WorkOrderStatus.cancelled)
_OFTEN = {
    PmFrequency.daily: "Daily",
    PmFrequency.weekly: "Weekly",
    PmFrequency.fortnightly: "Fortnightly",
    PmFrequency.monthly: "Monthly",
    PmFrequency.every_other_month: "Two-monthly",
    PmFrequency.quarterly: "Quarterly",
    PmFrequency.every_four_month: "Four-monthly",
    PmFrequency.biannually: "Six-monthly",
    PmFrequency.annually: "Annual",
}


class DueService(NamedTuple):
    schedule: AssetPM
    title: str


# ------------------------------------------------------------------
# Settings


def _get(session: Session, key: str) -> Optional[str]:
    row = session.get(AppSetting, key)
    return row.value if row else None


def _set(session: Session, key: str, value: str) -> None:
    row = session.get(AppSetting, key) or AppSetting(key=key, value=value)
    row.value = value
    session.add(row)


def get_settings(session: Session) -> AutoPmSettings:
    notice = _get(session, _NOTICE)
    return AutoPmSettings(
        enabled=_get(session, _ENABLED) == "true",  # off until someone switches it on
        notice_days=int(notice) if notice is not None else DEFAULT_NOTICE_DAYS,
    )


def save_settings(session: Session, data: AutoPmSettings) -> None:
    _set(session, _ENABLED, "true" if data.enabled else "false")
    _set(session, _NOTICE, str(data.notice_days))
    session.commit()


def get_last_run(session: Session) -> Optional[date]:
    value = _get(session, _LAST_RUN)
    return date.fromisoformat(value) if value else None


# ------------------------------------------------------------------
# What's due


def plan_title(plan: PmPlans) -> str:
    """Same wording as pmPlanTitle in frontend/composables/usePmMeta.ts."""
    first = (plan.description or "").split("\n")[0].strip()
    if first and not re.match(r"\d+\s*[.)]", first):
        title = re.sub(r"\s*\((every|each)[^)]*\)\s*$", "", first, flags=re.I)
        pm = re.match(r"(?:\w+\s+)?preventa?tive maintenance\s*[-–:]\s*(.+)$", title, flags=re.I)
        if pm:
            title = f"{pm[1]} PM"
        return f"{re.sub(r'\s+\S*$', '', title[:48])}…" if len(title) > 48 else title
    title = f"{_OFTEN.get(plan.frequency, '')} {plan.asset_type.value if plan.asset_type else ''} service".strip()
    return title[:1].upper() + title[1:]


def _notice_for(due: date, frequency: PmFrequency, notice_days: int) -> int:
    """No more than half the time between services, so a weekly service that was just done
    doesn't get its next work order the following morning."""
    return min(notice_days, (next_service_date(due, frequency) - due).days // 2)


def get_due_services(session: Session, today: date, notice_days: int) -> list[DueService]:
    """Services that need a work order raised now, most overdue first."""
    rows = session.exec(
        select(AssetPM, PmPlans, Asset)
        .join(PmPlans, AssetPM.pm_plan_id == PmPlans.pm_id)  # type: ignore[arg-type]
        .join(Asset, AssetPM.asset_id == Asset.asset_id)  # type: ignore[arg-type]
        .where(AssetPM.active, AssetPM.next_service.is_not(None))  # type: ignore[union-attr]
        .order_by(AssetPM.next_service, AssetPM.id)  # type: ignore[arg-type]
    ).all()
    linked = session.exec(select(WorkOrder).where(WorkOrder.asset_pm_id.is_not(None))).all()  # type: ignore[union-attr]
    has_open = {w.asset_pm_id for w in linked if w.status not in _FINISHED}
    dealt_with = {(w.asset_pm_id, w.pm_due_date) for w in linked}

    result = []
    for schedule, plan, asset in rows:
        if asset.status in (AssetStatus.retired, AssetStatus.disposed):
            continue
        # Daily and operator services are routine checks, not jobs for the work order list
        if plan.frequency in (None, PmFrequency.daily) or plan.owner == PmOwner.operator:
            continue
        due = schedule.next_service
        if due > today + timedelta(days=_notice_for(due, plan.frequency, notice_days)):
            continue
        if schedule.id in has_open or (schedule.id, due) in dealt_with:
            continue
        result.append(DueService(schedule, plan_title(plan)))
    return result


# ------------------------------------------------------------------
# Raising the work orders


def raise_due_work_orders(session: Session, today: date) -> int:
    """Raise a work order for each service that needs one. Returns how many were raised."""
    # Plain values first: a rollback below would expire the schedules
    due = [
        (s.schedule.id, s.schedule.asset_id, s.schedule.next_service, s.title)
        for s in get_due_services(session, today, get_settings(session).notice_days)
    ]
    raised = 0
    for schedule_id, asset_id, next_service, title in due:
        overdue = next_service < today
        try:
            add_work_order(session, WorkOrder(
                asset_id=asset_id,
                asset_pm_id=schedule_id,
                pm_due_date=next_service,
                auto_created=True,
                typ="preventative",
                planned=True,
                priority="High" if overdue else "Medium",
                issue_date=today,
                expected_date=today if overdue else next_service,
                description=title,
            ))
            raised += 1
        except IntegrityError:
            session.rollback()  # another copy of the app got there first
            logger.info("PM work order for schedule %s was already raised", schedule_id)
    _set(session, _LAST_RUN, today.isoformat())
    session.commit()
    return raised
