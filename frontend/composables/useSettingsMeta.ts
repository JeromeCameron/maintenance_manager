import type { Holiday } from "~/types"

/** A field in a small settings record (see SettingModal). */
export interface SettingField {
  key: string
  label: string
  type: "text" | "textarea" | "date" | "number" | "select" | "seg" | "switch"
  options?: { label: string; value: unknown }[]
  required?: boolean
  help?: string
  placeholder?: string
  step?: string
  wide?: boolean
  /** Only editable when adding (keys such as a model number or GL code) */
  fixed?: boolean
  show?: (f: Record<string, unknown>) => boolean
}

export const machineKinds = ["baler", "conveyor", "scale", "forklift", "bobcat"]
export const machineKindLabel: Record<string, string> = { baler: "Baler", conveyor: "Conveyor", scale: "Scale", forklift: "Forklift", bobcat: "Bobcat" }
export const machineKindPlural: Record<string, string> = { baler: "Balers", conveyor: "Conveyors", scale: "Scales", forklift: "Forklifts", bobcat: "Bobcats" }
export const checkFrequencyLabel: Record<string, string> = { daily: "every day", weekly: "every week", monthly: "every month" }

/** Easter Sunday for a year (the Gregorian computus). */
export function easterSunday(y: number): Date {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(y, month - 1, day)
}
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
/** Sunday holidays are taken on the Monday. */
const offSunday = (d: Date) => (d.getDay() === 0 ? addDays(d, 1) : d)

/**
 * Next year's dates for a list of holidays. Easter-based days and Heroes Day are worked out;
 * Labour Day moves off a weekend; other fixed days move from Sunday to Monday. Anything
 * unrecognised keeps its month and day, and is flagged for a check.
 */
export function holidaysForYear(source: Holiday[], year: number): { name: string; holiday_date: string; rule: string; check: boolean }[] {
  const easter = easterSunday(year)
  return source.map((h) => {
    const n = h.name.toLowerCase()
    const md = h.holiday_date.slice(5)
    const same = new Date(year, Number(md.slice(0, 2)) - 1, Number(md.slice(3, 5)))
    let d = same, rule = "Same date", check = false
    if (n.includes("ash wednesday")) { d = addDays(easter, -46); rule = "46 days before Easter" }
    else if (n.includes("good friday")) { d = addDays(easter, -2); rule = "Friday before Easter" }
    else if (n.includes("easter monday")) { d = addDays(easter, 1); rule = "Monday after Easter" }
    else if (n.includes("heroes")) { const oct1 = new Date(year, 9, 1); d = addDays(oct1, ((8 - oct1.getDay()) % 7) + 14); rule = "Third Monday in October" }
    else if (n.includes("labour")) {
      const may23 = new Date(year, 4, 23)
      d = may23.getDay() === 6 ? addDays(may23, 2) : offSunday(may23)
      rule = d.getDate() === 23 ? "May 23" : "May 23, moved to Monday"
    }
    else if (/new year|emancipation|independence|christmas|boxing/.test(n)) {
      d = offSunday(same)
      rule = d === same ? "Same date" : "Falls on Sunday, so Monday"
    }
    else check = true
    return { name: h.name, holiday_date: iso(d), rule, check }
  })
}
