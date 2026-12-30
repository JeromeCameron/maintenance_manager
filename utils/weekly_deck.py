"""Builds the weekly maintenance presentation as a PowerPoint file.

``templates/weekly_deck.pptx`` holds the cover and the slide layouts, made from the
team's own deck; change the look there. The figures come from ``weekly_deck_data``.
Points only a person can write (the headline, other issues, action items) are empty
placeholders: PowerPoint shows their prompts while editing and hides them in the slide
show. Charts are drawn from shapes, each chart one group, because native charts lose their
styling in Quick Look, Keynote and phone previews.
"""

import io
from copy import deepcopy
from datetime import date, datetime, time, timedelta
from pathlib import Path
from typing import Optional, Sequence

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.dml import MSO_LINE
from pptx.enum.shapes import MSO_CONNECTOR, MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml import parse_xml
from pptx.oxml.ns import nsdecls, qn
from pptx.util import Inches, Pt
from sqlmodel import Session

from utils.utils import last_day_of_month, today_local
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
PALE_BLUE = RGBColor(0xB5, 0xE4, 0xF8)
PALE_ORANGE = RGBColor(0xFA, 0xD6, 0xB8)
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


def ordinal(n: int) -> str:
    return f"{n}{'th' if 10 < n % 100 < 14 else {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th')}"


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


def card(slide, x, y, w, h, number, label, note, color=BLUE, size=30, graphic=None):
    """A light card: a big number, what it is, and what to compare it with.

    ``graphic(group, right, middle)`` draws a small picture of the figure in the top right corner.
    """
    box = block(slide, x, y, w, h, TINT, label, 0.12)
    box.line.color.rgb, box.line.width = LINE, Pt(0.75)
    text(slide, x + 0.2, y, w - 0.3, h, (number, size, color, "bold"), (label, 12.5, GREEN, "bold"), (note, 11, GREY), anchor=MSO_ANCHOR.MIDDLE)
    if graphic:
        graphic(drawing(slide, f"{label}: {number}. {note}"), x + w - 0.2, y + 0.45)


def stat(slide, x, y, w, number, label, color=BLUE, size=30):
    text(slide, x, y, w, 0.85, (number, size, color, "bold"), (label, 12, GREEN, "bold"))


def rule(slide, x1, y, x2, color=LINE, width=0.75, dash=False, y2=None):
    line = slide.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Inches(x1), Inches(y), Inches(x2), Inches(y if y2 is None else y2))
    line.line.color.rgb, line.line.width = color, Pt(width)
    if dash:
        line.line.dash_style = MSO_LINE.DASH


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


def drawing(slide, description: str):
    """A group to draw a chart in, so it moves as one, with words for screen readers."""
    group = slide.shapes.add_group_shape()
    group.name = "Chart"
    group._element.nvGrpSpPr.cNvPr.set("descr", description)
    return group


def shade_under(slide, points: Sequence[tuple[float, float]], base: float, color) -> None:
    """A soft fill between a line and its axis. Viewers that skip custom shapes just leave it out."""
    spots = [(Inches(x), Inches(y)) for x, y in [*points, (points[-1][0], base), (points[0][0], base)]]
    path = slide.shapes.build_freeform(*spots[0], scale=1.0)
    path.add_line_segments(spots[1:], close=True)
    shape = path.convert_to_shape()
    shape.shadow.inherit = False
    shape.line.fill.background()
    shape.fill.solid()
    solid = shape._element.spPr.find(qn("a:solidFill"))
    solid.addprevious(parse_xml(
        f'<a:gradFill {nsdecls("a")} rotWithShape="1"><a:gsLst>'
        f'<a:gs pos="0"><a:srgbClr val="{color}"><a:alpha val="32000"/></a:srgbClr></a:gs>'
        f'<a:gs pos="100000"><a:srgbClr val="{color}"><a:alpha val="3000"/></a:srgbClr></a:gs>'
        '</a:gsLst><a:lin ang="5400000" scaled="0"/></a:gradFill>'
    ))
    shape._element.spPr.remove(solid)


def dot(slide, x, y, size, color, ring: Optional[RGBColor] = None):
    mark = slide.shapes.add_shape(MSO_SHAPE.OVAL, Inches(x - size / 2), Inches(y - size / 2), Inches(size), Inches(size))
    mark.fill.solid()
    mark.fill.fore_color.rgb = color
    mark.shadow.inherit = False
    if ring is None:
        mark.line.fill.background()
    else:
        mark.line.color.rgb, mark.line.width = ring, Pt(1.75)
    return mark


def column(slide, x, base, w, h, color):
    """An upright bar, rounded at the top and square where it stands."""
    h = max(h, 0.015)
    if h > 0.12:
        block(slide, x, base - h, w, h, color, "Bar", 0.05)
        block(slide, x, base - h + 0.06, w, h - 0.06, color, "Bar")
    else:
        block(slide, x, base - h, w, h, color, "Bar")


def meter(slide, x, y, w, share, color, track=LINE, thick=0.12):
    """A horizontal bar on a track, centred on ``y``."""
    block(slide, x, y - thick / 2, w, thick, track, "Track", thick / 2)
    if share > 0:
        long = max(w * min(share, 1), 0.03)
        block(slide, x, y - thick / 2, long, thick, color, "Bar", min(thick, long) / 2)


def gauge(share: float, color, target: Optional[float] = None, rest=LINE):
    """A card graphic: a bar filled to ``share``, with a mark at the target."""
    def draw(slide, right, middle):
        w = 0.95
        meter(slide, right - w, middle, w, share, color, rest, 0.15)
        if target is not None:
            rule(slide, right - w + w * target, middle - 0.13, right - w + w * target, INK, 1.5, y2=middle + 0.13)
    return draw


def versus(before: Optional[float], now: Optional[float], color=BLUE):
    """A card graphic: two bars, the earlier figure in grey beside this one."""
    def draw(slide, right, middle):
        top = max(before or 0, now or 0)
        base = middle + 0.3
        for i, (value, shade) in enumerate([(before, LINE), (now, color)]):
            if value is not None and top:
                column(slide, right - 0.5 + i * 0.27, base, 0.22, 0.58 * value / top, shade)
        rule(slide, right - 0.56, base, right + 0.04, GREY)
    return draw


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
    frame.margin_left = frame.margin_right = frame.margin_top = frame.margin_bottom = 0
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
    good = BLUE if on_target else RED
    pm_color = BLUE if pm is None or pm >= PM_TARGET else ORANGE
    cards = [
        (pct(value), "Equipment Availability", change(value, f.week_before.availability, "%"), good, value is not None and gauge(value / 100, good, AVAILABILITY_TARGET / 100)),
        (f"{f.week.unplanned:.1f} hr", "Unplanned Downtime", change(f.week.unplanned, f.week_before.unplanned, " hr"), BLUE, versus(f.week_before.unplanned, f.week.unplanned)),
        (pct(pm, 0), "PM Compliance", f"{PM_TARGET}% target, {late} of {f.pm_total} overdue", pm_color, pm is not None and gauge(pm / 100, pm_color, PM_TARGET / 100)),
        ("–" if f.repair_week is None else f"{f.repair_week:.1f} hr", "Average Repair Time (MTTR)", ever, BLUE, None),
        (f"{f.open_work_orders}", "Open Work Orders", change(f.open_work_orders, f.open_work_orders_before, "", 0), BLUE, versus(f.open_work_orders_before, f.open_work_orders)),
        (f"{f.completed}", "Work Orders Completed", f"{f.raised} raised in the week", BLUE, None),
        (f"{checks}", "Inspections Done", f"{f.inspections_passed} passed, {f.inspections_failed} failed", BLUE, checks and gauge(f.inspections_passed / checks, LIME, rest=RED)),
        (f"{f.week_loss.bales:,.0f}", "Est. Bales Lost", f"Worth about ${f.week_loss.value:,.0f} USD", BLUE, None),
    ]
    w, gap, h = 2.8, 0.2033, 1.45
    for i, (number, label, note, shade, graphic) in enumerate(cards):
        card(slide, LEFT + (i % 4) * (w + gap), 2.4 + (i // 4) * (h + gap), w, h, number, label, note, shade, graphic=graphic)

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
    footnote(slide, f"In the small charts, grey bars are the week before, dark marks are the {AVAILABILITY_TARGET}% targets, and inspections show passed in green and failed in red.")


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
    row_h = min(0.6, 4.15 / (len(rows) + 1))
    table(slide, LEFT, 1.65, [1.5, 1.55, 4.66, 1.85, 0.75, 1.5], ["Depot", "Equipment", "What happened", "Cause", "Hours", "Back in use"], rows, row_h, right=(4,))
    top = 1.65 + row_h * (len(rows) + 1) + 0.25
    if 5.8 - top >= 0.6 + 0.3 * len(rows):  # only when the table leaves room
        week_strip(slide, top, f.stoppages[:MAX_ROWS], f)
    y = 6.0
    for i, (number, label) in enumerate([
        (f"{n}", "Stoppages"), (f"{f.week.unplanned:.1f} hr", "Unplanned"), (f"{f.week.planned:.1f} hr", "Planned work"),
        ("–" if f.repair_week is None else f"{f.repair_week:.1f} hr", "Average repair time"),
    ]):
        stat(slide, LEFT + 0.08 + i * 3.0, y, 2.8, number, label)
    more = f"{count(n - MAX_ROWS, 'shorter stoppage')} not shown. " if n > MAX_ROWS else ""
    footnote(slide, more + "Hours are only the ones a machine was due to run, Sunday to Saturday.")


def week_strip(slide, y, shown: Sequence, f: WeeklyFigures) -> None:
    """Sunday to Saturday, with a bar for when each machine was down."""
    text(slide, LEFT, y, WIDTH, 0.25, ("WHEN THEY WERE DOWN", 12, GREEN, "bold"))
    g = drawing(slide, "When each machine was down, Sunday to Saturday: " + "; ".join(
        f"{s.asset} from {day(s.began.date())} to {'now' if s.ended is None else day(s.ended.date())}" for s in shown))
    x, w, lane = LEFT + 1.58, RIGHT - LEFT - 1.58, 0.3
    top, slot = y + 0.55, w / 7
    bottom = top + lane * len(shown)
    for i in range(7):
        d = f.start + timedelta(days=i)
        if i % 2 == 0:
            block(g, x + i * slot, top, slot, bottom - top, TINT, "Day")
        text(g, x + i * slot, top - 0.25, slot, 0.22, (f"{d:%a} {d.day}", 11, GREY), align=PP_ALIGN.CENTER)
    opens, week = datetime.combine(f.start, time(0, 0)), timedelta(days=7)
    for i, s in enumerate(shown):
        middle = top + lane * (i + 0.5)
        text(g, LEFT + 0.08, middle - lane / 2, 1.45, lane, (shorten(s.asset, 18), 12, INK, "bold"), anchor=MSO_ANCHOR.MIDDLE)
        a = min(max((s.began - opens) / week, 0), 1)
        b = 1 if s.ended is None else min(max((s.ended - opens) / week, a), 1)
        color = GREY if s.planned else RED if s.ended is None else ORANGE
        long = max((b - a) * w, 0.14)
        block(g, min(x + a * w, x + w - long), middle - 0.07, long, 0.14, color, s.asset, 0.07)
    key = RIGHT
    for words, color, wide in (("Planned work", GREY, 1.1), ("Back in use", ORANGE, 1.2), ("Still down", RED, 1.1)):
        key -= wide
        dot(g, key, y + 0.125, 0.11, color)
        text(g, key + 0.12, y, wide - 0.12, 0.25, (words, 11, GREY), anchor=MSO_ANCHOR.MIDDLE)


def performance(deck: Deck, f: WeeklyFigures) -> None:
    slide = deck.slide("Maintenance", "Maintenance Performance")
    values = [None if p.availability is None else round(p.availability, 1) for _, p in f.months]
    low = max(0, int(min([v for v in values if v is not None] + [AVAILABILITY_TARGET]) // 10 * 10 - 10))
    chart_heading(slide, LEFT, 1.6, 9.0, "Combined Availability, Last 12 Months", f"% of scheduled hours. The scale starts at {low}%.")
    known = [i for i, v in enumerate(values) if v is not None]
    g = drawing(slide, "Availability by month: " + ", ".join(f"{m:%b %y} {pct(v)}" for (m, _), v in zip(f.months, values)) + f". Target {AVAILABILITY_TARGET}%.")
    x1, x2, y1, y2 = LEFT + 0.45, 8.95, 2.35, 4.6
    slot = (x2 - x1) / len(values)

    def spot(i, v):
        return x1 + (i + 0.5) * slot, y2 - (v - low) / (100 - low) * (y2 - y1)

    step = 5 if 100 - low <= 25 else 10 if 100 - low <= 60 else 20
    for v in range(low, 101, step):
        y = spot(0, v)[1]
        rule(g, x1, y, x2, GREY if v == low else LINE)
        text(g, LEFT, y - 0.1, 0.38, 0.2, (f"{v}%", 10.5, GREY), align=PP_ALIGN.RIGHT, anchor=MSO_ANCHOR.MIDDLE)
    for i, (m, _) in enumerate(f.months):
        text(g, x1 + i * slot, y2 + 0.07, slot, 0.2, (f"{m:%b %y}" if i == 0 or m.month == 1 else f"{m:%b}", 10.5, GREY), align=PP_ALIGN.CENTER)
    goal = spot(0, AVAILABILITY_TARGET)[1]
    rule(g, x1, goal, x2, ORANGE, 1.5, dash=True)
    text(g, x2 + 0.08, goal - 0.18, 0.75, 0.36, ("Target", 10.5, GREY), (f"{AVAILABILITY_TARGET}%", 11, INK, "bold"), anchor=MSO_ANCHOR.MIDDLE)
    runs: list[list[int]] = []  # a month with no figure breaks the line
    for i in known:
        if runs and runs[-1][-1] == i - 1:
            runs[-1].append(i)
        else:
            runs.append([i])
    for run in (r for r in runs if len(r) > 1):
        line = [spot(i, values[i]) for i in run]
        shade_under(g, line, y2, GREEN)
        for (xa, ya), (xb, yb) in zip(line, line[1:]):
            rule(g, xa, ya, xb, GREEN, 2.5, y2=yb)
    if known:  # label the latest month and the worst one; the axis carries the rest
        worst, last = min(known, key=lambda i: values[i]), known[-1]
        for i in known:
            dot(g, *spot(i, values[i]), 0.17 if i in (worst, last) else 0.12, GREEN, WHITE)
        for i in {worst, last}:
            x, y = spot(i, values[i])
            text(g, x - 0.4, y + 0.1 if i == worst else y - 0.32, 0.8, 0.22, (f"{values[i]:.1f}%", 12, INK, "bold"), align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)

    out = f.asset_counts.get("out_of_service", 0)
    active, retired = f.asset_counts.get("operational", 0) + f.asset_counts.get("maintenance", 0), f.asset_counts.get("retired", 0)
    parts = [(active, "Active assets", BLUE), (out, "Out of service", RED), (retired, "Retired", RGBColor(0xB4, 0xBC, 0xC2))]
    total = active + out + retired
    g = drawing(slide, f"{count(total, 'asset')}: " + ", ".join(f"{n} {label.lower()}" for n, label, _ in parts))
    x, w = 10.6, RIGHT - 10.6
    text(g, x, 1.6, w, 0.85, (f"{total}", 30, BLUE, "bold"), ("Assets", 12, GREEN, "bold"))
    held = [(n, color) for n, _, color in parts if n]
    room, at = w - 0.03 * (len(held) - 1), x
    for n, color in held:
        block(g, at, 2.6, room * n / total, 0.22, color, "Share of assets", 0.04)
        at += room * n / total + 0.03
    for i, (n, label, color) in enumerate(parts):
        y = 3.25 + i * 0.52
        dot(g, x + 0.07, y, 0.14, color)
        text(g, x + 0.27, y - 0.2, 0.5, 0.4, (f"{n}", 18, RED if color is RED and n else INK, "bold"), anchor=MSO_ANCHOR.MIDDLE)
        text(g, x + 0.75, y - 0.2, w - 0.75, 0.4, (label, 12, GREY), anchor=MSO_ANCHOR.MIDDLE)

    text(slide, LEFT, 5.1, 5, 0.25, (f"AVAILABILITY BY DEPOT, {f.end:%b %Y}".upper(), 12, GREEN, "bold"))
    if f.sites:
        w = WIDTH / len(f.sites)
        for i, (name, value) in enumerate(f.sites):
            color = RED if value < AVAILABILITY_TARGET else INK
            text(slide, LEFT + i * w, 5.4, w - 0.08, 0.6, (f"{value:.1f}%" if value < 99.95 else "100%", 17, color, "bold"), (name.split("(")[0], 11, GREY))
        # A dot on a line, not a bar, because the line doesn't start at zero
        floor = max(0, min(80, int(min(v for _, v in f.sites) // 10 * 10)))
        g = drawing(slide, "Availability by depot: " + ", ".join(f"{name} {value:.1f}%" for name, value in f.sites))
        for i, (_, value) in enumerate(f.sites):
            x, y, long = LEFT + i * w + 0.05, 6.0, w - 0.3
            rule(g, x, y, x + long, LINE, 3)
            tick = x + long * (AVAILABILITY_TARGET - floor) / (100 - floor)
            rule(g, tick, y - 0.07, tick, ORANGE, 1.5, y2=y + 0.07)
            dot(g, x + long * (value - floor) / (100 - floor), y, 0.14, RED if value < AVAILABILITY_TARGET else GREEN, WHITE)
        text(slide, 7.0, 5.1, RIGHT - 7.0, 0.25, (f"Each line runs from {floor}% to 100%, with a mark at the {AVAILABILITY_TARGET}% target", 10.5, GREY), align=PP_ALIGN.RIGHT)
        text(slide, LEFT, 6.22, WIDTH, 0.25, ("NOTEWORTHY PERFORMANCE", 12, GREEN, "bold"))
        name, value = f.sites[0]
        words = f"{name} – {f.site_year[name]:.1f}% on average over 12 months, {value:.1f}% in {f.end:%B} so far."
        if f.out_of_service:
            words += f" Out of service: {', '.join(f.out_of_service)}."
        text(slide, LEFT, 6.49, WIDTH, 0.3, (shorten(words, 125), 12.5, INK, "bold"))
    footnote(slide, f"Availability is to {day(f.end)}. Asset counts are as of {day(f.made)}.")


def downtime(deck: Deck, f: WeeklyFigures) -> None:
    slide = deck.slide("Downtime summary", "Downtime – Unplanned")
    corner(slide, f"{f.month.unplanned:.1f} hrs. {f.end:%b %y}")
    split = 7.35
    partial = f.end != last_day_of_month(f.end)
    chart_heading(slide, LEFT, 1.6, 6.3, "12-Month Downtime Trend", "Unplanned hours lost each month" + (f". {f.end:%B} is up to the {ordinal(f.end.day)}." if partial else ""))
    hours = [p.unplanned for _, p in f.months]
    whole = hours[:-1] if partial else hours
    average = sum(whole) / len(whole)
    g = drawing(slide, "Unplanned hours by month: " + ", ".join(f"{m:%b} {h:,.0f}" for (m, _), h in zip(f.months, hours)) + f". Average of full months {average:,.0f}.")
    x1, x2, y1, y2 = LEFT, 6.25, 2.5, 4.8
    slot, tall = (x2 - x1) / len(hours), (y2 - y1) / max(*hours, 1)
    level = y2 - average * tall
    rule(g, x1, level, x2, GREY, 1.25, dash=True)
    text(g, x2 + 0.08, level - 0.2, 0.75, 0.4, ("Average", 10.5, GREY), (f"{average:,.0f} hr", 11, INK, "bold"), anchor=MSO_ANCHOR.MIDDLE)
    for i, ((m, _), h) in enumerate(zip(f.months, hours)):
        x, latest = x1 + i * slot, i == len(hours) - 1
        column(g, x + (slot - 0.3) / 2, y2, 0.3, h * tall, BLUE if latest else PALE_BLUE)
        # White behind the number keeps the average line from running through it
        plate = block(g, x + 0.02, y2 - h * tall - 0.24, slot - 0.04, 0.2, WHITE, "Label")
        plate.text_frame.margin_left = plate.text_frame.margin_right = plate.text_frame.margin_top = plate.text_frame.margin_bottom = 0
        plate.text_frame.word_wrap, plate.text_frame.vertical_anchor = False, MSO_ANCHOR.MIDDLE
        para = plate.text_frame.paragraphs[0]
        para.alignment = PP_ALIGN.CENTER
        run = para.add_run()
        run.text = f"{h:,.0f}"
        style(run, 11, INK, latest)
        text(g, x, y2 + 0.07, slot, 0.2, (f"{m:%b}", 11, INK if latest else GREY, *(["bold"] if latest else [])), align=PP_ALIGN.CENTER)
    rule(g, x1, y2, x2, GREY)

    total = sum(h for _, h in f.causes)
    chart_heading(slide, split, 1.6, RIGHT - split, "Failure Drivers", f"Unplanned hours by cause, last {CAUSE_DAYS} days")
    if total:
        shown = f.causes[:6]
        g = drawing(slide, "Unplanned hours by cause: " + ", ".join(f"{name} {h:,.0f}" for name, h in shown))
        for i, (name, h) in enumerate(shown):
            y = 2.5 + i * 0.45
            text(g, split, y - 0.2, 1.75, 0.4, (shorten(name.capitalize(), 22), 12, INK), anchor=MSO_ANCHOR.MIDDLE)
            meter(g, split + 1.8, y, 1.95, h / shown[0][1], ORANGE if i < 3 else PALE_ORANGE, TINT, 0.18)
            text(g, split + 3.8, y - 0.2, 0.75, 0.4, (f"{h:,.0f} hr", 12, INK, "bold"), align=PP_ALIGN.RIGHT, anchor=MSO_ANCHOR.MIDDLE)
            text(g, split + 4.6, y - 0.2, RIGHT - split - 4.6, 0.4, (f"{h / total:.0%}" if h / total >= 0.01 else "<1%", 12, GREY), align=PP_ALIGN.RIGHT, anchor=MSO_ANCHOR.MIDDLE)
    else:
        text(slide, split, 2.5, RIGHT - split, 0.4, (f"Nothing lost in the last {CAUSE_DAYS} days.", 14, INK, "bold"))

    text(slide, LEFT, 5.4, 6.3, 0.25, (f"TOP OFFENDING ASSETS, {f.end:%b %Y}".upper(), 12, GREEN, "bold"))
    if f.offenders:
        g = drawing(slide, "Top offending assets: " + ", ".join(f"{a}, {where}, {h:.1f} hours" for a, where, h, _ in f.offenders[:3]))
    else:
        text(slide, LEFT, 5.72, 6.3, 0.3, ("None this month.", 12.5, INK))
    for i, (a, where, h, n) in enumerate(f.offenders[:3]):
        y = 5.87 + i * 0.33
        name = text(g, LEFT, y - 0.15, 2.85, 0.3, (shorten(a, 22), 12.5, INK, "bold"), anchor=MSO_ANCHOR.MIDDLE)
        run = name.paragraphs[0].add_run()
        run.text = f"  {where}"
        style(run, 11, GREY)
        meter(g, LEFT + 2.9, y, 1.45, h / f.offenders[0][2], BLUE, TINT, 0.14)
        text(g, LEFT + 4.4, y - 0.15, 0.8, 0.3, (f"{h:.1f} hr", 12, INK, "bold"), align=PP_ALIGN.RIGHT, anchor=MSO_ANCHOR.MIDDLE)
        text(g, LEFT + 5.3, y - 0.15, 1.0, 0.3, (count(n, "stoppage"), 11, GREY), anchor=MSO_ANCHOR.MIDDLE)
    stops = sum(n for *_, n in f.offenders)
    average = f.month.unplanned / stops if stops else None
    share = f"{sum(h for _, h in f.causes[:3]) / total:.0%}" if total else "–"
    block(slide, split, 5.4, RIGHT - split, 1.2, TINT, "Panel", 0.12)
    for i, (number, label) in enumerate([
        (f"{stops}", f"Stoppages in {f.end:%b}"), ("–" if average is None else f"{average:.1f} hr", "Avg. per stoppage"), (share, "From top 3 causes"),
    ]):
        stat(slide, split + 0.2 + i * 1.7, 5.67, 1.65, number, label, size=26)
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
    head = ["Depot", "PO value", "Invoice value", "Full-year budget", "Budget utilisation", "Variance", "To date"]
    lines = [
        [
            r.name if r is not t else "Total", money(r.ordered), money(r.invoiced), money(r.budget), "", variance(r),
            (f"{money(r.invoiced - r.to_date)} ahead", RED) if r.ahead else "Within budget",
        ]
        for r in rows
    ]
    # Drawn rather than a table: some viewers stretch table rows, which would leave the bars behind
    block(slide, LEFT, top + len(rows) * row_h, WIDTH, row_h, TINT, "Total row")
    track = 1.25
    for i, line in enumerate([head, *lines]):
        y, x = top + i * row_h, LEFT
        for c, (value, wide) in enumerate(zip(line, widths)):
            words, color = value if isinstance(value, tuple) else (value, INK if i else GREY)
            pad = 0.35 if c == 4 else 0.08
            if words:
                bold = ["bold"] if i in (0, len(rows)) or c == 0 or color is RED else []
                text(slide, x + pad, y, wide - pad - 0.08, row_h, (words, 12, color, *bold), align=PP_ALIGN.RIGHT if c in (1, 2, 3) else PP_ALIGN.LEFT, anchor=MSO_ANCHOR.MIDDLE)
            x += wide
        rule(slide, LEFT, y + row_h, RIGHT, LINE if i else GREY)
        if i:
            r, x, y = rows[i - 1], LEFT + sum(widths[:4]) + 0.35, y + row_h / 2
            meter(slide, x, y, track, r.invoiced / r.budget, RED if r.ahead else BLUE, LINE)
            planned = x + track * min(r.to_date / r.budget, 1)
            rule(slide, planned, y - 0.1, planned, INK, 1.25, y2=y + 0.1)
            text(slide, x + track + 0.1, y - row_h / 2, 0.6, row_h, (f"{r.invoiced / r.budget:.1%}", 12, INK, *(["bold"] if r is t else [])), anchor=MSO_ANCHOR.MIDDLE)
    if f.lines_ahead:
        parts = [f"{where} {purpose[0].lower() + purpose[1:]} by {money(over)}" for purpose, where, over in f.lines_ahead[:3]]
        more = f", and {len(f.lines_ahead) - 3} more" if len(f.lines_ahead) > 3 else ""
        text(slide, LEFT, 6.5, WIDTH, 0.3, (f"Ahead of budget to date: {', '.join(parts)}{more}.", 13, RED, "bold"), anchor=MSO_ANCHOR.MIDDLE)
    stray = [r for r in f.spend if not r.budget and (r.invoiced or r.ordered)]
    note = f"To {day(f.end)}. Variance is full-year budget less invoices. The dark mark on each bar is the budget planned by now."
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
