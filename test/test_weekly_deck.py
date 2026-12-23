import io
from datetime import date, datetime, time

import pytest
from pptx import Presentation

import utils.weekly_deck_data as deck_data
from schema.models import (
    Asset, AssetCategory, AssetModel, AssetPM, AssetStatus, Budget, CommodityRate, CostCentre,
    Downtime, Invoice, InvoiceType, Location, WorkOrder,
)
from utils.weekly_deck import build_deck, change, money
from utils.weekly_deck_data import gather, last_full_week

# Sunday 2 to Saturday 8 February 2025; made on Monday 10 February
START, END = date(2025, 2, 2), date(2025, 2, 8)


@pytest.fixture(autouse=True)
def fixed_now(monkeypatch):
    monkeypatch.setattr(deck_data, "now_local", lambda: datetime(2025, 2, 10, 9, 0))


@pytest.fixture(name="baler")
def baler_fixture(session):
    session.add(Location(location_id=1, name="Bogue", parish="St James", supervisor="S", contact_no="1", typ="depot", shift_depot=False))
    session.add(AssetModel(model_no="T60", manufacturer="Harmony", category=AssetCategory.baler, bale_weight=1200, bale_time=96))
    session.add(CommodityRate(effective_date=date(2025, 1, 1), rate_per_lb=0.12))
    session.commit()
    session.add(Asset(
        asset_id="B1", alias="Baler 1", manufacturer="Harmony", category=AssetCategory.baler,
        status=AssetStatus.operational, location_id=1, model_no="T60",
    ))
    session.commit()


def stop(session, start, end, planned=False):
    session.add(Downtime(
        asset_id="B1", shift_asset=False, planned=planned, start_date=start, start_time=time(8, 0),
        end_date=end, end_time=time(16, 0) if end else None,
    ))
    session.commit()


@pytest.mark.parametrize("today", [date(2025, 2, 9), date(2025, 2, 10), date(2025, 2, 14), date(2025, 2, 15)])
def test_week_is_the_last_finished_sunday_to_saturday(today):
    assert last_full_week(today) == (START, END)


def test_stoppage_is_split_between_the_weeks_it_spans(session, baler):
    stop(session, date(2025, 1, 30), date(2025, 2, 4))  # Thu, Fri, then Mon, Tue
    f = gather(session, START, END)
    assert (f.week.unplanned, f.week_before.unplanned) == (16, 16)
    assert (f.week.stoppages, f.week_before.stoppages) == (0, 1)
    assert f.week.availability == pytest.approx(60)  # 16 of 40 hours lost
    assert (f.month.unplanned, f.month_before.unplanned) == (16, 16)
    assert [s.hours for s in f.stoppages] == [16]


def test_open_stoppage_stops_counting_at_the_end_of_the_week(session, baler):
    stop(session, date(2025, 2, 7), None)  # Friday, still down on Monday
    f = gather(session, START, END)
    assert f.week.unplanned == f.month.unplanned == 8
    assert f.stoppages[0].ended is None


def test_planned_work_is_not_unplanned_downtime_or_lost_bales(session, baler):
    stop(session, date(2025, 2, 3), date(2025, 2, 3), planned=True)
    f = gather(session, START, END)
    assert (f.week.unplanned, f.week.planned, f.week.availability) == (0, 8, 100)
    assert f.week_loss.bales == 0 and not f.causes


def test_bales_lost_in_a_shift(session, baler):
    stop(session, date(2025, 2, 3), date(2025, 2, 3))
    loss = gather(session, START, END).week_loss
    assert (loss.bales, loss.weight) == (5, 6000)
    assert loss.value == pytest.approx(720)


def test_work_orders_are_counted_as_they_stood_that_week(session, baler):
    for issued, done, status in [
        (date(2025, 1, 6), None, "on_hold"),
        (date(2025, 1, 6), date(2025, 2, 5), "closed"),
        (date(2025, 2, 6), date(2025, 2, 10), "closed"),  # finished after the week
        (date(2025, 2, 6), None, "cancelled"),
        (date(2025, 2, 10), None, "in_progress"),  # raised after the week
    ]:
        session.add(WorkOrder(asset_id="B1", issue_date=issued, date_completed=done, status=status, priority="High", typ="corrective", description="x"))
    session.commit()
    f = gather(session, START, END)
    assert (f.open_work_orders, f.open_work_orders_before) == (2, 2)
    assert (f.raised, f.completed) == (1, 1)


def test_spend_is_compared_with_the_budget_to_date(session, baler):
    session.add(CostCentre(gl_code="1-BOG", description="Baler maintenance", location_id=1))
    session.commit()
    for month in (date(2025, 1, 1), date(2025, 2, 1), date(2025, 3, 1)):
        session.add(Budget(gl_code="1-BOG", financial_year="FY25", month=month, amount=2800))
    session.add(Invoice(invoice_no="A", invoice_type=InvoiceType.services, cost_centre_id="1-BOG", invoice_date=date(2025, 1, 9), subtotal=4000))
    session.add(Invoice(invoice_no="B", invoice_type=InvoiceType.services, cost_centre_id="1-BOG", invoice_date=date(2025, 2, 10), subtotal=999))
    session.commit()
    f = gather(session, START, END)
    row = f.spend[0]
    assert (f.fy, row.name, row.budget, row.invoiced) == ("FY25", "Bogue", 8400, 4000)
    assert row.to_date == pytest.approx(3600)  # January, and 8 of February's 28 days
    assert f.lines_ahead == [("Balers", "Bogue", pytest.approx(400))]


def test_deck_opens_with_ten_slides(session, baler):
    stop(session, date(2025, 2, 3), None)
    session.add(AssetPM(asset_id="B1", active=True, next_service=date(2025, 2, 1)))
    session.commit()
    slides = Presentation(io.BytesIO(build_deck(gather(session, START, END)))).slides
    text = [" ".join(s.text_frame.text for s in slide.shapes if s.has_text_frame) for slide in slides]
    assert len(text) == 10
    assert "Week of Feb 2 – Feb 8, 2025" in text[0]
    assert "Still down: Baler 1 (Bogue)" in text[1]
    assert "1 overdue" in text[8]


def test_repair_time_and_top_offenders(session, baler):
    stop(session, date(2025, 1, 6), date(2025, 1, 6))
    stop(session, date(2025, 2, 3), date(2025, 2, 5))
    stop(session, date(2025, 2, 6), date(2025, 2, 6), planned=True)
    f = gather(session, START, END)
    assert (f.repair_week, f.repair_ever, f.repair_ever_before) == (24, 16, 8)
    assert f.offenders == [("Baler 1", "Bogue", 24, 1)]


def test_deck_with_nothing_recorded(session):
    assert len(Presentation(io.BytesIO(build_deck(gather(session, START, END)))).slides) == 10


def test_wording():
    assert change(78.68, 10.08, " h") == "Up 68.6 h from 10.1 h"
    assert change(95.2, 95.2, "%") == "Same as the week before"
    assert (money(999_700), money(23_200), money(40)) == ("$1.00M", "$23k", "$40")
