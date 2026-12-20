<script setup lang="ts">
import type { PurchaseOrder } from "~/types"

/** One open or overspent purchase order on the finance page: what it's for, who from, and how much is invoiced. */
defineProps<{
  po: PurchaseOrder
  tile: string
  line: string
  note: { text: string; tone: string }
  pct: number
  over?: boolean
  stale?: string
}>()
defineEmits<{ open: [] }>()
</script>

<template>
  <button
    type="button"
    class="flex w-full cursor-pointer items-start gap-3 px-3 py-2.5 text-left hover:bg-ground/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan"
    @click="$emit('open')"
  >
    <span class="mt-1.5 h-3 w-3 shrink-0 rounded-[2px]" :class="tile" aria-hidden="true" />
    <span class="min-w-0 flex-1">
      <span class="block text-[14px]"><span class="font-medium">{{ po.po_no }}</span> <span class="text-ink-2">{{ (po.description ?? "").split("\n")[0] }}</span></span>
      <span class="block text-[13px] text-ink-2">{{ line }}</span>
      <span v-if="stale" class="block text-[13px] text-attn-ink">{{ stale }}</span>
    </span>
    <span class="mt-2 hidden h-1.5 w-24 shrink-0 overflow-hidden rounded-[2px] bg-rule/70 sm:block" role="img" :aria-label="`${Math.round(pct)}% invoiced`">
      <span class="block h-full" :class="over ? 'bg-down' : 'bg-plan'" :style="{ width: `${pct}%` }" />
    </span>
    <span class="w-28 shrink-0 text-right tabular-nums sm:w-32">
      <span class="block text-[14px]">{{ finMoney(po.subtotal) }}</span>
      <span class="block text-[13px]" :class="note.tone">{{ note.text }}</span>
    </span>
  </button>
</template>
