"""Generates the weekly maintenance report as a browser-readable, printable HTML page.

The report reads like a briefing: each section opens with a sentence that states
what happened, then lists only the rows worth acting on. Downtime figures count
the production hours that fall inside the period (a stoppage that started before
the week only counts for its hours inside the week), using the same shift- and
holiday-aware day blocks as the monthly metrics, so the totals here match the
dashboard, the downtime page and the reports page.
"""

from calendar import monthrange
from collections import defaultdict
from datetime import date, datetime, time, timedelta
from html import escape
from typing import Iterable, Optional

from sqlmodel import Session, select

from crud.utility import get_holidays
from schema.models import (
    Asset, AssetModel, AssetPM, Budget, CommodityRate, CostCentre, Downtime, DowntimeCause,
    DowntimeFactor, DowntimeFactorType, Invoice, Issue, IssueStatus, Location, PmPlans,
    PurchaseOrder, WorkOrder, WorkOrderStatus,
)
from utils.down_hours import _iter_shift_overlaps
from utils.prod_metrics import availability as calc_availability
from utils.utils import is_work_day, now_local, today_local
from utils.weekly_report import _prev_week, _to_date

AVAILABILITY_TARGET = 90
OPEN_WO = {WorkOrderStatus.requested, WorkOrderStatus.scheduled, WorkOrderStatus.awaiting_parts,
           WorkOrderStatus.awaiting_po, WorkOrderStatus.in_progress, WorkOrderStatus.on_hold}
PRIORITY_RANK = {"High": 0, "Medium": 1, "Low": 2}
SEVERITY_RANK = {"critical": 0, "high": 1, "medium": 2, "low": 3}


# ── Small formatting helpers ───────────────────────────────────────────────────

def _v(x) -> str:
    return x.value if hasattr(x, "value") else (x or "")


def _h(n: float) -> str:
    """Hours for running text: one decimal under 10, whole hours above."""
    return str(round(n)) if n >= 9.95 else f"{n:.1f}".rstrip("0").rstrip(".")


def _money(n: float) -> str:
    if abs(n) >= 1_000_000:
        return f"${n / 1_000_000:.2f}M"
    if abs(n) >= 1_000:
        return f"${n / 1_000:.1f}k"
    return f"${n:,.0f}"


def _day(d: Optional[date]) -> str:
    return f"{d.strftime('%b')} {d.day}" if d else ""


def _plural(n: int, one: str, many: str) -> str:
    return one if n == 1 else many


def _human(s: str) -> str:
    s = (s or "").replace("_", " ")
    return s[:1].upper() + s[1:]


def _e(s) -> str:
    return escape(str(s)) if s is not None else ""


def _clip(s: str, n: int) -> str:
    s = (s or "").strip()
    return s if len(s) <= n else s[:n].rsplit(" ", 1)[0].rstrip(",.;:") + "…"


def _num_word(n: int) -> str:
    words = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"]
    return words[n] if 0 <= n < len(words) else str(n)


# ── Data ───────────────────────────────────────────────────────────────────────

def _hours_by_day(dt: Downtime, holidays: set[date]) -> dict[date, float]:
    """Production hours lost on each work day of a stoppage (ongoing ones run to now)."""
    if dt.start_date is None or dt.start_time is None:
        return {}
    start = datetime.combine(dt.start_date, dt.start_time)
    end = datetime.combine(dt.end_date, dt.end_time) if dt.end_date and dt.end_time else now_local()
    if end <= start:
        return {}
    out: dict[date, float] = defaultdict(float)
    for day, hrs in _iter_shift_overlaps(start, end, holidays, bool(dt.shift_asset)):
        if hrs > 0:
            out[day] += hrs
    return out


def _sum_in(days: dict[date, float], start: date, end: date) -> float:
    return sum(h for d, h in days.items() if start <= d <= end)


def _gather(session: Session) -> dict:
    today = today_local()
    week = _prev_week()
    m_s = today.replace(day=1)
    p_e = m_s - timedelta(days=1)
    p_s = p_e.replace(day=1)
    p_like_e = date(p_s.year, p_s.month, min(today.day, monthrange(p_s.year, p_s.month)[1]))

    q = lambda model: list(session.exec(select(model)).all())  # noqa: E731
    assets, locations, downtimes = q(Asset), q(Location), q(Downtime)
    holidays = {h.holiday_date for h in get_holidays(session)}

    days_by_dt = {dt.downtime_id: _hours_by_day(dt, holidays) for dt in downtimes}
    factors_by_dt: dict[int, list[DowntimeFactor]] = defaultdict(list)
    for f in q(DowntimeFactor):
        factors_by_dt[f.downtime_id].append(f)

    return dict(
        today=today, week=week, m_s=m_s, p_s=p_s, p_e=p_e, p_like_e=p_like_e, holidays=holidays,
        assets=assets, asset_by_id={a.asset_id: a for a in assets},
        location_name={l.location_id: l.name for l in locations},
        shift_site={l.location_id: bool(l.shift_depot) for l in locations},
        downtimes=downtimes, days_by_dt=days_by_dt, factors_by_dt=factors_by_dt,
        cause_name={c.cause_id: c.name for c in q(DowntimeCause)},
        factor_name={t.factor_type_id: t.name for t in q(DowntimeFactorType)},
        models={m.model_no: m for m in q(AssetModel)},
        rates=sorted(q(CommodityRate), key=lambda r: r.effective_date, reverse=True),
        work_orders=q(WorkOrder), issues=q(Issue), asset_pms=q(AssetPM),
        plan_name={p.pm_id: p.description or p.pm_id for p in q(PmPlans)},
        budgets=q(Budget), invoices=q(Invoice), purchase_orders=q(PurchaseOrder),
        cost_centre={c.gl_code: c.description or c.gl_code for c in q(CostCentre)},
    )


def _name(d: dict, asset_id: Optional[str]) -> str:
    a = d["asset_by_id"].get(asset_id or "")
    return (a.alias or a.asset_id) if a else (asset_id or "No asset")


def _site(d: dict, asset_id: Optional[str]) -> str:
    a = d["asset_by_id"].get(asset_id or "")
    return d["location_name"].get(a.location_id, "") if a else ""


def _waiting_share(d: dict, dt: Downtime) -> tuple[float, Optional[str]]:
    """Share of a stoppage spent waiting (0–1, never more than the stoppage) and its main reason."""
    fs = d["factors_by_dt"].get(dt.downtime_id, [])
    raw = sum(f.delay_hours or 0 for f in fs)
    full = dt.downtime_hours or 0
    if not raw or not full:
        return 0.0, None
    top = max(fs, key=lambda f: f.delay_hours or 0)
    return min(raw, full) / full, d["factor_name"].get(top.factor_type_id)


def _unplanned_hours(d: dict, start: date, end: date, asset_filter: Optional[set] = None) -> dict[str, float]:
    by_asset: dict[str, float] = defaultdict(float)
    for dt in d["downtimes"]:
        if dt.planned or (asset_filter is not None and dt.asset_id not in asset_filter):
            continue
        h = _sum_in(d["days_by_dt"].get(dt.downtime_id, {}), start, end)
        if h > 0:
            by_asset[dt.asset_id or ""] += h
    return by_asset


def _bales(d: dict, start: date, end: date) -> tuple[int, float]:
    bales = value = 0.0
    for dt in d["downtimes"]:
        if dt.planned or not dt.asset_id:
            continue
        a = d["asset_by_id"].get(dt.asset_id)
        m = d["models"].get(a.model_no) if a and a.model_no else None
        if not m or not m.bale_time or not m.bale_weight:
            continue
        h = _sum_in(d["days_by_dt"].get(dt.downtime_id, {}), start, end)
        if not h:
            continue
        lost = h * 60 / m.bale_time
        rate = next((r.rate_per_lb for r in d["rates"] if dt.start_date and r.effective_date <= dt.start_date), 0)
        bales += lost
        value += lost * m.bale_weight * rate
    return round(bales), value


def _month_availability(d: dict, start: date, end_of_month: date, unplanned: float) -> float:
    """Fleet availability as the monthly metrics work it out: the whole month's
    scheduled hours, less planned stops, against unplanned hours."""
    per_day = sum(16 if d["shift_site"].get(a.location_id, False) else 8
                  for a in d["assets"] if _v(a.status) != "disposed")
    work_days = sum(1 for i in range((end_of_month - start).days + 1)
                    if is_work_day(start + timedelta(days=i), d["holidays"]))
    planned = sum(_sum_in(d["days_by_dt"].get(dt.downtime_id, {}), start, end_of_month)
                  for dt in d["downtimes"] if dt.planned)
    return calc_availability(work_days * per_day, unplanned, planned)


# ── Sections ───────────────────────────────────────────────────────────────────

def _bar(value: float, top: float, tone: str) -> str:
    pct = max(2.0, min(100.0, value / top * 100)) if top and value > 0 else 0
    return f'<span class="bar"><span class="fill {tone}" style="width:{pct:.1f}%"></span></span>'


def _section(title: str, body: str, note: str = "") -> str:
    note_html = f'<p class="lede">{note}</p>' if note else ""
    return f'<section><h2>{title}</h2>{note_html}{body}</section>'


def _table(headers: list[tuple[str, str]], rows: list[list[str]]) -> str:
    head = "".join(f'<th class="{cls}">{_e(h)}</th>' for h, cls in headers)
    body = "".join("<tr>" + "".join(f'<td class="{headers[i][1]}">{c}</td>' for i, c in enumerate(r)) + "</tr>" for r in rows)
    return f'<table><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table>'


def _down_now(d: dict) -> tuple[str, list]:
    today = d["today"]
    open_stops = {dt.asset_id: dt for dt in sorted(d["downtimes"], key=lambda x: x.start_date or date.min)
                  if dt.end_date is None and dt.start_date}
    rows = []
    for a in d["assets"]:
        st = _v(a.status)
        stop = open_stops.get(a.asset_id)
        if st not in ("out_of_service", "maintenance") and not stop:
            continue
        since = stop.start_date if stop else None
        what = (stop.details if stop and stop.details else _human(_v(a.sub_status)) if a.sub_status else "No open stoppage recorded")
        wait = ""
        if stop:
            share, reason = _waiting_share(d, stop)
            if share and reason:
                wait = _human(reason.lower())
        wo = next((w for w in d["work_orders"] if w.asset_id == a.asset_id and w.status in OPEN_WO), None)
        tone = "down" if st == "out_of_service" else "attn"
        state = ("Down" if st == "out_of_service" else "In maintenance" if st == "maintenance"
                 else "Stopped, but marked running")
        if stop and stop.planned:
            state += ", planned"
        rows.append(dict(asset=a, since=since, what=what, wait=wait, wo=wo, tone=tone, state=state,
                         days=(today - since).days if since else None))
    rows.sort(key=lambda r: (r["tone"] != "down", -(r["days"] or -1)))
    html = ""
    for r in rows:
        a = r["asset"]
        age = f'{r["days"]} {_plural(r["days"], "day", "days")}' if r["days"] is not None else "No stoppage logged"
        meta = ", ".join(x for x in [_site(d, a.asset_id), f'WO {r["wo"].work_order_id}' if r["wo"] else "no open work order"] if x)
        html += (
            f'<div class="row"><span class="tile {r["tone"]}"></span>'
            f'<div class="grow"><p><strong>{_e(a.alias or a.asset_id)}</strong> <span class="muted">{_e(meta)}</span></p>'
            f'<p class="muted">{_e(_clip(r["what"], 90))}{". " + _e(r["wait"]) if r["wait"] else ""}</p></div>'
            f'<div class="right"><p class="{r["tone"]}-ink">{r["state"]}</p><p class="muted">{age}</p></div></div>'
        )
    return html, rows


def _sec_week(d: dict) -> tuple[str, dict]:
    w = d["week"]
    stops = []
    for dt in d["downtimes"]:
        h = _sum_in(d["days_by_dt"].get(dt.downtime_id, {}), w.start, w.end)
        if h <= 0:
            continue
        stops.append((dt, h))
    stops.sort(key=lambda x: -x[1])
    unplanned = [(dt, h) for dt, h in stops if not dt.planned]
    planned = [(dt, h) for dt, h in stops if dt.planned]
    total = sum(h for _, h in unplanned)
    waiting = sum(h * _waiting_share(d, dt)[0] for dt, h in unplanned)

    rows = []
    for dt, h in stops:
        share, reason = _waiting_share(d, dt)
        cause = d["cause_name"].get(dt.cause_id, "") if dt.cause_id else ""
        span_end = "still stopped" if dt.end_date is None else _day(dt.end_date)
        rows.append([
            f'<strong>{_e(_name(d, dt.asset_id))}</strong><br><span class="muted">{_e(_clip(dt.details, 70))}</span>',
            _e(cause) if cause else '<span class="attn-ink">No cause yet</span>',
            f'{_day(dt.start_date)} to {span_end}',
            (f'{_h(h * share)} h, {_e(reason.lower())}' if share and reason else '<span class="muted">None recorded</span>'),
            f'<span class="{"muted" if dt.planned else "down-ink"}">{_h(h)} h{" planned" if dt.planned else ""}</span>',
        ])
    body = _table([("Machine", ""), ("Cause", ""), ("Stopped", "nowrap"), ("Waiting", ""), ("Hours in week", "num")], rows) if rows else '<p class="muted">No stoppages last week.</p>'
    if total:
        n = len(unplanned)
        note = f"{_num_word(n)} unplanned {_plural(n, 'stoppage', 'stoppages')} cost {_h(total)} production hours"
        note += f", {_h(waiting)} h of it waiting rather than repairing." if waiting >= 0.5 else "."
        if planned:
            note += f" Planned work took another {_h(sum(h for _, h in planned))} h."
        note += " Hours count only the part of each stoppage inside the week."
    else:
        note = "Nothing stopped unplanned." + (f" Planned work took {_h(sum(h for _, h in planned))} h." if planned else "")
    return _section("Last week's stoppages", body, note), dict(total=total, count=len(unplanned), waiting=waiting, top=unplanned[0] if unplanned else None)


def _sec_month(d: dict) -> tuple[str, dict]:
    today, m_s, p_s, p_like_e = d["today"], d["m_s"], d["p_s"], d["p_like_e"]
    cur = _unplanned_hours(d, m_s, today)
    prev_like = _unplanned_hours(d, p_s, p_like_e)
    prev_full = sum(_unplanned_hours(d, p_s, d["p_e"]).values())
    total, prev_total = sum(cur.values()), sum(prev_like.values())
    end_of_month = date(m_s.year, m_s.month, monthrange(m_s.year, m_s.month)[1])
    avail = _month_availability(d, m_s, end_of_month, total)
    bales, value = _bales(d, m_s, today)
    month, prev = m_s.strftime("%B"), p_s.strftime("%B")

    ids = sorted(set(cur) | set(prev_like), key=lambda i: -(cur.get(i, 0)))
    top = max([*cur.values(), *prev_like.values(), 1])
    rows = [[
        f'<strong>{_e(_name(d, i))}</strong>',
        f'{_bar(cur.get(i, 0), top, "down")}',
        f'{_h(cur.get(i, 0))} h' if cur.get(i) else '<span class="muted">0</span>',
        f'{_bar(prev_like.get(i, 0), top, "muted")}',
        f'<span class="muted">{_h(prev_like.get(i, 0))} h</span>' if prev_like.get(i) else '<span class="muted">0</span>',
    ] for i in ids]
    body = _table([("Machine", ""), (f"{month} 1 to {today.day}", "barcol"), ("", "num"),
                   (f"{prev} 1 to {p_like_e.day}", "barcol"), ("", "num")], rows) if rows else ""

    if prev_total < 0.05:
        cmp = f"none in the same days of {prev}" if total else ""
    else:
        r = total / prev_total
        cmp = (f"{r:.1f} times the same days of {prev}" if r >= 2 else
               f"up from {_h(prev_total)} h in the same days of {prev}" if r >= 1.15 else
               f"down from {_h(prev_total)} h in the same days of {prev}" if r <= 0.87 else
               f"about the same as the same days of {prev}")
    note = f"{_h(total)} h lost to unplanned stops so far{', ' + cmp if cmp else ''}. {prev} as a whole lost {_h(prev_full)} h."
    if bales:
        note += f" About {bales:,} {_plural(bales, 'bale', 'bales')} not made, worth about ${round(value, -2 if value >= 1000 else 0):,.0f}."
    note += f" Availability {avail:.1f}% against a {AVAILABILITY_TARGET}% target."
    return _section(f"{month} so far", body, note), dict(total=total, avail=avail)


def _sec_work(d: dict) -> str:
    w, today = d["week"], d["today"]
    opened = [x for x in d["work_orders"] if w.contains(x.issue_date)]
    done = [x for x in d["work_orders"] if w.contains(x.date_completed)]
    open_wos = sorted((x for x in d["work_orders"] if x.status in OPEN_WO),
                      key=lambda x: (PRIORITY_RANK.get(_v(x.priority), 3), _to_date(x.issue_date) or date.max))
    late = [x for x in open_wos if x.expected_date and _to_date(x.expected_date) < today]
    rows = []
    for x in open_wos[:12]:
        exp = _to_date(x.expected_date)
        late_days = (today - exp).days if exp and exp < today else 0
        rows.append([
            f'<strong>WO {x.work_order_id}</strong>',
            f'{_e(_name(d, x.asset_id))}<br><span class="muted">{_e(_clip(x.description or _human(_v(x.typ)), 70))}</span>',
            f'<span class="{"attn-ink" if _v(x.priority) == "High" else ""}">{_e(_v(x.priority))}</span>',
            _e(_human(_v(x.status)).lower()),
            (f'<span class="down-ink">{late_days} {_plural(late_days, "day", "days")} late</span>' if late_days
             else f'due {_day(exp)}' if exp else '<span class="muted">no date</span>'),
        ])
    high = sum(1 for x in open_wos if _v(x.priority) == "High")
    note = (f"{_num_word(len(opened))} opened and {_num_word(len(done)).lower()} completed last week. "
            f"{len(open_wos)} open now{f', {high} high priority' if high else ''}"
            f"{f', and {len(late)} past {_plural(len(late), "its", "their")} expected date' if late else ''}.")
    body = _table([("Work order", "nowrap"), ("Machine and job", ""), ("Priority", ""), ("Status", ""), ("When", "nowrap")], rows) if rows else '<p class="muted">No open work orders.</p>'
    if len(open_wos) > 12:
        body += f'<p class="muted small">And {len(open_wos) - 12} more in the app.</p>'
    return _section("Work orders", body, note)


def _sec_pm(d: dict) -> str:
    today = d["today"]
    active = [p for p in d["asset_pms"] if p.active and p.next_service]
    overdue = sorted((p for p in active if _to_date(p.next_service) < today), key=lambda p: _to_date(p.next_service))
    soon = sorted((p for p in active if today <= _to_date(p.next_service) <= today + timedelta(days=14)), key=lambda p: _to_date(p.next_service))
    rows = []
    for p in [*overdue, *soon]:
        ns = _to_date(p.next_service)
        late = (today - ns).days
        rows.append([
            f'<strong>{_e(_name(d, p.asset_id))}</strong>',
            _e(d["plan_name"].get(p.pm_plan_id, p.pm_plan_id or "")),
            _day(_to_date(p.last_service)) or '<span class="muted">never</span>',
            (f'<span class="down-ink">{late} {_plural(late, "day", "days")} late</span>' if late > 0 else f"due {_day(ns)}"),
        ])
    on_time = (len(active) - len(overdue)) / len(active) * 100 if active else 100
    note = (f"{_num_word(len(overdue))} {_plural(len(overdue), 'service is', 'services are')} overdue and "
            f"{_num_word(len(soon)).lower()} {_plural(len(soon), 'is', 'are')} due in the next two weeks. "
            f"{on_time:.0f}% of {len(active)} active plans are on schedule.")
    body = _table([("Machine", ""), ("Plan", ""), ("Last done", "nowrap"), ("Next", "nowrap")], rows) if rows else ""
    return _section("Preventive maintenance", body, note)


def _sec_issues(d: dict) -> str:
    w = d["week"]
    open_iss = sorted((i for i in d["issues"] if i.status in (IssueStatus.open, IssueStatus.in_review)),
                      key=lambda i: (SEVERITY_RANK.get(_v(i.severity), 4), -(i.reported_at.timestamp() if i.reported_at else 0)))
    new = [i for i in d["issues"] if w.contains(_to_date(i.reported_at))]
    serious = [i for i in open_iss if _v(i.severity) in ("high", "critical")]
    rows = [[
        f'<strong>{_e(_name(d, i.asset_id))}</strong><br><span class="muted">{_e(_clip(i.description, 80))}</span>',
        f'<span class="{"down-ink" if _v(i.severity) == "critical" else "attn-ink" if _v(i.severity) == "high" else ""}">{_e(_human(_v(i.severity)))}</span>',
        _e(_human(_v(i.status)).lower()),
        _day(_to_date(i.reported_at)),
    ] for i in open_iss[:10]]
    new_txt = "none" if not new else _num_word(len(new)).lower()
    note = (f"{len(open_iss)} open, {new_txt} reported last week"
            f"{f', {len(serious)} high or critical' if serious else ''}.")
    body = _table([("Machine and issue", ""), ("Severity", ""), ("Status", ""), ("Reported", "nowrap")], rows) if rows else ""
    if len(open_iss) > 10:
        body += f'<p class="muted small">And {len(open_iss) - 10} more in the app.</p>'
    return _section("Issues", body, note)


def _sec_spend(d: dict) -> str:
    today, m_s = d["today"], d["m_s"]
    fy_end_year = today.year + 1 if today.month >= 4 else today.year
    fy_s, fy_e = date(fy_end_year - 1, 4, 1), date(fy_end_year, 3, 31)
    fy = f"FY{str(fy_end_year)[-2:]}"
    po_gl = {p.po_no: p.cost_centre_id for p in d["purchase_orders"] if p.cost_centre_id}

    def inv_date(i: Invoice) -> Optional[date]:
        return _to_date(i.invoice_date or i.rec_date or i.job_date)

    def inv_gl(i: Invoice) -> Optional[str]:
        return i.cost_centre_id or (po_gl.get(i.po_no) if i.po_no else None)

    def between(v, a, b) -> bool:
        x = _to_date(v)
        return x is not None and a <= x <= b

    month_inv = sum(i.subtotal for i in d["invoices"] if between(inv_date(i), m_s, today))
    month_bud = sum(b.amount for b in d["budgets"] if between(b.month, m_s, m_s))
    fy_inv = [i for i in d["invoices"] if between(inv_date(i), fy_s, fy_e)]
    fy_bud = [b for b in d["budgets"] if between(b.month, fy_s, fy_e)]
    fy_spent, fy_budget = sum(i.subtotal for i in fy_inv), sum(b.amount for b in fy_bud)

    by_gl_bud: dict[str, float] = defaultdict(float)
    by_gl_act: dict[str, float] = defaultdict(float)
    for b in fy_bud:
        if b.gl_code:
            by_gl_bud[b.gl_code] += b.amount
    for i in fy_inv:
        gl = inv_gl(i)
        if gl:
            by_gl_act[gl] += i.subtotal
    lines = sorted(({"gl": gl, "bud": by_gl_bud.get(gl, 0), "act": by_gl_act.get(gl, 0)}
                    for gl in set(by_gl_bud) | set(by_gl_act)), key=lambda x: -(x["act"] / x["bud"] if x["bud"] else 9))
    rows = []
    for ln in lines[:8]:
        pct = ln["act"] / ln["bud"] * 100 if ln["bud"] else None
        tone = "down" if pct is None or pct > 100 else "attn" if pct > 85 else "plan"
        left = ln["bud"] - ln["act"]
        rows.append([
            f'<strong>{_e(ln["gl"])}</strong><br><span class="muted">{_e(_clip(d["cost_centre"].get(ln["gl"], ""), 56))}</span>',
            _bar(ln["act"], ln["bud"] or ln["act"] or 1, tone),
            f'{_money(ln["act"])} <span class="muted">of {_money(ln["bud"])}</span>',
            f'<span class="{"down-ink" if left < 0 else "muted"}">{_money(-left) + " over" if left < 0 else _money(left) + " left"}</span>',
        ])
    months_in = (today.year - fy_s.year) * 12 + today.month - fy_s.month + 1
    fy_pct = fy_spent / fy_budget * 100 if fy_budget else 0
    note = (f"{m_s.strftime('%B')} so far: {_money(month_inv)} invoiced against {_money(month_bud)} budgeted"
            f"{f' ({month_inv / month_bud * 100:.0f}%)' if month_bud else ''}. "
            f"{fy} is {months_in} {_plural(months_in, 'month', 'months')} in with {_money(fy_spent)} of {_money(fy_budget)} spent ({fy_pct:.0f}%).")
    body = _table([("Cost centre, closest to budget first", ""), ("", "barcol"), (fy, "num nowrap"), ("", "num nowrap")], rows) if rows else ""
    return _section("Spend", body, note)


# ── Page ───────────────────────────────────────────────────────────────────────

_CSS = """
@import url('https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600&family=Barlow+Semi+Condensed:wght@500;600&display=swap');
:root{--ground:#E6E9E3;--paper:#FBFBF8;--ink:#1E2A2F;--ink2:#56646A;--rule:#C9CFC6;--run:#2F7D5B;--attn:#D99A1E;--attn-ink:#8A5E00;--down:#C2372B;--plan:#3B5B8E}
*{box-sizing:border-box}
html{background:var(--ground)}
body{margin:0;font-family:Barlow,system-ui,sans-serif;color:var(--ink);font-size:13.5px;line-height:1.5;font-variant-numeric:tabular-nums}
.toolbar{position:sticky;top:0;z-index:2;display:flex;justify-content:flex-end;gap:8px;padding:10px 16px;background:var(--ground);border-bottom:1px solid var(--rule)}
.toolbar button{font:inherit;font-size:13px;padding:6px 12px;border-radius:4px;border:1px solid var(--rule);background:var(--paper);color:var(--ink);cursor:pointer}
.toolbar button.primary{background:var(--ink);border-color:var(--ink);color:var(--paper)}
.page{max-width:820px;margin:24px auto 48px;background:var(--paper);border:1px solid var(--rule);border-radius:6px;padding:40px 48px}
.kicker{font-size:13px;color:var(--ink2);margin:0}
h1{font-family:'Barlow Semi Condensed',Barlow,sans-serif;font-weight:600;font-size:30px;line-height:1.15;margin:4px 0 0}
.meta{color:var(--ink2);margin:6px 0 0;font-size:13px}
.headline{margin:28px 0 0;padding:18px 0 0;border-top:2px solid var(--ink)}
.headline p.big{font-family:'Barlow Semi Condensed',Barlow,sans-serif;font-size:21px;font-weight:500;line-height:1.3;margin:0}
.headline p{margin:8px 0 0;color:var(--ink2);font-size:14px}
section{margin-top:30px;break-inside:avoid-page}
h2{font-family:'Barlow Semi Condensed',Barlow,sans-serif;font-weight:600;font-size:17px;margin:0;padding-bottom:6px;border-bottom:1px solid var(--rule)}
.lede{margin:8px 0 10px;font-size:14px}
table{width:100%;border-collapse:collapse}
th{font-weight:500;font-size:12px;color:var(--ink2);text-align:left;padding:6px 8px 6px 0;border-bottom:1px solid var(--rule)}
td{padding:7px 8px 7px 0;border-bottom:1px solid var(--rule);vertical-align:top}
tr{break-inside:avoid}
.num{text-align:right;white-space:nowrap}.nowrap{white-space:nowrap}.barcol{width:22%}
td.barcol{vertical-align:middle}
.bar{display:block;height:8px;background:color-mix(in srgb,var(--rule) 55%,transparent);border-radius:2px;overflow:hidden}
.fill{display:block;height:100%;border-radius:2px}
.fill.down{background:var(--down)}.fill.attn{background:var(--attn)}.fill.plan{background:var(--plan)}.fill.muted{background:var(--ink2);opacity:.45}
.muted{color:var(--ink2)}.small{font-size:12px;margin:6px 0 0}
.down-ink{color:var(--down)}.attn-ink{color:var(--attn-ink)}.run-ink{color:var(--run)}
.row{display:flex;gap:12px;align-items:flex-start;padding:9px 0;border-bottom:1px solid var(--rule)}
.row p{margin:0}.grow{flex:1;min-width:0}.right{text-align:right;white-space:nowrap}
.tile{flex:none;width:14px;height:14px;border-radius:3px;margin-top:3px}
.tile.down{background:var(--down);outline:2px solid var(--down);outline-offset:2px}.tile.attn{background:var(--attn)}
footer{margin-top:36px;padding-top:10px;border-top:1px solid var(--rule);font-size:12px;color:var(--ink2)}
@media (max-width:640px){.page{margin:0;border:0;border-radius:0;padding:24px 18px}.barcol{display:none}h1{font-size:25px}
  td,th{font-size:12.5px;padding-right:6px}.nowrap{white-space:normal}td{overflow-wrap:anywhere}}
@page{size:A4;margin:14mm 14mm 16mm}
@media print{html,body{background:#fff}.toolbar{display:none}.page{max-width:none;margin:0;border:0;padding:0;background:#fff}
  .bar,.fill,.tile{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
"""


def generate_weekly_report_html(session: Session) -> str:
    d = _gather(session)
    w, today = d["week"], d["today"]
    same_month = w.start.month == w.end.month
    period = (f"{w.start.day} to {w.end.day} {w.end.strftime('%B %Y')}" if same_month
              else f"{w.start.day} {w.start.strftime('%B')} to {w.end.day} {w.end.strftime('%B %Y')}")

    down_html, down_rows = _down_now(d)
    week_html, wk = _sec_week(d)
    month_html, mo = _sec_month(d)

    # The opening paragraph: last week, then where things stand today
    if wk["total"]:
        dt, h = wk["top"]
        lead = (f"Last week {_num_word(wk['count']).lower()} unplanned {_plural(wk['count'], 'stoppage', 'stoppages')} "
                f"cost {_h(wk['total'])} production hours")
        lead += f", {_h(h)} of them on {_name(d, dt.asset_id)}." if wk["count"] > 1 and h >= wk["total"] * 0.4 else "."
    else:
        lead = "Nothing stopped unplanned last week."
    down = [r for r in down_rows if _v(r["asset"].status) == "out_of_service"]
    if down:
        longest = max(down, key=lambda r: r["days"] or -1)
        now = (f"As of today {len(down)} {_plural(len(down), 'machine is', 'machines are')} down"
               + (f". {longest['asset'].alias or longest['asset'].asset_id} has been stopped {longest['days']} {_plural(longest['days'], 'day', 'days')}." if longest["days"] else "."))
    else:
        now = "As of today every machine is running."
    sub = f"{d['m_s'].strftime('%B')} so far: {_h(mo['total'])} h lost, availability {mo['avail']:.1f}%."

    down_section = _section("Down now", down_html, "") if down_rows else _section("Down now", "", "Every machine is running.")

    body = "".join([
        down_section, week_html, month_html, _sec_work(d), _sec_pm(d), _sec_issues(d), _sec_spend(d),
    ])
    title = f"Weekly maintenance report, {period}"
    return f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{_e(title)}</title><style>{_CSS}</style></head>
<body>
<div class="toolbar"><button type="button" onclick="window.close()">Close</button><button type="button" class="primary" onclick="window.print()">Print or save as PDF</button></div>
<main class="page">
  <p class="kicker">Weekly maintenance report</p>
  <h1>{_e(period)}</h1>
  <p class="meta">Prepared {today.strftime('%A')} {today.day} {today.strftime('%B %Y')}. Machine status is as of that day.</p>
  <div class="headline"><p class="big">{_e(lead)} {_e(now)}</p><p>{_e(sub)}</p></div>
  {body}
  <footer>Downtime counts production hours: 8 a day, or 16 at two-shift sites, excluding holidays. Figures match the dashboard and the reports page.</footer>
</main>
</body></html>"""
