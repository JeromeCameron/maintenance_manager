<script setup lang="ts">
import type { Attachment, Invoice } from "~/types"

/** The invoices on one work order, each with the files attached to it. */
const props = defineProps<{ invoices: Invoice[]; files: Attachment[]; supplierName: Map<number | undefined, string>; loading: boolean; failed: boolean }>()
const emit = defineEmits<{ open: [id: number]; openFile: [f: Attachment]; retry: [] }>()

const total = computed(() => props.invoices.reduce((s, i) => s + (i.subtotal ?? 0), 0))
const filesOn = (i: Invoice) => props.files.filter((f) => f.invoice_id === i.id)
const line = (i: Invoice) => [
  i.supplier_id ? props.supplierName.get(i.supplier_id) : "No supplier",
  finInvoiceDate(i) ? woShortDate(finInvoiceDate(i), true) : "no date",
  i.po_no ? `PO ${i.po_no}` : null,
].filter(Boolean).join(", ")
</script>

<template>
  <p v-if="failed" class="text-sm" role="alert">Invoices couldn't be loaded. <button type="button" class="cursor-pointer text-plan hover:underline" @click="emit('retry')">Try again</button></p>
  <p v-else-if="loading && !invoices.length" class="text-sm text-ink-2">Loading…</p>
  <p v-else-if="!invoices.length" class="py-8 text-center text-sm text-ink-2">No invoices yet. When one arrives, choose this work order on it and it shows here with its files.</p>
  <template v-else>
    <ul class="text-sm" aria-label="Invoices">
      <li v-for="i in invoices" :key="i.id" class="border-b border-rule py-2">
        <button
          type="button" :aria-label="`Open invoice ${i.invoice_no}`"
          class="flex w-full cursor-pointer items-center gap-3 text-left hover:text-plan focus-visible:outline-2 focus-visible:outline-plan"
          @click="emit('open', i.id!)"
        >
          <span class="min-w-0 flex-1">
            <span class="block truncate font-medium">{{ i.invoice_no }}</span>
            <span class="block text-[13px] text-ink-2">{{ line(i) }}</span>
          </span>
          <span class="shrink-0 tabular-nums">{{ finMoney(i.subtotal) }}</span>
          <UIcon name="i-heroicons-eye" class="h-4 w-4 shrink-0 text-ink-2" />
        </button>
        <div class="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
          <button
            v-for="f in filesOn(i)" :key="f.id" type="button" :aria-label="`Open ${f.file_name}`"
            class="flex min-w-0 max-w-full cursor-pointer items-center gap-1 text-plan hover:underline focus-visible:outline-2 focus-visible:outline-plan"
            @click="emit('openFile', f)"
          >
            <UIcon name="i-heroicons-paper-clip" class="h-3.5 w-3.5 shrink-0" />
            <span class="truncate">{{ f.file_name }}</span>
          </button>
          <span v-if="!filesOn(i).length" class="text-ink-2">No file attached</span>
        </div>
      </li>
    </ul>
    <p class="flex justify-between gap-3 pt-2 text-sm">
      <span class="text-ink-2">Total, before tax</span>
      <span class="font-medium tabular-nums">{{ finMoney(total) }}</span>
    </p>
  </template>
</template>
