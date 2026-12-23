"""Builds the weekly maintenance presentation as a PowerPoint file.

``templates/weekly_deck.pptx`` holds the cover and the slide layouts, made from the
team's own deck; change the look there. The figures come from ``weekly_deck_data``.
Points only a person can write (the headline, other issues, action items) are empty
placeholders: PowerPoint shows their prompts while editing and hides them in the slide
show. Charts are native, so they can be edited in PowerPoint.
"""

import io
from copy import deepcopy
from datetime import date, timedelta
from pathlib import Path
from typing import Optional, Sequence

from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE, XL_LABEL_POSITION, XL_MARKER_STYLE, XL_TICK_LABEL_POSITION, XL_TICK_MARK
from pptx.enum.dml import MSO_LINE
from pptx.enum.shapes import MSO_CONNECTOR, MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml import parse_xml
from pptx.oxml.ns import nsdecls, qn
from pptx.util import Inches, Pt
from sqlmodel import Session

from utils.utils import today_local
from utils.weekly_deck_data import (
    AVAILABILITY_TARGET,
    CAUSE_DAYS,
    PM_LOOKAHEAD_DAYS,
    PM_TARGET,
    BalerLoss,
    WeeklyFigures,
    gather,
    last_full_week,
)

TEMPLATE = Path(__file__).parent / "templates" / "weekly_deck.pptx"

BLUE = RGBColor(0x01, 0xAF, 0xEF)
GREEN = RGBColor(0x6B, 0x8A, 0x22)
LIME = RGBColor(0xA1, 0xC5, 0x39)
ORANGE = RGBColor(0xF0, 0x8A, 0x3C)
RED = RGBColor(0xC8, 0x37, 0x2D)
INK = RGBColor(0x1B, 0x21, 0x26)
GREY = RGBColor(0x66, 0x70, 0x77)
LINE = RGBColor(0xDD, 0xE2, 0xE6)
TINT = RGBColor(0xF5, 0xF8, 0xF9)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
FONT = "Arial"

LEFT, WIDTH = 0.76, 11.81  # inches
RIGHT = LEFT + WIDTH
MAX_ROWS = 8


# ── Wording ────────────────────────────────────────────────────────
def count(n: int, one: str, many: Optional[str] = None) -> str:
    return f"{n:,} {one if n == 1 else many or one + 's'}"


def pct(v: Optional[float], places: int = 1) -> str:
    return "–" if v is None else f"{v:.{places}f}%"


def day(d: date) -> str:
    return f"{d:%b} {d.day}"


def money(v: float) -> str:
    if abs(v) >= 999_500:
        return f"${v / 1_000_000:.2f}M"
    return f"${v / 1000:.0f}k" if abs(v) >= 1000 else f"${v:.0f}"


def change(now: Optional[float], before: Optional[float], unit: str = "", places: int = 1) -> str:
    """How a figure moved from the week before, e.g. "Up 2.1 h from 4.0 h"."""
    if now is None or before is None:
        return "No figure for the week before"
    now, before = round(now, places), round(before, places)
    if now == before:
        return "Same as the week before"
    step = " points" if unit == "%" else unit
    return f"{'Up' if now > before else 'Down'} {abs(now - before):.{places}f}{step} from {before:.{places}f}{unit}"


def shorten(text: str, limit: int) -> str:
    text = " ".join(text.split())
    return text if len(text) <= limit else text[:limit].rsplit(" ", 1)[0].rstrip(",.;:") + "…"


# ── Drawing ────────────────────────────────────────────────────────
def style(run, size, color, bold=False):
    run.font.size, run.font.bold, run.font.name = Pt(size), bold, FONT
    run.font.color.rgb = color


def text(slide, x, y, w, h, *lines, align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP):
    """A text box. Each line is (words, size, color), with "bold" as an optional fourth."""
    frame = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h)).text_frame
    frame.word_wrap = True
    frame.vertical_anchor = anchor
    frame.margin_left = frame.margin_right = frame.margin_top = frame.margin_bottom = 0
    for i, (words, size, color, *weight) in enumerate(lines):
        para = frame.paragraphs[0] if i == 0 else frame.add_paragraph()
        para.alignment = align
        run = para.add_run()
        run.text = words
        style(run, size, color, bool(weight))
    return frame


def block(slide, x, y, w, h, color, name, rounding: Optional[float] = None):
    """A filled rectangle; ``rounding`` is the corner radius in inches."""
    box = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE if rounding is None else MSO_SHAPE.ROUNDED_RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(h))
    if rounding is not None:
        box.adjustments[0] = min(rounding / min(w, h), 0.5)
    box.fill.solid()
    box.fill.fore_color.rgb = color
    box.line.fill.background()
    box.shadow.inherit = False
    box.name = name
    return box


def card(slide, x, y, w, h, number, label, note, color=BLUE, size=30):
    """A white card with a soft shadow: a big number, what it is, and what to compare it with."""
    box = block(slide, x, y, w, h, WHITE, label, 0.14)
    box._element.spPr.append(parse_xml(
        f'<a:effectLst {nsdecls("a")}><a:outerShdw blurRad="190500" dist="63500" dir="5400000" algn="t" rotWithShape="0">'
        '<a:srgbClr val="1B2126"><a:alpha val="15000"/></a:srgbClr></a:outerShdw></a:effectLst>'
    ))
    for old in box._element.spPr.findall(qn("a:effectLst"))[:-1]:
        box._element.spPr.remove(old)
    text(slide, x + 0.22, y, w - 0.32, h, (number, size, color, "bold"), (label, 12.5, GREEN, "bold"), (note, 11, GREY), anchor=MSO_ANCHOR.MIDDLE)


def stat(slide, x, y, w, number, label, color=BLUE, size=30):
    text(slide, x, y, w, 0.85, (number, size, color, "bold"), (label, 12, GREEN, "bold"))


def rule(slide, x1, y, x2, color=LINE):
    line = slide.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Inches(x1), Inches(y), Inches(x2), Inches(y))
    line.line.color.rgb, line.line.width = color, Pt(0.75)


def table(slide, x, y, widths: Sequence[float], head: Sequence[str], rows: Sequence[Sequence], row_h=0.45, right=(), size=12.5, total=False):
    """Rows hold text, or (text, color) to make a cell stand out."""
    shape = slide.shapes.add_table(len(rows) + 1, len(widths), Inches(x), Inches(y), Inches(sum(widths)), Inches(row_h * (len(rows) + 1)))
    grid = shape.table
    grid.horz_banding = False
    # "No style, no grid", so only the rules drawn below show
    shape._element.graphic.graphicData.tbl.tblPr.find(qn("a:tableStyleId")).text = "{2D5ABB26-0587-4C30-8999-92F81FD0307C}"
    for i, w in enumerate(widths):
        grid.columns[i].width = Inches(w)
    for r, row in enumerate([head, *rows]):
        grid.rows[r].height = Inches(row_h)
        for c, value in enumerate(row):
            cell = grid.cell(r, c)
            words, color = value if isinstance(value, tuple) else (value, INK)
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
            cell.margin_left = Inches(0.35 if c - 1 in right and c not in right else 0.08)
            cell.margin_right = Inches(0.08)
            cell.margin_top = cell.margin_bottom = Inches(0.02)
            para = cell.text_frame.paragraphs[0]
            para.alignment = PP_ALIGN.RIGHT if c in right else PP_ALIGN.LEFT
            run = para.add_run()
            run.text = words
            strong = r == 0 or c == 0 or color is not INK or (total and r == len(rows))
            style(run, 12 if r == 0 else size, GREY if r == 0 else color, strong)
            if total and r == len(rows):
                cell.fill.solid()
                cell.fill.fore_color.rgb = TINT
            cell._tc.get_or_add_tcPr().insert(0, parse_xml(f'<a:lnB {nsdecls("a")} w="9525"><a:solidFill><a:srgbClr val="{GREY if r == 0 else LINE}"/></a:solidFill></a:lnB>'))
    return grid


def chart_heading(slide, x, y, w, title, note):
    text(slide, x, y, w, 0.5, (title, 14, INK, "bold"), (note, 11, GREY))


def add_chart(slide, kind, x, y, w, h, data, value_format, low=None, high=None, step=None):
    """A chart with light gridlines and quiet axes, the same on every slide."""
    chart = slide.shapes.add_chart(kind, Inches(x), Inches(y), Inches(w), Inches(h), data).chart
    chart.font.size, chart.font.name = Pt(11), FONT
    chart.font.color.rgb = GREY
    chart.has_title = chart.has_legend = False
    category, value = chart.category_axis, chart.value_axis
    category.format.line.color.rgb = LINE
    category.major_tick_mark = value.major_tick_mark = XL_TICK_MARK.NONE
    category.has_major_gridlines = False
    value.has_major_gridlines = True
    value.major_gridlines.format.line.color.rgb = LINE
    value.major_gridlines.format.line.width = Pt(0.75)
    value.format.line.fill.background()
    value.tick_labels.number_format, value.tick_labels.number_format_is_linked = value_format, False
    if low is not None:
        value.minimum_scale = low
    if high is not None:
        value.maximum_scale = high
    if step is not None:
        value.major_unit = step
    return chart


def point_label(point, words, position, color=INK, size=11):
    label = point.data_label
    label.position = position
    frame = label.text_frame
    frame.text = words
    style(frame.paragraphs[0].runs[0], size, color, True)


def scale(top: float) -> tuple[float, float]:
    """A round axis maximum with room for labels, and its gridline step."""
    step = next(s for s in (1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000) if top * 1.12 / s <= 5)
    return step * max(1, -(-top * 1.12 // step)), step


class Deck:
    def __init__(self) -> None:
        self.file = Presentation(str(TEMPLATE))
        self.layouts = {l.name: l for l in self.file.slide_layouts}

    def slide(self, section: str, title: str, layout="Content", notes: str = ""):
        slide = self.file.slides.add_slide(self.layouts[layout])
        slide.shapes.title.text_frame.text = title
        slide.placeholders[13].text_frame.text = section.upper()
        # Layout slide numbers don't carry over by themselves
        for shape in self.layouts[layout].placeholders:
            if shape.placeholder_format.idx == 12:
                number = deepcopy(shape._element)
                number.find(f".//{qn('a:fld')}/{qn('a:t')}").text = str(len(self.file.slides))
                slide.shapes._spTree.append(number)
        if notes:
            slide.notes_slide.notes_text_frame.text = notes
        return slide


def place(slide, idx, x, y, w, h):
    shape = slide.placeholders[idx]
    shape.left, shape.top, shape.width, shape.height = Inches(x), Inches(y), Inches(w), Inches(h)


def corner(slide, words):
    """The figure in the top right corner, level with the title."""
    text(slide, 8.2, 0.83, RIGHT - 8.2, 0.55, (words, 24, BLUE, "bold"), align=PP_ALIGN.RIGHT, anchor=MSO_ANCHOR.MIDDLE)


def pill(slide, x, y, w, words, color):
    frame = block(slide, x, y, w, 0.42, color, words, 0.21).text_frame
    frame.margin_top = frame.margin_bottom = 0
    frame.vertical_anchor = MSO_ANCHOR.MIDDLE
    frame.paragraphs[0].alignment = PP_ALIGN.CENTER
    run = frame.paragraphs[0].add_run()
    run.text = words
    style(run, 13, WHITE if color is RED else INK, True)


def footnote(slide, words):
    text(slide, LEFT, 6.92, WIDTH - 0.8, 0.3, (words, 10.5, GREY), anchor=MSO_ANCHOR.MIDDLE)


# ── Slides ─────────────────────────────────────────────────────────
def cover(deck: Deck, f: WeeklyFigures) -> None:
    slide = deck.file.slides.add_slide(deck.layouts["Cover"])
    slide.shapes.title.text_frame.text = "Weekly Maintenance Update"
    slide.placeholders[13].text_frame.text = "OPERATIONS MAINTENANCE"
    year = f", {f.start.year}" if f.start.year != f.end.year else ""
    slide.placeholders[1].text_frame.text = f"Week of {day(f.start)}{year} – {day(f.end)}, {f.end.year}"


def summary(deck: Deck, f: WeeklyFigures) -> None:
    value, pm = f.week.availability, f.pm_compliance
    down = list(dict.fromkeys(f"{s.asset} ({s.site})" if s.site else s.asset for s in f.stoppages if s.ended is None))
    on_target = value is None or value >= AVAILABILITY_TARGET
    if not on_target:
        status, color = "Off Track", RED
    elif down or (pm is not None and pm < PM_TARGET):
        status, color = "Needs Attention", ORANGE
    else:
        status, color = "On Track", LIME
    slide = deck.slide(
        "Executive summary", "Where We Stand This Week", "Content with your points",
        "Write the week's headline next to the status. It stays hidden in the slide show if you leave it empty.\n\n"
        f"The status is Off Track when availability is under {AVAILABILITY_TARGET}%, Needs Attention when a machine is still down or PM compliance is under {PM_TARGET}%, "
        "and On Track otherwise. Change it if you see it differently.",
    )
    pill(slide, LEFT, 1.65, 3.1, f"Overall Status: {status}", color)
    place(slide, 14, 4.1, 1.65, RIGHT - 4.1, 0.42)
    slide.placeholders[14].text_frame.vertical_anchor = MSO_ANCHOR.MIDDLE

    late = len(f.pm_overdue)
    checks = f.inspections_passed + f.inspections_failed
    ever = "" if f.repair_ever is None else f"All time {f.repair_ever:.1f} hr"
    if f.repair_ever is not None and f.repair_ever_before is not None and round(f.repair_ever, 1) != round(f.repair_ever_before, 1):
        ever += f", {'down' if f.repair_ever < f.repair_ever_before else 'up'} from {f.repair_ever_before:.1f}"
    cards = [
        (pct(value), "Equipment Availability", change(value, f.week_before.availability, "%"), BLUE if on_target else RED),
        (f"{f.week.unplanned:.1f} hr", "Unplanned Downtime", change(f.week.unplanned, f.week_before.unplanned, " hr"), BLUE),
        (pct(pm, 0), "PM Compliance", f"{PM_TARGET}% target, {late} of {f.pm_total} overdue", BLUE if pm is None or pm >= PM_TARGET else ORANGE),
        ("–" if f.repair_week is None else f"{f.repair_week:.1f} hr", "Average Repair Time (MTTR)", ever, BLUE),
        (f"{f.open_work_orders}", "Open Work Orders", change(f.open_work_orders, f.open_work_orders_before, "", 0), BLUE),
        (f"{f.completed}", "Work Orders Completed", f"{f.raised} raised in the week", BLUE),
        (f"{checks}", "Inspections Done", f"{f.inspections_passed} passed, {f.inspections_failed} failed", BLUE),
        (f"{f.week_loss.bales:,.0f}", "Est. Bales Lost", f"Worth about ${f.week_loss.value:,.0f} USD", BLUE),
    ]
    w, gap, h = 2.8, 0.2033, 1.45
    for i, (number, label, note, shade) in enumerate(cards):
        card(slide, LEFT + (i % 4) * (w + gap), 2.4 + (i // 4) * (h + gap), w, h, number, label, note, shade)

    above = sum(v >= AVAILABILITY_TARGET for _, v in f.sites)
    lines = [(f"{f.end:%B} so far: availability is above target at {above} of {len(f.sites)} locations.", 14, INK, "bold")]
    if down:
        lines.append((shorten(f"Still down: {', '.join(down)}", 110), 14, RED, "bold"))
    if f.lines_ahead:
        names = ", ".join(f"{where} {purpose[0].lower() + purpose[1:]}" for purpose, where, _ in f.lines_ahead[:3])
        lines.append((shorten(f"Over budget to date: {names}", 110), 14, RED, "bold"))
    frame = text(slide, LEFT, 5.8, WIDTH, 1.0, *lines)
    for para in frame.paragraphs[1:]:
        para.space_before = Pt(5)


def stoppages(deck: Deck, f: WeeklyFigures) -> None:
    slide = deck.slide("Downtime summary", "Last Week's Stoppages")
    n = len(f.stoppages)
    if not n:
        text(slide, LEFT, 1.8, WIDTH, 0.4, ("No machine stopped last week.", 16, INK, "bold"))
        return
    corner(slide, f"{f.week.unplanned + f.week.planned:.1f} hrs. lost")
    rows = [
        [
            s.site or "–", s.asset, shorten(s.what, 58), "Planned work" if s.planned else s.cause.capitalize(), f"{s.hours:.1f}",
            ("Still down", RED) if s.ended is None else day(s.ended.date()),
        ]
        for s in f.stoppages[:MAX_ROWS]
    ]
    table(slide, LEFT, 1.65, [1.5, 1.55, 4.66, 1.85, 0.75, 1.5], ["Depot", "Equipment", "What happened", "Cause", "Hours", "Back in use"], rows, min(0.6, 4.15 / (len(rows) + 1)), right=(4,))
    y = 6.0
    for i, (number, label) in enumerate([
        (f"{n}", "Stoppages"), (f"{f.week.unplanned:.1f} hr", "Unplanned"), (f"{f.week.planned:.1f} hr", "Planned work"),
        ("–" if f.repair_week is None else f"{f.repair_week:.1f} hr", "Average repair time"),
    ]):
        stat(slide, LEFT + 0.08 + i * 3.0, y, 2.8, number, label)
    more = f"{count(n - MAX_ROWS, 'shorter stoppage')} not shown. " if n > MAX_ROWS else ""
    footnote(slide, more + "Hours are only the ones a machine was due to run, Sunday to Saturday.")


def performance(deck: Deck, f: WeeklyFigures) -> None:
    slide = deck.slide("Maintenance", "Maintenance Performance")
    values = [None if p.availability is None else round(p.availability, 1) for _, p in f.months]
    low = max(0, int(min([v for v in values if v is not None] + [AVAILABILITY_TARGET]) // 10 * 10 - 10))
    chart_heading(slide, LEFT, 1.6, 9.0, "Combined Availability, Last 12 Months", f"% of scheduled hours. The scale starts at {low}%.")
    data = CategoryChartData()
    data.categories = [f"{m:%b %y}" for m, _ in f.months]
    data.add_series("Availability", values)
    data.add_series("Target", [AVAILABILITY_TARGET] * len(values))
    chart = add_chart(slide, XL_CHART_TYPE.LINE_MARKERS, LEFT - 0.1, 2.1, 9.3, 2.85, data, '0"%"', low, 100, 5)
    line, target = chart.plots[0].series
    line.smooth, target.smooth = True, False
    line.format.line.color.rgb, line.format.line.width = GREEN, Pt(2.75)
    line.marker.style, line.marker.size = XL_MARKER_STYLE.CIRCLE, 8
    line.marker.format.fill.solid()
    line.marker.format.fill.fore_color.rgb = GREEN
    line.marker.format.line.color.rgb = WHITE
    target.marker.style = XL_MARKER_STYLE.NONE
    target.format.line.color.rgb, target.format.line.width, target.format.line.dash_style = ORANGE, Pt(1.75), MSO_LINE.DASH
    known = [i for i, v in enumerate(values) if v is not None]
    if known:  # label the latest month and the worst one; the axis carries the rest
        for i in {known[-1], min(known, key=lambda i: values[i])}:
            point_label(line.points[i], f"{values[i]:.1f}%", XL_LABEL_POSITION.BELOW)
        point_label(target.points[0], f"{AVAILABILITY_TARGET}% target", XL_LABEL_POSITION.BELOW, ORANGE)

    out = f.asset_counts.get("out_of_service", 0)
    active, retired = f.asset_counts.get("operational", 0) + f.asset_counts.get("maintenance", 0), f.asset_counts.get("retired", 0)
    for i, (number, label, color) in enumerate([
        (active + out + retired, "Assets", BLUE), (active, "Active assets", BLUE), (out, "Out of service", RED if out else BLUE), (retired, "Retired", GREY),
    ]):
        stat(slide, 10.7, 1.6 + i * 0.88, 1.9, f"{number}", label, color)

    text(slide, LEFT, 5.1, WIDTH, 0.25, (f"AVAILABILITY BY DEPOT, {f.end:%b %Y}".upper(), 12, GREEN, "bold"))
    if f.sites:
        w = WIDTH / len(f.sites)
        for i, (name, value) in enumerate(f.sites):
            color = RED if value < AVAILABILITY_TARGET else INK
            text(slide, LEFT + i * w, 5.4, w - 0.08, 0.6, (f"{value:.1f}%" if value < 99.95 else "100%", 17, color, "bold"), (name.split("(")[0], 11, GREY))
        text(slide, LEFT, 6.15, WIDTH, 0.25, ("NOTEWORTHY PERFORMANCE", 12, GREEN, "bold"))
        name, value = f.sites[0]
        words = f"{name} – {f.site_year[name]:.1f}% on average over 12 months, {value:.1f}% in {f.end:%B} so far."
        if f.out_of_service:
            words += f" Out of service: {', '.join(f.out_of_service)}."
        text(slide, LEFT, 6.43, WIDTH, 0.3, (shorten(words, 125), 12.5, INK, "bold"))
    footnote(slide, f"Availability is to {day(f.end)}. Asset counts are as of {day(f.made)}.")


def downtime(deck: Deck, f: WeeklyFigures) -> None:
    slide = deck.slide("Downtime summary", "Downtime – Unplanned")
    corner(slide, f"{f.month.unplanned:.1f} hrs. {f.end:%b %y}")
    split = 7.35
    chart_heading(slide, LEFT, 1.6, 6.3, "12-Month Downtime Trend", "Unplanned hours lost each month")
    hours = [round(p.unplanned, 1) for _, p in f.months]
    top, step = scale(max(hours + [1]))
    data = CategoryChartData()
    data.categories = [f"{m:%b}" for m, _ in f.months]
    data.add_series("Unplanned hours", hours)
    chart = add_chart(slide, XL_CHART_TYPE.COLUMN_CLUSTERED, LEFT - 0.1, 2.1, 6.45, 3.05, data, '#,##0', 0, top, step)
    plot = chart.plots[0]
    plot.gap_width = 45
    plot.has_data_labels = True
    labels = plot.data_labels
    labels.number_format, labels.number_format_is_linked = "#,##0", False
    labels.position = XL_LABEL_POSITION.OUTSIDE_END
    labels.font.size, labels.font.bold, labels.font.color.rgb = Pt(11), True, INK
    fill = plot.series[0].format.fill
    fill.solid()
    fill.fore_color.rgb = BLUE

    total = sum(h for _, h in f.causes)
    chart_heading(slide, split, 1.6, RIGHT - split, "Failure Drivers", f"Unplanned hours by cause, last {CAUSE_DAYS} days")
    if total:
        shown = f.causes[:6]
        top, step = scale(shown[0][1] * 1.25)  # room for the label beside the longest bar
        data = CategoryChartData()
        data.categories = [name.capitalize() for name, _ in shown]
        data.add_series("Unplanned hours", [round(h, 1) for _, h in shown])
        chart = add_chart(slide, XL_CHART_TYPE.BAR_CLUSTERED, split - 0.1, 2.1, RIGHT - split + 0.1, 3.05, data, '#,##0', 0, top, step)
        chart.category_axis.reverse_order = True
        chart.value_axis.tick_label_position = XL_TICK_LABEL_POSITION.NONE
        chart.value_axis.has_major_gridlines = False
        chart.category_axis.tick_labels.font.size, chart.category_axis.tick_labels.font.color.rgb = Pt(12), INK
        plot = chart.plots[0]
        plot.gap_width = 45
        series = plot.series[0]
        series.format.fill.solid()
        series.format.fill.fore_color.rgb = ORANGE
        for i, (_, h) in enumerate(shown):
            point_label(series.points[i], f"{h:,.0f} hr, {f'{h / total:.0%}' if h / total >= 0.01 else '<1%'}", XL_LABEL_POSITION.OUTSIDE_END)
    else:
        text(slide, split, 2.5, RIGHT - split, 0.4, (f"Nothing lost in the last {CAUSE_DAYS} days.", 14, INK, "bold"))

    text(slide, LEFT, 5.4, 6.3, 0.25, (f"TOP OFFENDING ASSETS, {f.end:%b %Y}".upper(), 12, GREEN, "bold"))
    lines = [(f"{a} | {where} | {h:.1f} hr from {count(n, 'stoppage')}", 12.5, INK, "bold") for a, where, h, n in f.offenders[:3]]
    frame = text(slide, LEFT, 5.72, 6.3, 0.95, *(lines or [("None this month.", 12.5, INK)]))
    for para in frame.paragraphs[1:]:
        para.space_before = Pt(4)
    stops = sum(n for *_, n in f.offenders)
    average = f.month.unplanned / stops if stops else None
    share = f"{sum(h for _, h in f.causes[:3]) / total:.0%}" if total else "–"
    for i, (number, label) in enumerate([
        (f"{stops}", f"Stoppages in {f.end:%b}"), ("–" if average is None else f"{average:.1f} hr", "Avg. per stoppage"), (share, "From top 3 causes"),
    ]):
        stat(slide, split + i * 1.8, 5.55, 1.75, number, label, size=26)
    footnote(slide, f"To {day(f.end)}. {f.month_before_name} was {f.month_before.unplanned:.1f} hr in full. Planned work isn't included.")


def bales(deck: Deck, f: WeeklyFigures) -> None:
    slide = deck.slide("Downtime analysis", "Downtime – Impact | Baling")
    pill(slide, RIGHT - 1.5, 0.9, 1.5, "Estimated", ORANGE)
    month = BalerLoss("Month")
    for loss in f.month_losses:
        month.add(loss)
    week = f.week_loss
    w, gap = 2.8, 0.2033
    for i, (number, label, so_far) in enumerate([
        (f"{week.hours:.1f} hr", "Baler Hours Lost Last Week", f"{month.hours:,.1f} hr"), (f"{week.bales:,.0f}", "Est. Bales Lost", f"{month.bales:,.0f}"),
        (f"{week.weight:,.0f} lb", "Est. Weight Lost", f"{month.weight:,.0f} lb"), (f"${week.value:,.0f} USD", "Est. Lost Revenue", f"${month.value:,.0f}"),
    ]):
        card(slide, LEFT + i * (w + gap), 1.65, w, 1.35, number, label, f"{so_far} in {f.end:%B} so far", size=26)
    if f.month_losses:
        shown = f.month_losses[:5]
        rows = [[l.asset, f"{l.hours:.1f}", f"{l.bales:,.0f}", f"{l.weight:,.0f} lb", f"${l.value:,.0f}"] for l in [*shown, month]]
        rows[-1][0] = f"Total, {f.end:%B} so far"
        table(slide, LEFT, 3.3, [4.21, 1.7, 1.9, 2.0, 2.0], [f"Baler, {f.end:%B} so far", "Hours", "Est. bales", "Est. weight", "Est. value"], rows, 0.36, right=(1, 2, 3, 4), total=True)
    else:
        text(slide, LEFT, 3.4, WIDTH, 0.4, (f"No baler has had an unplanned stoppage in {f.end:%B}.", 14, INK, "bold"))
    text(slide, LEFT, 5.97, WIDTH, 0.25, ("HOW THE LOSS IS ESTIMATED", 12, GREEN, "bold"))
    for i, words in enumerate(["1) Hours down ÷ time per bale = bales", "2) Bales × bale weight = weight", f"3) Weight × ${f.rate:.2f} = value"]):
        x, w3 = LEFT + i * 4.0, 3.81
        block(slide, x, 6.27, w3, 0.45, TINT, "Step", 0.08)
        text(slide, x + 0.15, 6.27, w3 - 0.2, 0.45, (words, 12.5, INK, "bold"), anchor=MSO_ANCHOR.MIDDLE)
    footnote(slide, "Time per bale and bale weight come from each baler's model. The price is the one in effect when the baler stopped.")


def issues(deck: Deck, f: WeeklyFigures) -> None:
    n = len(f.open_issues)
    notes = "Add anything that isn't logged as an issue, such as building repairs or equipment on order, under the list."
    if f.open_work:
        notes += "\n\nWork orders open at the end of the week:\n" + "\n".join(f.open_work)
    slide = deck.slide("Maintenance", "Maintenance Issues", "Content with your points", notes)
    corner(slide, f"{n} open")
    shown = f.open_issues[:MAX_ROWS]
    top, step, h = 1.65, 0.53, 0.46
    for i, issue in enumerate(shown):
        y = top + i * step
        block(slide, LEFT, y, WIDTH, h, TINT, f"Issue {i + 1}", 0.1)
        text(slide, LEFT + 0.2, y, 0.4, h, (f"{i + 1}", 16, LIME, "bold"), anchor=MSO_ANCHOR.MIDDLE)
        frame = text(slide, 1.45, y, 8.65, h, (f"{issue.asset}{f', {issue.site}' if issue.site else ''}: ", 12.5, INK, "bold"), anchor=MSO_ANCHOR.MIDDLE)
        run = frame.paragraphs[0].add_run()
        run.text = shorten(issue.what, 66)
        style(run, 12.5, INK)
        color = RED if issue.severity in ("high", "critical") else ORANGE if issue.severity == "medium" else GREY
        mark = slide.shapes.add_shape(MSO_SHAPE.OVAL, Inches(10.2), Inches(y + h / 2 - 0.065), Inches(0.13), Inches(0.13))
        mark.fill.solid()
        mark.fill.fore_color.rgb = color
        mark.line.fill.background()
        mark.shadow.inherit = False
        age = (f.made - issue.reported).days if issue.reported else None
        text(slide, 10.42, y, 0.85, h, (issue.severity.capitalize(), 12, INK, "bold"), anchor=MSO_ANCHOR.MIDDLE)
        text(slide, 11.25, y, RIGHT - 11.4, h, ("" if age is None else count(age, "day"), 12, GREY), align=PP_ALIGN.RIGHT, anchor=MSO_ANCHOR.MIDDLE)
    if not shown:
        text(slide, LEFT, top, WIDTH, 0.4, ("No issues are open in the CMMS.", 14, INK, "bold"))
    y = top + max(len(shown), 1) * step + 0.08
    place(slide, 14, 1.45, y, 10.9, 6.85 - y)
    more = f"{n - len(shown)} more in the CMMS. " if n > len(shown) else ""
    footnote(slide, more + "Open issues from the CMMS, most severe first, with days since they were reported.")


def budget(deck: Deck, f: WeeklyFigures) -> None:
    t = f.spend_total
    slide = deck.slide("Cost summary", f"Maintenance Budget – {f.fy}")
    if not t.budget:
        text(slide, LEFT, 1.8, WIDTH, 0.4, (f"No {f.fy} budget has been entered. {money(t.invoiced)} invoiced so far.", 16, INK, "bold"))
        return

    def variance(r):
        left = r.budget - r.invoiced
        return f"Under {money(left)}" if left >= 0 else (f"Over {money(-left)}", RED)

    gap = t.to_date - t.invoiced
    cards = [
        (money(t.ordered), "PO Value", count(f.orders, "purchase order"), BLUE), (money(t.invoiced), "Invoice Value", count(f.invoices, "invoice"), BLUE),
        (f"{t.invoiced / t.budget:.1%}", "Budget Utilisation", f"of {money(t.budget)}, {t.to_date / t.budget:.0%} planned by now", BLUE),
        (f"{'Under' if gap >= 0 else 'Over'} {money(abs(gap))}", "Against Budget to Date", f"{money(t.budget - t.invoiced)} left for the year", BLUE if gap >= 0 else RED),
    ]
    w, space = 2.8, 0.2033
    for i, (number, label, note, color) in enumerate(cards):
        card(slide, LEFT + i * (w + space), 1.6, w, 1.25, number, label, note, color, size=24)
    rows = [r for r in f.spend if r.budget] + [t]
    top, row_h = 3.05, min(0.355, 3.25 / (len(rows) + 1))
    widths = [2.2, 1.3, 1.4, 1.5, 2.3, 1.5, 1.61]
    table(
        slide, LEFT, top, widths, ["Depot", "PO value", "Invoice value", "Full-year budget", "Budget utilisation", "Variance", "To date"],
        [
            [
                r.name if r is not t else "Total", money(r.ordered), money(r.invoiced), money(r.budget), "", variance(r),
                (f"{money(r.invoiced - r.to_date)} ahead", RED) if r.ahead else "Within budget",
            ]
            for r in rows
        ], row_h, right=(1, 2, 3), size=12, total=True,
    )
    x, track = LEFT + sum(widths[:4]) + 0.35, 1.25
    for i, r in enumerate(rows):
        y = top + (i + 1) * row_h
        used = r.invoiced / r.budget
        block(slide, x, y + row_h / 2 - 0.06, track, 0.12, LINE, f"{r.name} budget", 0.06)
        if used > 0.02:
            block(slide, x, y + row_h / 2 - 0.06, max(track * min(used, 1), 0.12), 0.12, RED if r.ahead else BLUE, f"{r.name} used", 0.06)
        text(slide, x + track + 0.1, y, 0.6, row_h, (f"{used:.1%}", 12, INK, *(["bold"] if r is t else [])), anchor=MSO_ANCHOR.MIDDLE)
    if f.lines_ahead:
        parts = [f"{where} {purpose[0].lower() + purpose[1:]} by {money(over)}" for purpose, where, over in f.lines_ahead[:3]]
        more = f", and {len(f.lines_ahead) - 3} more" if len(f.lines_ahead) > 3 else ""
        text(slide, LEFT, 6.5, WIDTH, 0.3, (f"Ahead of budget to date: {', '.join(parts)}{more}.", 13, RED, "bold"), anchor=MSO_ANCHOR.MIDDLE)
    stray = [r for r in f.spend if not r.budget and (r.invoiced or r.ordered)]
    note = f"To {day(f.end)}. Variance is the full-year budget less invoices. To date compares invoices with the budget planned by now."
    if stray:
        loose = [f"{money(sum(getattr(r, k) for r in stray))} {k}" for k in ("invoiced", "ordered") if sum(getattr(r, k) for r in stray)]
        note += f" Total includes {' and '.join(loose)} with no GL line."
    footnote(slide, note)


def maintenance(deck: Deck, f: WeeklyFigures) -> None:
    late, due = f.pm_overdue, f.pm_due
    slide = deck.slide("Looking ahead", "Scheduled Maintenance")
    corner(slide, f"{len(late)} overdue")
    shown = [*late, *due][:9]
    rows = [
        [
            r.site or "–", r.asset, shorten(r.plan, 56), (day(r.due), RED) if r.days < 0 else day(r.due),
            (f"{count(-r.days, 'day')} overdue", RED) if r.days < 0 else "Today" if r.days == 0 else f"In {count(r.days, 'day')}",
        ]
        for r in shown
    ]
    if rows:
        table(slide, LEFT, 1.65, [1.4, 2.4, 4.86, 1.5, 1.65], ["Depot", "Equipment", "PM type", "Scheduled date", "Status"], rows, min(0.6, 4.9 / (len(rows) + 1)))
    else:
        text(slide, LEFT, 1.8, WIDTH, 0.4, (f"No services are overdue or due in the next {PM_LOOKAHEAD_DAYS} days.", 14, INK, "bold"))
    hidden = len(late) + len(due) - len(shown)
    note = f"Overdue, and due by {day(f.made + timedelta(days=PM_LOOKAHEAD_DAYS))}, as of {day(f.made)}."
    if hidden > 0:
        note += f" {hidden} more not shown."
    if f.pm_undated:
        note += f" {count(f.pm_undated, 'active PM has', 'active PMs have')} no due date in the CMMS."
    footnote(slide, note)


def actions(deck: Deck, f: WeeklyFigures) -> None:
    slide = deck.slide(
        "Next steps", "Major Action Items", "Actions", "Fill in each action with its owner and due date, and delete the rows you don't need."
        + ("\n\nWork orders open at the end of the week:\n" + "\n".join(f.open_work) if f.open_work else ""),
    )
    for i in range(6):
        y = 1.65 + i * 0.8
        box = block(slide, LEFT, y, WIDTH, 0.62, TINT, f"Action {i + 1} row", 0.12)
        slide.shapes._spTree.remove(box._element)
        slide.shapes._spTree.insert(2, box._element)  # behind the text
        text(slide, LEFT + 0.25, y, 0.4, 0.62, (f"{i + 1}", 18, LIME, "bold"), anchor=MSO_ANCHOR.MIDDLE)


def build_deck(f: WeeklyFigures) -> bytes:
    deck = Deck()
    for draw in (cover, summary, stoppages, performance, downtime, bales, issues, budget, maintenance, actions):
        draw(deck, f)
    out = io.BytesIO()
    deck.file.save(out)
    return out.getvalue()


def generate_weekly_deck(session: Session) -> tuple[bytes, date]:
    """The deck for the last full Sunday to Saturday week, and the Saturday it ends on."""
    start, end = last_full_week(today_local())
    return build_deck(gather(session, start, end)), end
