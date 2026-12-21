import type { Asset } from "~/types"

/**
 * The interactive 3D models used for simulation and troubleshooting. Each is a self-contained page in
 * public/3d/. A model belongs to machine models (every machine of that model gets it) and optionally to
 * sites. To add one: put the file in public/3d/ and add a line here.
 */
export interface Model3d {
  id: string
  /** "M30HD baler" */
  title: string
  /** What it lets you do, one sentence */
  about: string
  file: string
  /** Machine model numbers it covers */
  models: string[]
  /** Site (location) ids it covers */
  sites?: number[]
}

export const MODELS_3D: Model3d[] = [
  {
    id: "m30hd-baler", title: "M30HD baler", file: "/3d/m30hd-baler.html", models: ["M30HD"],
    about: "Run the baler, simulate faults and find parts on a 3D model of the M30HD.",
  },
  {
    id: "t60xdrc-baler", title: "T60XDRC baler", file: "/3d/t60xdrc-baler.html", models: ["T60XDRC"],
    about: "Run the baler, simulate faults and find parts on a 3D model of the T60XDRC.",
  },
  {
    id: "sorting-line", title: "Bottle sorting line", file: "/3d/sorting-line.html", models: ["nag_con_1"], sites: [1],
    about: "Start and stop each motor, watch bottles flow from the pit to the baler, and trigger line faults.",
  },
]

export const model3dById = (id?: string | null) => MODELS_3D.find((m) => m.id === id)
export const model3dForModel = (modelNo?: string | null) =>
  modelNo ? MODELS_3D.find((m) => m.models.some((n) => n.toLowerCase() === modelNo.toLowerCase())) : undefined
export const model3dForAsset = (a?: Pick<Asset, "model_no"> | null) => model3dForModel(a?.model_no)
export const model3dForSite = (locationId?: number | null) =>
  locationId == null ? undefined : MODELS_3D.find((m) => m.sites?.includes(locationId))

/** The in-app page for a model, with the machine or site it was opened from */
export function model3dLink(m: Model3d, from?: { asset?: string; site?: number }) {
  const q = from?.asset ? `?asset=${encodeURIComponent(from.asset)}` : from?.site != null ? `?site=${from.site}` : ""
  return `/3d-models/${m.id}${q}`
}
