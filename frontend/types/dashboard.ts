import type { Asset } from "./index"

export interface AndonGroup {
  key: string
  name: string
  assets: Asset[]
}

export type AttentionSeverity = "down" | "late" | "urgent" | "soon"

export interface AttentionItem {
  key: string
  severity: AttentionSeverity
  assetId?: string
  /** Alias when the asset has one, otherwise its id. */
  assetLabel?: string
  text: string
  when: string
  workOrderId?: number
}
