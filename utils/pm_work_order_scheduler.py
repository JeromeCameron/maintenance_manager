"""Background job that raises PM work orders each morning.

It needs two switches. ``PM_AUTO_WORK_ORDERS=true`` in the environment says this
server may run it: off by default, because a developer's copy of the app can point
at the live database and must not raise real work orders. The switch in Settings
then turns it on or off day to day.
"""

import asyncio
import logging
import os

from sqlmodel import Session

import utils.cache as cache
from crud.pm_automation import get_last_run, get_settings, raise_due_work_orders
from schema.database import engine
from utils.utils import now_local

logger = logging.getLogger(__name__)

_CHECK_INTERVAL_SECONDS = 15 * 60
_START_HOUR = 5  # not before 5 am, Jamaica time


def server_ready() -> bool:
    return os.getenv("PM_AUTO_WORK_ORDERS", "false").strip().lower() == "true"


def run_if_due() -> int:
    """Raise today's work orders if it's on, late enough, and not done yet today."""
    now = now_local()
    if now.hour < _START_HOUR:
        return 0
    with Session(engine) as session:
        if not get_settings(session).enabled or get_last_run(session) == now.date():
            return 0
        raised = raise_due_work_orders(session, now.date())
    if raised:
        cache.bust_prefix("work-orders:")
    logger.info("PM work orders: raised %d", raised)
    return raised


async def pm_work_order_loop() -> None:
    if not server_ready():
        logger.info("Automatic PM work orders are off on this server (PM_AUTO_WORK_ORDERS)")
        return
    while True:
        try:
            run_if_due()
        except Exception:
            logger.exception("Raising PM work orders failed")
        await asyncio.sleep(_CHECK_INTERVAL_SECONDS)
