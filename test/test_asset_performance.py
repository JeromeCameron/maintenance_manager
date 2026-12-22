from datetime import date, time

import pytest
from sqlmodel import Session

import crud.downtime as downtime_crud
import crud.invoice as invoice_crud
import utils.down_hours as down_hours
from schema.models import (
    Asset,
    AssetCategory,
    AssetShiftHistory,
    AssetStatus,
    Downtime,
    Invoice,
    InvoiceType,
)

# January 2025 has 23 weekdays (184 h at 8 h a day); 3-14 February has 10 (80 h).
TODAY = date(2025, 2, 14)


@pytest.fixture(autouse=True)
def fixed_today(monkeypatch):
    from datetime import datetime

    monkeypatch.setattr(downtime_crud, "today_local", lambda: TODAY)
    monkeypatch.setattr(down_hours, "now_local", lambda: datetime(2025, 2, 14, 16, 0))


def add_asset(session: Session, asset_id: str = "B1", in_service: date | None = None) -> None:
    session.add(Asset(
        asset_id=asset_id, manufacturer="Harmony", category=AssetCategory.baler,
        status=AssetStatus.operational, date_in_service=in_service,
    ))
    session.commit()


def stop(session: Session, start: date, end: date | None, planned: bool = False, asset_id: str = "B1", **kw) -> None:
    session.add(Downtime(
        asset_id=asset_id, shift_asset=False, planned=planned, start_date=start, start_time=time(8, 0),
        end_date=end, end_time=time(16, 0) if end else None, **kw,
    ))
    session.commit()


def by_month(result: dict) -> dict:
    return {m["month"]: m for m in result["months"]}


def test_no_downtime_is_fully_available(session: Session):
    add_asset(session)
    result = downtime_crud.get_asset_performance(session, "B1", 3)
    assert [m["month"] for m in result["months"]] == ["2024-12", "2025-01", "2025-02"]
    assert by_month(result)["2025-01"]["scheduled_hours"] == 184
    assert by_month(result)["2025-02"]["scheduled_hours"] == 80  # up to today only
    assert result["availability"] == 100
    assert result["stoppages"] == 0


def test_stoppage_across_a_month_end_is_split_but_counted_once(session: Session):
    add_asset(session)
    stop(session, date(2025, 1, 31), date(2025, 2, 3))  # Friday to Monday
    months = by_month(downtime_crud.get_asset_performance(session, "B1", 2))
    assert (months["2025-01"]["unplanned_hours"], months["2025-01"]["stoppages"]) == (8, 1)
    assert (months["2025-02"]["unplanned_hours"], months["2025-02"]["stoppages"]) == (8, 0)
    assert months["2025-02"]["availability"] == 90


def test_planned_stops_are_separate_and_not_failures(session: Session):
    add_asset(session)
    stop(session, date(2025, 2, 3), date(2025, 2, 4), planned=True)
    stop(session, date(2025, 2, 5), date(2025, 2, 5))
    result = downtime_crud.get_asset_performance(session, "B1", 1)
    assert (result["planned_hours"], result["unplanned_hours"], result["stoppages"]) == (16, 8, 1)
    assert result["availability"] == 87.5  # 8 of the 64 h left once planned time is out


def test_open_stoppage_counts_to_now(session: Session):
    add_asset(session)
    stop(session, date(2025, 2, 13), None)
    assert downtime_crud.get_asset_performance(session, "B1", 1)["unplanned_hours"] == 16


def test_overlapping_stoppages_never_go_below_zero(session: Session):
    add_asset(session)
    for _ in range(2):
        stop(session, date(2025, 2, 3), date(2025, 2, 14))
    assert downtime_crud.get_asset_performance(session, "B1", 1)["availability"] == 0


def test_months_before_service_have_no_availability(session: Session):
    add_asset(session, in_service=date(2025, 2, 10))
    months = by_month(downtime_crud.get_asset_performance(session, "B1", 2))
    assert months["2025-01"]["availability"] is None
    assert months["2025-02"]["scheduled_hours"] == 40


def test_shift_history_sets_the_scheduled_hours(session: Session):
    add_asset(session)
    session.add(AssetShiftHistory(asset_id="B1", effective_from=date(2025, 2, 10), daily_hours=16))
    session.commit()
    months = by_month(downtime_crud.get_asset_performance(session, "B1", 1))
    assert months["2025-02"]["scheduled_hours"] == 5 * 8 + 5 * 16


def test_other_assets_are_left_out(session: Session):
    add_asset(session)
    add_asset(session, "B2")
    stop(session, date(2025, 2, 3), date(2025, 2, 3), asset_id="B2")
    assert downtime_crud.get_asset_performance(session, "B1", 1)["unplanned_hours"] == 0


def test_invoices_by_asset(session: Session):
    add_asset(session)
    for no, asset_id in (("1", "B1"), ("2", None)):
        session.add(Invoice(invoice_no=no, asset_id=asset_id, subtotal=100, invoice_type=InvoiceType.parts))
    session.commit()
    assert [i.invoice_no for i in invoice_crud.get_invoices_by_asset(session, "B1")] == ["1"]
