"""The figures behind the weekly maintenance presentation.

A week runs Sunday to Saturday. Everything that can be dated is counted up to the end
of that week, so a deck made late still describes the week on its cover. PM due dates
and asset statuses have no history, so those are as they stand when it's made.
"""

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta
from typing import Optional

from sqlmodel import Session, select

from crud.utility import get_holidays
from schema.models import (
    Asset,
    AssetModel,
    AssetPM,
    Budget,
    CommodityRate,
    CostCentre,
    Downtime,
    DowntimeCause,
    Inspection,
    Invoice,
    Issue,
    Location,
    PmPlans,
    PurchaseOrder,
    WorkOrder,
)
from utils.down_hours import downtime_hours_by_day
from utils.prod_metrics import availability
from utils.utils import is_work_day, last_day_of_month, now_local

AVAILABILITY_TARGET = 90
PM_TARGET = 90
CAUSE_DAYS = 90
PM_LOOKAHEAD_DAYS = 30
# Same rule as the dashboard (/monthly-metrics), so the two agree
NOT_SCHEDULED = ("disposed",)
SEVERITIES = ("low", "medium", "high", "critical")
SHARED = "Operations, shared"


@dataclass
class Period:
    """What the machines did between two dates."""

    availability: Optional[float]
    unplanned: float
    planned: float
    stoppages: int


@dataclass
class Stoppage:
    asset: str
    site: str
    what: str
    cause: str
    hours: float
    planned: bool
    began: datetime
    ended: Optional[datetime]  # None while still down


@dataclass
class BalerLoss:
    asset: str
    hours: float = 0
    bales: float = 0
    weight: float = 0
    value: float = 0

    def add(self, other: "BalerLoss") -> None:
        for key in ("hours", "bales", "weight", "value"):
            setattr(self, key, getattr(self, key) + getattr(other, key))


@dataclass
class SpendRow:
    name: str
    ordered: float = 0
    invoiced: float = 0
    budget: float = 0
    to_date: float = 0

    @property
    def ahead(self) -> bool:
        return self.budget > 0 and self.invoiced > self.to_date


@dataclass
class PmRow:
    asset: str
    site: str
    plan: str
    due: date
    days: int  # negative when overdue


@dataclass
class IssueRow:
    asset: str
    site: str
    what: str
    severity: str
    reported: Optional[date]


@dataclass
class WeeklyFigures:
    start: date
    end: date
    made: date
    week: Period
    week_before: Period
    month: Period
    month_before: Period
    open_work_orders: int
    open_work_orders_before: int
    raised: int
    completed: int
    inspections_passed: int
    inspections_failed: int
    pm_total: int
    pm_undated: int
    pm_overdue: list[PmRow]
    pm_due: list[PmRow]
    stoppages: list[Stoppage]
    months: list[tuple[date, Period]]
    sites: list[tuple[str, float]]
    site_year: dict[str, float]  # average of the last 12 months
    repair_week: Optional[float]  # MTTR of the unplanned stoppages that began in the week
    repair_ever: Optional[float]
    repair_ever_before: Optional[float]
    offenders: list[tuple[str, str, float, int]]  # asset, site, hours this month, stoppages
    orders: int
    invoices: int
    asset_counts: dict[str, int]
    out_of_service: list[str]
    causes: list[tuple[str, float]]
    cause_events: int
    week_losses: list[BalerLoss]
    week_loss: BalerLoss
    month_losses: list[BalerLoss]
    rate: float
    fy: str
    spend: list[SpendRow]
    spend_total: SpendRow
    lines_ahead: list[tuple[str, str, float]]  # purpose, site, amount over
    open_issues: list[IssueRow] = field(default_factory=list)
    open_work: list[str] = field(default_factory=list)

    @property
    def month_before_name(self) -> str:
        return f"{self.end.replace(day=1) - timedelta(days=1):%B}"

    @property
    def pm_compliance(self) -> Optional[float]:
        if not self.pm_total:
            return None
        return (self.pm_total - len(self.pm_overdue)) / self.pm_total * 100


def last_full_week(today: date) -> tuple[date, date]:
    """The most recent Sunday to Saturday that has finished."""
    end = today - timedelta(days=(today.weekday() - 5) % 7 or 7)
    return end - timedelta(days=6), end


def purpose_of(cost_centre: CostCentre) -> str:
    """What a GL line is for. Mirrors ``finCcKind`` in the frontend's useFinanceMeta.ts."""
    text = (cost_centre.description or "").lower()
    for word, name in (
        ("forklift", "Forklifts"),
        ("rental", "Truck and equipment rental"),
        ("operational equipment", "Equipment repairs"),
        ("baler", "Balers"),
    ):
        if word in text:
            return name
    return cost_centre.description or cost_centre.gl_code


def _value(v) -> str:
    return getattr(v, "value", v) or ""


def _between(d: Optional[date], start: date, end: date) -> bool:
    return d is not None and start <= d <= end


def gather(session: Session, start: date, end: date) -> WeeklyFigures:
    now = now_local()
    today = now.date()
    as_of = min(now, datetime.combine(end, time(23, 59, 59)))
    holidays = {h.holiday_date for h in get_holidays(session)}
    assets = {a.asset_id: a for a in session.exec(select(Asset)).all()}
    locations = {l.location_id: l for l in session.exec(select(Location)).all()}

    def asset_name(asset_id: Optional[str]) -> str:
        a = assets.get(asset_id)
        return (a.alias or a.asset_id) if a else (asset_id or "No asset")

    def site_name(asset_id: Optional[str]) -> str:
        a = assets.get(asset_id)
        l = locations.get(a.location_id) if a else None
        return l.name if l else ""

    # ── Machines: scheduled and lost hours ─────────────────────────
    running = [a for a in assets.values() if _value(a.status) not in NOT_SCHEDULED]

    def daily_hours(asset: Asset) -> int:
        l = locations.get(asset.location_id)
        return 16 if l and l.shift_depot else 8

    events: list[tuple[Downtime, dict[date, float]]] = []
    for d in session.exec(select(Downtime)).all():
        if d.start_date is None or d.start_date > end:
            continue
        lost: dict[date, float] = {}
        if d.start_time is not None:
            finished = datetime.combine(d.end_date, d.end_time) if d.end_date and d.end_time else now
            lost = downtime_hours_by_day(
                datetime.combine(d.start_date, d.start_time), min(finished, as_of), holidays, bool(d.shift_asset)
            )
        events.append((d, lost))

    def hours_between(lost: dict[date, float], a: date, b: date) -> float:
        return sum(h for day, h in lost.items() if a <= day <= b)

    def period(a: date, b: date, location_id: Optional[int] = None) -> Period:
        machines = [m for m in running if location_id is None or m.location_id == location_id]
        workdays = sum(is_work_day(a + timedelta(days=i), holidays) for i in range((b - a).days + 1))
        scheduled = workdays * sum(daily_hours(m) for m in machines)
        unplanned = planned = 0.0
        stoppages = 0
        for d, lost in events:
            if location_id is not None and (d.asset_id not in assets or assets[d.asset_id].location_id != location_id):
                continue
            hours = hours_between(lost, a, b)
            if d.planned:
                planned += hours
            else:
                unplanned += hours
                stoppages += _between(d.start_date, a, b)
        return Period(availability(scheduled, unplanned, planned) if scheduled else None, unplanned, planned, stoppages)

    month_start = end.replace(day=1)
    month_before_end = month_start - timedelta(days=1)
    months = []
    first = month_start
    for _ in range(12):
        months.insert(0, (first, period(first, min(last_day_of_month(first), end))))
        first = (first - timedelta(days=1)).replace(day=1)
    sites = [
        (l.name, p.availability)
        for l in locations.values()
        if any(a.location_id == l.location_id and _value(a.status) not in ("retired", "disposed") for a in assets.values())
        and (p := period(month_start, end, l.location_id)).availability is not None
    ]

    site_year = {}
    for name in dict(sites):
        place = next(l.location_id for l in locations.values() if l.name == name)
        year = [period(m, min(last_day_of_month(m), end), place).availability for m, _ in months]
        known = [v for v in year if v is not None]
        site_year[name] = sum(known) / len(known)

    def repair_time(a: date, b: date) -> Optional[float]:
        """Average hours to get going again, for unplanned stoppages that began between two dates."""
        hours = [hours_between(lost, a, b) for d, lost in events if not d.planned and _between(d.start_date, a, b)]
        return sum(hours) / len(hours) if hours else None

    by_asset: dict[Optional[str], list] = defaultdict(lambda: [0.0, 0])
    for d, lost in events:
        hours = 0 if d.planned else hours_between(lost, month_start, end)
        if hours > 0:
            by_asset[d.asset_id][0] += hours
            by_asset[d.asset_id][1] += 1
    offenders = sorted(((asset_name(a), site_name(a), h, n) for a, (h, n) in by_asset.items()), key=lambda o: -o[2])

    # ── Stoppages in the week ──────────────────────────────────────
    causes = {c.cause_id: c.name for c in session.exec(select(DowntimeCause)).all()}
    stoppages = []
    for d, lost in events:
        hours = hours_between(lost, start, end)
        if hours <= 0 and not _between(d.start_date, start, end):
            continue
        stoppages.append(Stoppage(
            asset=asset_name(d.asset_id), site=site_name(d.asset_id),
            what=(d.details or d.component_affected or "No details recorded").strip(),
            cause=causes.get(d.cause_id, "Not recorded"), hours=hours, planned=bool(d.planned), 
            began=datetime.combine(d.start_date, d.start_time or time(0, 0)),
            ended=datetime.combine(d.end_date, d.end_time or time(23, 59)) if d.end_date else None,
        ))
    stoppages.sort(key=lambda s: -s.hours)

    cause_from = end - timedelta(days=CAUSE_DAYS - 1)
    by_cause: dict[str, float] = defaultdict(float)
    cause_events = 0
    for d, lost in events:
        hours = 0 if d.planned else hours_between(lost, cause_from, end)
        if hours > 0:
            by_cause[causes.get(d.cause_id, "Not recorded")] += hours
            cause_events += 1

    # ── Bales not made ─────────────────────────────────────────────
    models = {m.model_no: m for m in session.exec(select(AssetModel)).all()}
    rates = sorted(session.exec(select(CommodityRate)).all(), key=lambda r: r.effective_date)

    def rate_on(day: date) -> float:
        return next((r.rate_per_lb for r in reversed(rates) if r.effective_date <= day), 0)

    def losses(a: date, b: date) -> list[BalerLoss]:
        found: dict[str, BalerLoss] = {}
        for d, lost in events:
            asset = assets.get(d.asset_id)
            model = models.get(asset.model_no) if asset else None
            hours = hours_between(lost, a, b)
            if d.planned or hours <= 0 or not model or not model.bale_time or not model.bale_weight:
                continue
            bales = hours * 60 / model.bale_time
            weight = bales * model.bale_weight
            name = asset_name(d.asset_id)
            found.setdefault(name, BalerLoss(name)).add(BalerLoss(name, hours, bales, weight, weight * rate_on(d.start_date)))
        return sorted(found.values(), key=lambda l: -l.hours)

    week_loss = BalerLoss("Week")
    week_losses = losses(start, end)
    for loss in week_losses:
        week_loss.add(loss)

    # ── Work orders and inspections ────────────────────────────────
    work_orders = session.exec(select(WorkOrder)).all()

    def open_on(w: WorkOrder, day: date) -> bool:
        if w.issue_date is None or w.issue_date > day or _value(w.status) == "cancelled":
            return False
        if w.date_completed:
            return w.date_completed > day
        return _value(w.status) not in ("completed", "closed")

    open_now = [w for w in work_orders if open_on(w, end)]
    results = [
        _value(i.overall_result).strip("_")
        for i in session.exec(select(Inspection)).all()
        if _between(i.inspection_date, start, end)
    ]

    # ── Preventive maintenance ─────────────────────────────────────
    plans = {p.pm_id: p.description or p.pm_id for p in session.exec(select(PmPlans)).all()}
    active_pms = [p for p in session.exec(select(AssetPM)).all() if p.active]
    dated = sorted(
        (
            PmRow(asset_name(p.asset_id), site_name(p.asset_id), plans.get(p.pm_plan_id, p.pm_plan_id or ""),
                  p.next_service, (p.next_service - today).days)
            for p in active_pms if p.next_service
        ),
        key=lambda r: r.due,
    )

    # ── Money, for the financial year (April to March) up to the week's end ──
    fy_end = end.year + (end.month >= 4)
    fy_start = date(fy_end - 1, 4, 1)
    centres = {c.gl_code: c for c in session.exec(select(CostCentre)).all()}
    orders = session.exec(select(PurchaseOrder)).all()
    order_gl = {p.po_no: p.cost_centre_id for p in orders}
    lines: dict[Optional[str], SpendRow] = defaultdict(lambda: SpendRow(""))
    for b in session.exec(select(Budget)).all():
        month = b.month
        if not _between(month, fy_start, date(fy_end, 3, 31)):
            continue
        lines[b.gl_code].budget += b.amount
        month_first, month_last = month.replace(day=1), last_day_of_month(month)
        if month_last <= end:
            lines[b.gl_code].to_date += b.amount
        elif month_first <= end:
            lines[b.gl_code].to_date += b.amount * end.day / month_last.day
    order_count = invoice_count = 0
    for i in session.exec(select(Invoice)).all():
        if _between(i.invoice_date or i.rec_date or i.job_date, fy_start, end):
            lines[i.cost_centre_id or order_gl.get(i.po_no)].invoiced += i.subtotal
            invoice_count += 1
    for p in orders:
        if _between(p.po_date, fy_start, end):
            lines[p.cost_centre_id].ordered += p.subtotal or 0
            order_count += 1

    spend: dict[str, SpendRow] = {}
    total = SpendRow("Total")
    lines_ahead = []
    for gl, line in lines.items():
        centre = centres.get(gl)
        location = locations.get(centre.location_id) if centre else None
        place = location.name if location else SHARED if centre else "No GL line"
        row = spend.setdefault(place, SpendRow(place))
        for target in (row, total):
            for key in ("ordered", "invoiced", "budget", "to_date"):
                setattr(target, key, getattr(target, key) + getattr(line, key))
        if centre and line.ahead:
            lines_ahead.append((purpose_of(centre), place, line.invoiced - line.to_date))

    counts: dict[str, int] = defaultdict(int)
    for a in assets.values():
        counts[_value(a.status)] += 1

    week_before_end = start - timedelta(days=1)
    return WeeklyFigures(
        start=start, end=end, made=today,
        week=period(start, end), week_before=period(start - timedelta(days=7), week_before_end),
        month=period(month_start, end), month_before=period(month_before_end.replace(day=1), month_before_end),
        open_work_orders=len(open_now), open_work_orders_before=sum(open_on(w, week_before_end) for w in work_orders),
        raised=sum(_between(w.issue_date, start, end) and _value(w.status) != "cancelled" for w in work_orders),
        completed=sum(_between(w.date_completed, start, end) and _value(w.status) != "cancelled" for w in work_orders),
        inspections_passed=results.count("pass"), inspections_failed=results.count("fail"),
        pm_total=len(active_pms), pm_undated=len(active_pms) - len(dated),
        pm_overdue=[r for r in dated if r.days < 0],
        pm_due=[r for r in dated if 0 <= r.days <= PM_LOOKAHEAD_DAYS],
        stoppages=stoppages, months=months, sites=sorted(sites, key=lambda s: s[1]),
        site_year=site_year,
        repair_week=repair_time(start, end), repair_ever=repair_time(date.min, end),
        repair_ever_before=repair_time(date.min, start - timedelta(days=1)),
        offenders=offenders, orders=order_count, invoices=invoice_count, asset_counts=dict(counts),
        out_of_service=sorted(asset_name(a.asset_id) for a in assets.values() if _value(a.status) == "out_of_service"),
        causes=sorted(by_cause.items(), key=lambda c: -c[1]), cause_events=cause_events,
        week_losses=week_losses, week_loss=week_loss, month_losses=losses(month_start, end), rate=rate_on(end),
        fy=f"FY{fy_end % 100:02d}",
        # Sites by name, then the shared lines, then anything with no line
        spend=sorted(spend.values(), key=lambda r: (r.name == "No GL line", r.name == SHARED, r.name)),
        spend_total=total, lines_ahead=sorted(lines_ahead, key=lambda l: -l[2]),
        open_issues=sorted(
            (
                IssueRow(asset_name(i.asset_id), site_name(i.asset_id), i.description.strip(), _value(i.severity), i.reported_at.date() if i.reported_at else None)
                for i in session.exec(select(Issue)).all() if _value(i.status) in ("open", "in_review")
            ),
            key=lambda i: (-SEVERITIES.index(i.severity), i.reported or end),
        ),
        open_work=[
            f"WO {w.work_order_id}, {asset_name(w.asset_id)}: {(w.description or '').strip()} ({w.priority} priority)"
            for w in sorted(open_now, key=lambda w: w.issue_date)
        ],
    )
