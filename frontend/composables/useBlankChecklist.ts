import type { InspectionTemplate, InspectionTemplateItem } from "~/types"

/**
 * Blank checklists to print and fill in by hand, in the style of the site's own Bobcat and forklift
 * check-off sheets. The questions come from the checklist in Settings, so the paper always matches the app.
 */
export interface BlankSheet { label: string; template: InspectionTemplate; diagram?: BlankDiagram }
/** `height` is the frame in mm: tall drawings get more of the page and the notes box takes what is left. */
interface BlankDiagram { model?: string; file: string; height: number }

/** Drawings for the damage page. Balers differ by model, so each model has its own sheet. */
const BLANK_DIAGRAMS: Record<string, BlankDiagram[]> = {
  bobcat: [{ file: "bobcat.png", height: 122 }],
  forklift: [{ file: "forklift.png", height: 122 }],
  baler: [{ model: "T60XDRC", file: "t60xdrc-baler.png", height: 162 }, { model: "M30HD", file: "m30hd-baler.png", height: 100 }],
}
const KIND: Record<string, string> = { bobcat: "Bobcat", forklift: "Forklift", baler: "Baler", conveyor: "Conveyor", scale: "Scale" }
const FOOTER_NAME: Record<string, string> = { bobcat: "Bobcat skid steer" }
const FOOTER_RULE: Record<string, string> = { forklift: "OSHA 29 CFR 1910.178(q)(7)" }
const HAS_HOURS = ["bobcat", "forklift", "baler"]

/** The sheets on offer: one per checklist in use, and one per model where the drawings differ. */
export function blankSheets(templates: InspectionTemplate[]): BlankSheet[] {
  const rank = (t: InspectionTemplate) => ["daily", "weekly", "monthly"].indexOf(t.frequency)
  return templates.filter((t) => t.active)
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
    .flatMap((template): BlankSheet[] => {
      const name = inspTemplateName(template)
      const drawings = template.frequency === "daily" ? BLANK_DIAGRAMS[template.asset_type] ?? [] : []
      const sheets = drawings.map((d) => ({ label: d.model ? `${name}, ${d.model}` : name, template, diagram: d }))
      if (!sheets.length) return [{ label: name, template }]
      return drawings.some((d) => d.model) ? [...sheets, { label: `${name}, other models`, template }] : sheets
    })
}

const esc = (s?: string | null) => (s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!))
/** "Horn -  Functional" prints as "Horn — Functional", as on the original sheets. */
const itemText = (s: string) => s.replace(/\s+/g, " ").replace(/\s-\s?/g, " — ").trim()

export function blankSheetHtml(sheet: BlankSheet, allItems: InspectionTemplateItem[], base = ""): string {
  const t = sheet.template
  const kind = KIND[t.asset_type] ?? "Machine"
  const often = t.frequency.charAt(0).toUpperCase() + t.frequency.slice(1)
  const items = allItems.filter((i) => i.template_id === t.id)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.id ?? 0) - (b.id ?? 0))

  // "Forks & Mast" and "Forks and Mast" are one group
  const groups = new Map<string, { name: string; list: InspectionTemplateItem[] }>()
  for (const i of items) {
    const name = (i.category ?? "").trim() || "General"
    const key = name.toLowerCase().replace(/\s+and\s+/g, " & ")
    if (!groups.has(key)) groups.set(key, { name, list: [] })
    groups.get(key)!.list.push(i)
  }

  // Full questions need the whole width; short items sit in two columns, with taller rows when there are few
  const wide = items.some((i) => i.question.length > 70)
  const size = wide ? " wide" : items.length <= 24 ? " roomy" : ""
  const row = (i: InspectionTemplateItem) => `<li><span>${esc(itemText(i.question))}</span><i>P</i><i>F</i><i>N</i></li>`
  const block = (g: { name: string; list: InspectionTemplateItem[] }) => {
    const half = Math.ceil(g.list.length / 2)
    const cols = wide ? [g.list] : [g.list.slice(0, half), g.list.slice(half)]
    return `<section><h3>${esc(g.name)}</h3><div class="cols">${cols.map((c) => `<ul>${c.map(row).join("")}</ul>`).join("")}</div></section>`
  }
  const all = [...groups.values()]
  const running = (g: { name: string }) => /^(gauges|operational)/i.test(g.name)
  const phased = ["bobcat", "forklift"].includes(t.asset_type) && all.some(running) && !all.every(running)
  const checks = phased
    ? `<h2 class="phase">Before start — engine off</h2>${all.filter((g) => !running(g)).map(block).join("")}
       <h2 class="phase">After start — engine running</h2>${all.filter(running).map(block).join("")}`
    : all.map(block).join("")

  const pages = sheet.diagram ? 2 : 1
  const head = (title: string, page: number, what: string) => `<header><h1>${kind} — ${title}</h1><b>${pages > 1 ? `Page ${page} of ${pages} — ` : ""}${what}</b></header>
    <div class="fields">${["Date", "Unit #", "Operator", ...(HAS_HOURS.includes(t.asset_type) ? ["Hour Meter"] : []), "Shift"].map((f) => `<span>${f}:</span>`).join("")}</div>`
  const sign = (a: string, b: string) => `<div class="sign"><span>${a}</span><span>${b}</span></div>`
  const footer = `<footer>${[`${FOOTER_NAME[t.asset_type] ?? kind} ${often} inspection checklist`.toUpperCase(), FOOTER_RULE[t.asset_type]].filter(Boolean).join(" | ")} — TAG OUT &amp; NOTIFY SUPERVISOR IF ANY ITEM FAILS</footer>`

  const damage = sheet.diagram ? `<div class="page">
    ${head(`${often} Inspection Checklist`, 1, "Damage inspection")}
    <h3>Walk around the ${kind === "Bobcat" ? "machine" : kind.toLowerCase()} and mark any damage, dents, cracks or leaks on the diagrams below</h3>
    <h2>Physical damage inspection — mark any damage with ✕</h2>
    <div class="diagram" style="height:${sheet.diagram.height}mm"><img src="${base}/checklists/${sheet.diagram.file}" alt=""></div>
    <p class="caption">All sides — front / rear / left / right</p>
    <h2>Damage notes / location description</h2><div class="box notes"></div>
    <h2>Overall machine condition</h2>
    <div class="cond"><span class="good">GOOD — No defects found</span><span class="fair">FAIR — Minor issues, monitor</span><span class="poor">POOR — Major defects found</span></div>
    ${sign("Operator Signature", "Supervisor Signature")}${footer}</div>` : ""

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(sheet.label)}, blank</title>
  <link href="https://fonts.googleapis.com/css2?family=Baloo+2:wght@700;800&family=Nunito:wght@500;600;700;800&display=swap" rel="stylesheet">
  <style>
    @page { size: A4; margin: 10mm 11mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { margin: 0; font: 500 11px/1.25 Nunito, Arial, sans-serif; color: #1B2126; }
    h1, h2, h3, p, ul { margin: 0; padding: 0; }
    .page { min-height: 276mm; display: flex; flex-direction: column; }
    .page + .page { break-before: page; }
    header { display: flex; align-items: center; justify-content: space-between; gap: 12px; background: #01AFEF; color: #fff; border-radius: 8px; padding: 9px 14px; }
    h1 { font: 800 19px/1.2 'Baloo 2', Nunito, Arial, sans-serif; }
    header b { background: #A1C539; color: #1B2126; border-radius: 99px; padding: 3px 11px; font-size: 10px; font-weight: 800; letter-spacing: .3px; text-transform: uppercase; white-space: nowrap; }
    .fields { display: flex; gap: 14px; margin-top: 5px; padding-bottom: 6px; border-bottom: 1.5px solid #C7D1D4; }
    .fields span { flex: 1; height: 32px; padding-top: 3px; border-bottom: 1px solid #667077; font-weight: 700; font-size: 11.5px; }
    .key { display: flex; gap: 20px; align-items: center; margin: 8px 0 2px; font-weight: 700; color: #667077; }
    .key span { display: flex; gap: 6px; align-items: center; }
    h2 { font: 700 13px/1.2 'Baloo 2', Nunito, Arial, sans-serif; color: #0090C7; text-transform: uppercase; margin: 9px 0 4px; break-after: avoid; }
    h2.phase { font-size: 15px; padding-bottom: 2px; border-bottom: 2px solid #A1C539; margin: 6px 0 5px; }
    h3 { font: 700 12px/1.2 'Baloo 2', Nunito, Arial, sans-serif; letter-spacing: .3px; background: #01AFEF; color: #fff; text-transform: uppercase; border-radius: 4px; padding: 4px 9px 3px; margin-top: 4px; break-after: avoid; }
    .fields + h3 { margin-top: 9px; }
    section { break-inside: avoid; }
    .cols { display: flex; gap: 22px; padding: 1px 0; }
    ul { flex: 1; list-style: none; min-width: 0; }
    li { display: flex; align-items: center; gap: 5px; min-height: 22px; border-bottom: 1px solid #EAF0F1; }
    li span { flex: 1; }
    i { flex: none; width: 18px; height: 18px; display: inline-flex; align-items: center; justify-content: center; border: 1.2px solid #667077; border-radius: 4px; font: 700 9px Nunito, Arial, sans-serif; color: #667077; }
    .wide li { min-height: 44px; font-size: 13px; gap: 8px; }
    .wide li span { padding: 6px 12px 6px 0; }
    .wide li i { width: 24px; height: 24px; font-size: 11px; }
    .roomy li { min-height: 34px; font-size: 12px; }
    .roomy li i { width: 22px; height: 22px; font-size: 10px; }
    .diagram { border: 1.5px dashed #C7D1D4; border-radius: 8px; padding: 8px; display: flex; align-items: center; justify-content: center; }
    .diagram img { max-width: 100%; max-height: 100%; }
    .caption { text-align: center; font-weight: 700; font-size: 10px; color: #667077; text-transform: uppercase; margin-top: 5px; }
    .box { flex: 1; min-height: 42px; border: 1px solid #C7D1D4; border-radius: 8px; }
    .cond { display: flex; gap: 10px; }
    .cond span { flex: 1; text-align: center; border-radius: 99px; padding: 7px; font-weight: 800; }
    .good { background: #EEF5DA; color: #6B8A22; } .fair { background: #DFF4FD; color: #0090C7; } .poor { background: #FFE4E0; color: #A52A26; }
    .sign { display: flex; gap: 22px; margin-top: 38px; break-inside: avoid; }
    .sign span { flex: 1; border-top: 1.5px solid #1B2126; padding-top: 3px; font-weight: 600; }
    footer { margin-top: 8px; text-align: center; font-size: 9px; font-weight: 600; color: #667077; }
  </style></head><body>${damage}
  <div class="page${size}">
    ${head(sheet.diagram ? "Operational Checklist" : `${often} Inspection Checklist`, 2, "Operational checklist")}
    <div class="key"><span><i>P</i> = OK / PASS</span><span><i>F</i> = FAIL / REQUIRES ATTENTION</span><span><i>N</i> = NOT APPLICABLE</span></div>
    ${checks}
    <h2>Comments / defects noted</h2><div class="box"></div>
    ${sign("Operator Signature", "Date &amp; Time")}${footer}
  </div></body></html>`
}

/** Opens the blank sheet in its own window and prints it once its drawing and fonts are in. False if the window was blocked. */
export function printBlankSheet(sheet: BlankSheet, items: InspectionTemplateItem[]): boolean {
  const win = window.open("", "_blank", "width=860,height=900")
  if (!win) return false
  win.document.write(blankSheetHtml(sheet, items, window.location.origin))
  // After the write: writing a document clears any listeners already on its window
  win.addEventListener("load", async () => { await win.document.fonts.ready; win.print() }, { once: true })
  win.document.close()
  win.focus()
  return true
}
