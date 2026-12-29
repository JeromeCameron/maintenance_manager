from datetime import date

import pytest
from sqlmodel import Session

import crud.maintenance as maintenance_crud
import crud.workOrders as wo_crud
from schema.models import (
    AssetCategory,
    AssetPM,
    PmFrequency,
    PmOwner,
    PmPlans,
    PmTriggers,
    WorkOrder,
    WorkOrderStatus,
)


def make_pm_plan(pm_id: str = "PM-001") -> PmPlans:
    return PmPlans(
        pm_id=pm_id,
        asset_type=AssetCategory.baler,
        trigger=PmTriggers.calendar_based,
        frequency=PmFrequency.monthly,
        owner=PmOwner.maintenance_team,
        description="Monthly baler inspection",
    )


def make_asset_pm(asset_id: str | None = None) -> AssetPM:
    return AssetPM(
        asset_id=asset_id,
        last_service=date(2025, 1, 1),
        next_service=date(2025, 4, 1),
        active=True,
    )


class TestPmPlans:
    def test_add_pm_plan(self, session: Session):
        pm = maintenance_crud.add_pm_plan(session, make_pm_plan())
        assert pm.pm_id == "PM-001"
        assert pm.frequency == PmFrequency.monthly

    def test_get_pm_plans_empty(self, session: Session):
        assert maintenance_crud.get_pm_plans(session) == []

    def test_get_pm_plans(self, session: Session):
        maintenance_crud.add_pm_plan(session, make_pm_plan("PM-001"))
        maintenance_crud.add_pm_plan(session, make_pm_plan("PM-002"))
        assert len(maintenance_crud.get_pm_plans(session)) == 2

    def test_get_pm_plan(self, session: Session):
        maintenance_crud.add_pm_plan(session, make_pm_plan())
        result = maintenance_crud.get_pm_plan(session, "PM-001")
        assert result is not None
        assert result.pm_id == "PM-001"

    def test_get_pm_plan_not_found(self, session: Session):
        assert maintenance_crud.get_pm_plan(session, "MISSING") is None

    def test_update_pm_plan(self, session: Session):
        maintenance_crud.add_pm_plan(session, make_pm_plan())
        updated = make_pm_plan()
        updated.frequency = PmFrequency.quarterly
        result = maintenance_crud.update_pm_plan(session, "PM-001", updated)
        assert result is not None
        assert result.frequency == PmFrequency.quarterly

    def test_update_pm_plan_not_found(self, session: Session):
        assert maintenance_crud.update_pm_plan(session, "MISSING", make_pm_plan()) is None

    def test_delete_pm_plan(self, session: Session):
        maintenance_crud.add_pm_plan(session, make_pm_plan())
        assert maintenance_crud.delete_pm_plan(session, "PM-001") is True
        assert maintenance_crud.get_pm_plan(session, "PM-001") is None

    def test_delete_pm_plan_not_found(self, session: Session):
        assert maintenance_crud.delete_pm_plan(session, "MISSING") is False


class TestAssetPM:
    def test_add_asset_pm(self, session: Session):
        apm = maintenance_crud.add_asset_pm(session, make_asset_pm())
        assert apm.id is not None
        assert apm.active is True

    def test_get_asset_pms_empty(self, session: Session):
        assert maintenance_crud.get_asset_pms(session) == []

    def test_get_asset_pms(self, session: Session):
        maintenance_crud.add_asset_pm(session, make_asset_pm())
        maintenance_crud.add_asset_pm(session, make_asset_pm())
        assert len(maintenance_crud.get_asset_pms(session)) == 2

    def test_get_asset_pm(self, session: Session):
        added = maintenance_crud.add_asset_pm(session, make_asset_pm())
        result = maintenance_crud.get_asset_pm(session, added.id)
        assert result is not None
        assert result.id == added.id

    def test_get_asset_pm_not_found(self, session: Session):
        assert maintenance_crud.get_asset_pm(session, 999) is None

    def test_update_asset_pm(self, session: Session):
        added = maintenance_crud.add_asset_pm(session, make_asset_pm())
        updated = make_asset_pm()
        updated.active = False
        result = maintenance_crud.update_asset_pm(session, added.id, updated)
        assert result is not None
        assert result.active is False

    def test_update_asset_pm_not_found(self, session: Session):
        assert maintenance_crud.update_asset_pm(session, 999, make_asset_pm()) is None

    def test_delete_asset_pm(self, session: Session):
        added = maintenance_crud.add_asset_pm(session, make_asset_pm())
        assert maintenance_crud.delete_asset_pm(session, added.id) is True
        assert maintenance_crud.get_asset_pm(session, added.id) is None

    def test_delete_asset_pm_not_found(self, session: Session):
        assert maintenance_crud.delete_asset_pm(session, 999) is False

    def test_get_asset_pms_by_asset(self, session: Session):
        maintenance_crud.add_asset_pm(session, make_asset_pm(asset_id="ASSET-001"))
        maintenance_crud.add_asset_pm(session, make_asset_pm(asset_id="ASSET-001"))
        maintenance_crud.add_asset_pm(session, make_asset_pm(asset_id="ASSET-002"))
        results = maintenance_crud.get_asset_pms_by_asset(session, "ASSET-001")
        assert len(results) == 2
        assert all(a.asset_id == "ASSET-001" for a in results)

    def test_get_asset_pms_by_asset_empty(self, session: Session):
        maintenance_crud.add_asset_pm(session, make_asset_pm(asset_id="ASSET-002"))
        results = maintenance_crud.get_asset_pms_by_asset(session, "ASSET-001")
        assert results == []


class TestCompletingWorkOrderMovesSchedule:
    """Finishing a work order raised from a schedule counts as doing the service."""

    @pytest.fixture
    def pm(self, session: Session) -> AssetPM:
        maintenance_crud.add_pm_plan(session, make_pm_plan())  # monthly
        return maintenance_crud.add_asset_pm(
            session, AssetPM(pm_plan_id="PM-001", last_service=date(2025, 1, 1))
        )

    @staticmethod
    def raise_wo(session: Session, pm_id: int | None, **fields) -> WorkOrder:
        return wo_crud.add_work_order(
            session, WorkOrder(priority="High", typ="preventative", asset_pm_id=pm_id, **fields)
        )

    @staticmethod
    def save(session: Session, wo: WorkOrder, **fields) -> WorkOrder:
        body = {"priority": wo.priority, "typ": wo.typ, **fields}
        return wo_crud.update_work_order(session, wo.work_order_id, WorkOrder(**body))

    @staticmethod
    def dates(session: Session, pm: AssetPM) -> tuple[date | None, date | None]:
        session.refresh(pm)
        return pm.last_service, pm.next_service

    @pytest.mark.parametrize("status", ["completed", "closed"])
    def test_finishing_moves_next_due(self, session: Session, pm: AssetPM, status: str):
        wo = self.raise_wo(session, pm.id)
        self.save(session, wo, status=WorkOrderStatus(status), date_completed=date(2025, 2, 10))
        assert self.dates(session, pm) == (date(2025, 2, 10), date(2025, 3, 10))

    def test_created_already_completed(self, session: Session, pm: AssetPM):
        self.raise_wo(session, pm.id, status=WorkOrderStatus.completed, date_completed=date(2025, 2, 10))
        assert self.dates(session, pm) == (date(2025, 2, 10), date(2025, 3, 10))

    def test_starts_a_schedule_never_done(self, session: Session, pm: AssetPM):
        new = maintenance_crud.add_asset_pm(session, AssetPM(pm_plan_id="PM-001"))
        wo = self.raise_wo(session, new.id)
        self.save(session, wo, status=WorkOrderStatus.completed, date_completed=date(2025, 2, 10))
        assert self.dates(session, new) == (date(2025, 2, 10), date(2025, 3, 10))

    @pytest.mark.parametrize("status", ["in_progress", "on_hold", "cancelled"])
    def test_other_statuses_leave_it_alone(self, session: Session, pm: AssetPM, status: str):
        wo = self.raise_wo(session, pm.id)
        self.save(session, wo, status=WorkOrderStatus(status))
        assert self.dates(session, pm) == (date(2025, 1, 1), date(2025, 2, 1))

    def test_only_a_linked_schedule_moves(self, session: Session, pm: AssetPM):
        wo = self.raise_wo(session, None)
        self.save(session, wo, status=WorkOrderStatus.completed, date_completed=date(2025, 2, 10))
        assert self.dates(session, pm) == (date(2025, 1, 1), date(2025, 2, 1))

    def test_never_moves_backwards(self, session: Session, pm: AssetPM):
        wo = self.raise_wo(session, pm.id)
        self.save(session, wo, status=WorkOrderStatus.completed, date_completed=date(2024, 12, 1))
        assert self.dates(session, pm) == (date(2025, 1, 1), date(2025, 2, 1))

    def test_follows_a_corrected_completion_date(self, session: Session, pm: AssetPM):
        wo = self.raise_wo(session, pm.id)
        self.save(session, wo, status=WorkOrderStatus.completed, date_completed=date(2025, 2, 10))
        self.save(session, wo, date_completed=date(2025, 2, 5))
        assert self.dates(session, pm) == (date(2025, 2, 5), date(2025, 3, 5))

    def test_completion_date_filled_in_later(self, session: Session, pm: AssetPM):
        wo = self.raise_wo(session, pm.id)
        self.save(session, wo, status=WorkOrderStatus.completed)
        assert self.dates(session, pm) == (date(2025, 1, 1), date(2025, 2, 1))
        self.save(session, wo, date_completed=date(2025, 2, 10))
        assert self.dates(session, pm) == (date(2025, 2, 10), date(2025, 3, 10))

    def test_later_edits_do_not_overwrite_the_schedule(self, session: Session, pm: AssetPM):
        wo = self.raise_wo(session, pm.id)
        self.save(session, wo, status=WorkOrderStatus.completed, date_completed=date(2025, 2, 10))
        # Someone then corrects the schedule itself
        maintenance_crud.update_asset_pm(session, pm.id, AssetPM(last_service=date(2025, 2, 3)))
        self.save(session, wo, status=WorkOrderStatus.closed, notes="Filed")
        assert self.dates(session, pm) == (date(2025, 2, 3), date(2025, 3, 3))
