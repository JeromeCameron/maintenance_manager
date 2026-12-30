from datetime import date, datetime

import pytest
from sqlmodel import Session

import crud.pm_automation as auto
import crud.workOrders as wo_crud
import utils.pm_work_order_scheduler as scheduler
from schema.models import (
    Asset,
    AssetCategory,
    AssetPM,
    AssetStatus,
    AutoPmSettings,
    PmFrequency,
    PmOwner,
    PmPlans,
    PmTriggers,
    WorkOrder,
    WorkOrderStatus,
)

TODAY = date(2026, 1, 10)


def schedule(session: Session, due: date | None = TODAY, frequency=PmFrequency.monthly,
             owner=PmOwner.maintenance_team, status=AssetStatus.operational, active=True) -> AssetPM:
    n = len(session.exec(auto.select(AssetPM)).all()) + 1
    session.add(Asset(asset_id=f"B-{n}", manufacturer="Test", category=AssetCategory.baler, status=status))
    session.add(PmPlans(pm_id=f"PM-{n}", asset_type=AssetCategory.baler, trigger=PmTriggers.calendar_based,
                        frequency=frequency, owner=owner, description="Baler service"))
    session.commit()
    pm = AssetPM(asset_id=f"B-{n}", pm_plan_id=f"PM-{n}", next_service=due, active=active)
    session.add(pm)
    session.commit()
    session.refresh(pm)
    return pm


def finish(session: Session, wo: WorkOrder, **fields) -> None:
    wo_crud.update_work_order(
        session, wo.work_order_id, WorkOrder(priority=wo.priority, typ=wo.typ, **fields)
    )


class TestRaising:
    def test_due_soon(self, session):
        pm = schedule(session, date(2026, 1, 17))
        assert auto.raise_due_work_orders(session, TODAY) == 1
        [wo] = wo_crud.get_work_orders(session)
        assert (wo.asset_id, wo.asset_pm_id, wo.pm_due_date, wo.auto_created) == ("B-1", pm.id, date(2026, 1, 17), True)
        assert (wo.description, wo.typ, wo.planned) == ("Baler service", "preventative", True)
        assert (wo.priority, wo.issue_date, wo.expected_date) == ("Medium", TODAY, date(2026, 1, 17))

    def test_overdue_is_high_priority_and_due_today(self, session):
        schedule(session, date(2025, 12, 1))
        auto.raise_due_work_orders(session, TODAY)
        [wo] = wo_crud.get_work_orders(session)
        assert (wo.priority, wo.expected_date) == ("High", TODAY)

    def test_running_again_raises_nothing(self, session):
        schedule(session)
        assert auto.raise_due_work_orders(session, TODAY) == 1
        assert auto.raise_due_work_orders(session, TODAY) == 0

    @pytest.mark.parametrize("fields", [
        {"due": date(2026, 1, 18)}, {"due": None}, {"active": False},
        {"status": AssetStatus.retired}, {"status": AssetStatus.disposed},
        {"frequency": PmFrequency.daily}, {"owner": PmOwner.operator},
    ])
    def test_skips(self, session, fields):
        schedule(session, **fields)
        assert auto.raise_due_work_orders(session, TODAY) == 0

    def test_contractor_services_are_raised(self, session):
        schedule(session, owner=PmOwner.contractor)
        assert auto.raise_due_work_orders(session, TODAY) == 1

    def test_weekly_service_waits_until_halfway(self, session):
        schedule(session, date(2026, 1, 17), frequency=PmFrequency.weekly)
        assert auto.raise_due_work_orders(session, date(2026, 1, 13)) == 0
        assert auto.raise_due_work_orders(session, date(2026, 1, 14)) == 1

    def test_notice_setting_is_used(self, session):
        schedule(session, date(2026, 1, 13))
        auto.save_settings(session, AutoPmSettings(enabled=True, notice_days=2))
        assert auto.raise_due_work_orders(session, TODAY) == 0

    def test_skips_a_schedule_with_an_open_work_order(self, session):
        pm = schedule(session)
        wo_crud.add_work_order(session, WorkOrder(priority="High", typ="preventative", asset_pm_id=pm.id))
        assert auto.raise_due_work_orders(session, TODAY) == 0

    def test_cancelled_one_does_not_come_back(self, session):
        schedule(session)
        auto.raise_due_work_orders(session, TODAY)
        finish(session, wo_crud.get_work_orders(session)[0], status=WorkOrderStatus.cancelled)
        assert auto.raise_due_work_orders(session, date(2026, 1, 11)) == 0

    def test_next_one_is_raised_after_completion(self, session):
        schedule(session)
        auto.raise_due_work_orders(session, TODAY)
        finish(session, wo_crud.get_work_orders(session)[0], status=WorkOrderStatus.completed, date_completed=TODAY)
        assert auto.raise_due_work_orders(session, date(2026, 1, 11)) == 0
        assert auto.raise_due_work_orders(session, date(2026, 2, 3)) == 1  # due 10 February

    def test_another_copy_of_the_app_got_there_first(self, session, monkeypatch):
        first, second = schedule(session), schedule(session)
        due = auto.get_due_services(session, TODAY, 7)
        wo_crud.add_work_order(session, WorkOrder(
            priority="High", typ="preventative", asset_pm_id=first.id, pm_due_date=TODAY, auto_created=True))
        monkeypatch.setattr(auto, "get_due_services", lambda *_: due)
        assert auto.raise_due_work_orders(session, TODAY) == 1
        assert sorted(w.asset_pm_id for w in wo_crud.get_work_orders(session)) == [first.id, second.id]


@pytest.mark.parametrize("description, title", [
    ("Quarterly Preventative Maintenance - Large Balers (Every 3 Months)", "Large Balers PM"),
    ("1. Grease bearings\n2. Check oil", "Monthly baler service"),
    (None, "Monthly baler service"),
    ("Hydraulic service\nDetails", "Hydraulic service"),
])
def test_plan_title(description, title):
    plan = PmPlans(pm_id="P", asset_type=AssetCategory.baler, frequency=PmFrequency.monthly, description=description)
    assert auto.plan_title(plan) == title


class TestMorningRun:
    @pytest.fixture(autouse=True)
    def setup(self, session, monkeypatch):
        schedule(session)
        monkeypatch.setattr(scheduler, "engine", session.get_bind())
        self.at = lambda hour: monkeypatch.setattr(scheduler, "now_local", lambda: datetime(2026, 1, 10, hour))
        self.at(6)

    def test_off_until_switched_on(self, session):
        assert scheduler.run_if_due() == 0
        auto.save_settings(session, AutoPmSettings(enabled=True, notice_days=7))
        assert scheduler.run_if_due() == 1

    def test_not_before_five(self, session):
        auto.save_settings(session, AutoPmSettings(enabled=True, notice_days=7))
        self.at(4)
        assert scheduler.run_if_due() == 0

    def test_once_a_day(self, session):
        auto.save_settings(session, AutoPmSettings(enabled=True, notice_days=7))
        scheduler.run_if_due()
        schedule(session)
        assert scheduler.run_if_due() == 0

    def test_server_must_opt_in(self, monkeypatch):
        monkeypatch.delenv("PM_AUTO_WORK_ORDERS", raising=False)
        assert scheduler.server_ready() is False
        monkeypatch.setenv("PM_AUTO_WORK_ORDERS", "true")
        assert scheduler.server_ready() is True
