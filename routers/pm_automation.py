from fastapi import APIRouter, Depends
from sqlmodel import Session

import crud.pm_automation as pm_automation
from schema.database import get_session
from schema.models import AutoPmPreviewRow, AutoPmSettings, AutoPmStatus
from utils.pm_work_order_scheduler import server_ready
from utils.utils import today_local

router = APIRouter(prefix="/api/maintenance/auto-work-orders", tags=["AssetPM"])


@router.get("", response_model=AutoPmStatus)
async def get_auto_pm(session: Session = Depends(get_session)):
    """The settings, and the work orders the next run would raise."""
    settings = pm_automation.get_settings(session)
    due = pm_automation.get_due_services(session, today_local(), settings.notice_days)
    return AutoPmStatus(
        enabled=settings.enabled,
        notice_days=settings.notice_days,
        server_ready=server_ready(),
        last_run=pm_automation.get_last_run(session),
        preview=[
            AutoPmPreviewRow(
                asset_pm_id=d.schedule.id, asset_id=d.schedule.asset_id,
                title=d.title, next_service=d.schedule.next_service,
            )
            for d in due
        ],
    )


@router.put("", response_model=AutoPmStatus)
async def save_auto_pm(data: AutoPmSettings, session: Session = Depends(get_session)):
    pm_automation.save_settings(session, data)
    return await get_auto_pm(session)
