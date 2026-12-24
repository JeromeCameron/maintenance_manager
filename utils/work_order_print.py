"""Generates a single work order as a browser-readable, printable HTML page.

Laid out like the inspection printout: ruled detail boxes, plain sections and a
sign-off. Details not recorded yet print as an empty line to fill in by hand.
"""

import re
from datetime import date
from html import escape
from typing import Optional

from sqlmodel import Session, select

from schema.models import Asset, Location, Part, Supplier, WorkOrder, WorkOrderPart

# The words the app uses on screen (frontend/composables/useWorkOrderMeta.ts)
_STATUS_LABELS = {"awaiting_parts": "Waiting on parts", "awaiting_po": "Waiting on PO"}

_CSS = """
:root{--ground:#E6E9E3;--paper:#FBFBF8;--ink:#1E2A2F;--ink2:#56646A;--rule:#C9CFC6;--down:#C2372B}
*{box-sizing:border-box}
html{background:var(--ground)}
body{margin:0;font-family:Barlow,Arial,sans-serif;font-size:12px;line-height:1.4;color:var(--ink);font-variant-numeric:tabular-nums}
.toolbar{position:sticky;top:0;z-index:2;display:flex;justify-content:flex-end;gap:8px;padding:10px 16px;background:var(--ground);border-bottom:1px solid var(--rule)}
.toolbar button{font:inherit;font-size:13px;padding:6px 12px;border-radius:4px;border:1px solid var(--rule);background:var(--paper);color:var(--ink);cursor:pointer}
.toolbar button.primary{background:var(--ink);border-color:var(--ink);color:var(--paper)}
.page{max-width:820px;margin:24px auto 48px;background:var(--paper);border:1px solid var(--rule);border-radius:6px;padding:40px 48px}
h1,h2{font-family:'Barlow Semi Condensed',Barlow,sans-serif;font-weight:600;margin:0}
h1{font-size:24px;line-height:1.15}
.top{display:flex;align-items:baseline;justify-content:space-between;gap:24px;padding-bottom:8px;border-bottom:2px solid var(--ink)}
.top b{font-size:16px;font-weight:600;white-space:nowrap}
dl{display:grid;grid-template-columns:repeat(3,1fr);column-gap:24px;margin:0}
dl div{padding:7px 0 5px;border-bottom:1px solid var(--rule);break-inside:avoid}
dt{font-size:10.5px;color:var(--ink2)}
dd{margin:0;min-height:20px;font-size:14px;font-weight:600;overflow-wrap:anywhere}
h2{font-size:15px;margin-top:18px;padding-bottom:4px;border-bottom:1.5px solid var(--ink);break-after:avoid}
.text{margin:8px 0 0;font-size:13px;white-space:pre-line;overflow-wrap:anywhere;orphans:3;widows:3}
.write{min-height:64px}
table{width:100%;border-collapse:collapse}
thead{display:table-header-group}
th{font-weight:400;font-size:10.5px;color:var(--ink2);text-align:left;padding:6px 12px 4px 0;border-bottom:1px solid var(--rule)}
td{padding:6px 12px 6px 0;border-bottom:1px solid var(--rule);vertical-align:top}
tr{break-inside:avoid}
.num{text-align:right;white-space:nowrap}.no{white-space:nowrap}
th:last-child,td:last-child{padding-right:0}
.total td{border-bottom:0;font-size:13px;font-weight:600}
.muted{color:var(--ink2)}.high{color:var(--down)}
.sig{display:flex;gap:32px;margin-top:56px;break-inside:avoid}
.sig div{flex:1;border-top:1px solid var(--ink);padding-top:4px;color:var(--ink2)}
@media (max-width:640px){.page{margin:0;border:0;border-radius:0;padding:24px 18px}dl{grid-template-columns:repeat(2,1fr)}}
@media print{html,body{background:#fff}.toolbar{display:none}.page{max-width:none;margin:0;border:0;padding:0;background:#fff}}
"""


def _v(x) -> str:
    """The plain value of an enum or string."""
    return str(x.value if hasattr(x, "value") else x or "")


def _label(x) -> str:
    """"in_progress" reads as "In progress"."""
    s = _v(x)
    return _STATUS_LABELS.get(s, s.replace("_", " ").capitalize())


def _date(d: Optional[date]) -> str:
    return f"{d.strftime('%b')} {d.day}, {d.year}" if d else ""


def _money(n: Optional[float]) -> str:
    return "" if n is None else f"${n:,.2f}"


def _hours(n: Optional[float]) -> str:
    return "" if n is None else f"{n:.2f}".rstrip("0").rstrip(".") + " h"


def _details(pairs: list[tuple[str, str]]) -> str:
    """Labelled boxes. Values are escaped here."""
    cells = "".join(
        f'<div><dt>{k}</dt><dd{' class="high"' if k == "Priority" and v == "High" else ""}>{escape(v)}</dd></div>'
        for k, v in pairs
    )
    return f'<dl>{cells}</dl>'


def _parts_table(rows: list[tuple[WorkOrderPart, str]]) -> str:
    if not rows:
        return '<p class="text muted">No parts recorded.</p>'
    body = "".join(
        f'<tr><td class="no">{escape(p.part_no or "")}</td><td>{escape(name)}</td><td class="num">{p.quantity_used}</td>'
        f'<td class="num">{_money(p.unit_cost)}</td><td class="num">{_money(p.total_cost)}</td></tr>'
        for p, name in rows
    )
    total = _money(sum(p.total_cost or 0 for p, _ in rows))
    return (
        '<table><thead><tr><th>Part no.</th><th>Description</th><th class="num">Qty</th>'
        '<th class="num">Unit cost</th><th class="num">Total</th></tr></thead>'
        f'<tbody>{body}<tr class="total"><td colspan="4" class="num">Parts total</td><td class="num">{total}</td></tr></tbody></table>'
    )


def generate_work_order_print_html(session: Session, work_order_id: int) -> str:
    wo = session.get(WorkOrder, work_order_id)
    if wo is None:
        raise ValueError(f"Work order {work_order_id} not found")

    asset = session.get(Asset, wo.asset_id) if wo.asset_id else None
    supplier = session.get(Supplier, wo.supplier_id) if wo.supplier_id else None
    location = session.get(Location, asset.location_id) if asset and asset.location_id else None
    parts = session.exec(
        select(WorkOrderPart).where(WorkOrderPart.work_order_id == work_order_id)
    ).all()
    part_rows = []
    for p in parts:
        part = session.get(Part, p.part_no) if p.part_no else None
        part_rows.append((p, part.part_name if part else ""))

    title = f"Work order WO-{wo.work_order_id}"
    machine = f"{asset.alias} ({asset.asset_id})" if asset and asset.alias else wo.asset_id or ""
    site = location.name if location else ""

    overview = _details([
        ("Machine", machine),
        ("Manufacturer and model", " ".join(filter(None, [asset.manufacturer, asset.model_no])) if asset else ""),
        ("Site", site),
        ("Type", _label(wo.typ)),
        ("Priority", wo.priority or ""),
        ("Planned or unplanned", "" if wo.planned is None else "Planned" if wo.planned else "Unplanned"),
        ("Supplier", supplier.name if supplier else ""),
        ("Supplier contact", ", ".join(filter(None, [supplier.primary_contact, supplier.contact_number])) if supplier else ""),
        ("Issued", _date(wo.issue_date)),
    ])
    effort = _details([
        ("Expected", _date(wo.expected_date)),
        ("Estimated hours", _hours(wo.estimated_hours)),
        ("Estimated cost", _money(wo.estimated_cost)),
        ("Completed", _date(wo.date_completed)),
        ("Actual hours", _hours(wo.actual_hours)),
        ("Actual cost", _money(wo.actual_cost)),
    ])

    def text(s: Optional[str]) -> str:
        s = (s or "").strip()
        return f'<p class="text">{escape(s)}</p>' if s else '<div class="write"></div>'

    # Later pages carry this line at the top, so a loose sheet can be matched to its work order
    running = re.sub(r'[\\"<>\r\n]', " ", "  |  ".join(filter(None, [title, machine, site])))
    small = "font:9px Barlow,Arial,sans-serif;color:#56646A"
    page_css = (
        f'@page{{size:A4;margin:16mm 14mm;@top-left{{content:"{running}";{small}}}'
        f'@bottom-right{{content:"Page " counter(page) " of " counter(pages);{small}}}}}'
        '@page :first{margin-top:12mm;@top-left{content:""}}'
    )

    return f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{escape(title)}</title>
<link href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;600&family=Barlow+Semi+Condensed:wght@600&display=swap" rel="stylesheet">
<style>{_CSS}{page_css}</style></head>
<body>
<div class="toolbar"><button type="button" onclick="window.close()">Close</button><button type="button" class="primary" onclick="window.print()">Print or save as PDF</button></div>
<main class="page">
  <div class="top"><h1>{escape(title)}</h1><b>{escape(_label(wo.status))}</b></div>
  {overview}
  <h2>Description of work</h2>{text(wo.description)}
  <h2>Dates, hours and cost</h2>{effort}
  <h2>Parts used{f", {len(part_rows)}" if part_rows else ""}</h2>{_parts_table(part_rows)}
  <h2>Notes</h2>{text(wo.notes)}
  <div class="sig"><div>Technician signature and date</div><div>Supervisor signature and date</div></div>
</main>
</body></html>"""
