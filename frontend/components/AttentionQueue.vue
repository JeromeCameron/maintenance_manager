<script setup lang="ts">
import type { AttentionItem, AttentionSeverity } from "~/types/dashboard"

const props = withDefaults(defineProps<{ items: AttentionItem[]; limit?: number }>(), { limit: 8 })
const emit = defineEmits<{ openWorkOrder: [id: number]; openAsset: [id: string] }>()

const showAll = ref(false)
const visible = computed(() => (showAll.value ? props.items : props.items.slice(0, props.limit)))
const hiddenCount = computed(() => props.items.length - props.limit)

const dotClass: Record<AttentionSeverity, string> = {
  down: "bg-down",
  late: "bg-attn",
  urgent: "bg-attn",
  soon: "ring-[1.5px] ring-inset ring-ink-2",
}
const whenClass: Record<AttentionSeverity, string> = {
  down: "text-down",
  late: "text-attn-ink",
  urgent: "text-attn-ink",
  soon: "text-ink-2",
}
</script>

<template>
  <section aria-labelledby="attention-heading">
    <h2 id="attention-heading" class="mb-1 font-display text-lg font-semibold text-ink">
      Needs attention
      <span v-if="items.length" class="font-sans text-sm font-normal text-ink-2">
        {{ items.length > limit && !showAll ? `${limit} of ${items.length}` : items.length }}
      </span>
    </h2>

    <ul v-if="items.length" id="attention-list">
      <li
        v-for="item in visible"
        :key="item.key"
        class="grid grid-cols-[0.5rem_minmax(0,1fr)_auto_1.75rem] items-center gap-3 border-t border-rule py-2 text-sm"
      >
        <span class="h-2 w-2 rounded-full" :class="dotClass[item.severity]" aria-hidden="true" />
        <!-- Asset and description share a line from sm up; stacked on phones -->
        <div class="grid min-w-0 sm:grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)] sm:gap-3">
          <button
            v-if="item.assetId"
            type="button"
            :title="item.assetId"
            class="cursor-pointer truncate text-left font-display font-medium text-ink hover:underline"
            @click="emit('openAsset', item.assetId)"
          >{{ item.assetLabel ?? item.assetId }}</button>
          <span v-else class="text-ink-2">—</span>
          <span class="truncate text-ink-2 sm:text-ink" :title="item.text">{{ item.text }}</span>
        </div>
        <span class="whitespace-nowrap text-right" :class="whenClass[item.severity]">{{ item.when }}</span>
        <UButton
          v-if="item.workOrderId"
          variant="ghost"
          color="neutral"
          size="xs"
          icon="i-heroicons-eye"
          :aria-label="`Open work order ${item.workOrderId}`"
          @click="emit('openWorkOrder', item.workOrderId)"
        />
        <span v-else />
      </li>
    </ul>

    <p v-else class="border-t border-rule py-4 text-sm text-ink-2">
      Nothing is down, late or due in the next 30 days.
    </p>

    <div class="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-rule pt-2 text-sm">
      <button
        v-if="hiddenCount > 0"
        type="button"
        class="text-plan hover:underline"
        aria-controls="attention-list"
        :aria-expanded="showAll"
        @click="showAll = !showAll"
      >{{ showAll ? "Show fewer" : `Show all ${items.length}` }}</button>
      <NuxtLink to="/work-orders" class="text-plan hover:underline">Work orders</NuxtLink>
      <NuxtLink to="/maintenance" class="text-plan hover:underline">PM schedule</NuxtLink>
    </div>
  </section>
</template>
