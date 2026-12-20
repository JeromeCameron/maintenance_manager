<script setup lang="ts">
import type { AssetStatus } from "~/types"
import type { AndonGroup } from "~/types/dashboard"

const props = defineProps<{ groups: AndonGroup[] }>()
const emit = defineEmits<{ openAsset: [id: string] }>()

const statusLabel = assetStatusLabel
const tileClass = assetTileClass
const typeName = assetTypeName

const legend = computed(() => {
  const counts: Record<string, number> = {}
  for (const g of props.groups) for (const a of g.assets) counts[a.status] = (counts[a.status] ?? 0) + 1
  return (["operational", "maintenance", "out_of_service"] as AssetStatus[])
    .map((s) => ({ status: s, label: statusLabel[s], count: counts[s] ?? 0 }))
    .filter((item) => item.count > 0)
})

// Tiles carry a type letter and a number within the site (B2 = baler 2); full id lives in the tooltip.
const tileLabels = computed(() => assetTileLabels(props.groups.map((g) => g.assets)))

const typeOrder = ["B", "F", "K", "C", "S"]
const sortedGroups = computed(() =>
  props.groups.map((g) => ({
    ...g,
    assets: [...g.assets].sort((a, b) => {
      const [la, lb] = [tileLabels.value[a.asset_id], tileLabels.value[b.asset_id]]
      const t = typeOrder.indexOf(la.replace(/\d+$/, "")) - typeOrder.indexOf(lb.replace(/\d+$/, ""))
      return t || la.localeCompare(lb, undefined, { numeric: true })
    }),
  })))

const typesInUse = computed(() => {
  const letters = new Set(Object.values(tileLabels.value).map((l) => l.replace(/\d+$/, "")))
  return [...letters].map((l) => `${l} ${typeName[l] ?? ""}`.trim()).join(", ")
})
</script>

<template>
  <section aria-labelledby="fleet-heading">
    <div class="mb-1 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 id="fleet-heading" class="font-display text-lg font-semibold text-ink">Fleet</h2>
      <p v-if="groups.length" class="flex flex-wrap gap-x-3 text-xs text-ink-2">
        <span v-for="item in legend" :key="item.status" class="flex items-center gap-1">
          <span class="h-2.5 w-2.5 rounded-[2px]" :class="tileClass[item.status].split(' ')[0]" aria-hidden="true" />
          {{ item.count }} {{ item.label.toLowerCase() }}
        </span>
      </p>
    </div>

    <div v-if="groups.length" class="rounded-md bg-panel px-3 py-1">
      <div class="grid grid-cols-1 gap-x-6 md:grid-cols-2 lg:grid-cols-1">
        <div
          v-for="group in sortedGroups"
          :key="group.key"
          class="grid grid-cols-[minmax(0,6.5rem)_1fr] items-center gap-2 border-b border-rule py-1.5 last:border-b-0"
        >
          <span class="truncate text-[13px] text-ink" :title="group.name">{{ group.name }}</span>
          <div class="flex flex-wrap gap-1">
            <button
              v-for="asset in group.assets"
              :key="asset.asset_id"
              type="button"
              @click="emit('openAsset', asset.asset_id)"
              :title="`${asset.asset_id}${asset.alias ? ` (${asset.alias})` : ''}: ${statusLabel[asset.status]}`"
              :aria-label="`${asset.asset_id}, ${statusLabel[asset.status]}`"
              class="flex h-6 min-w-7 cursor-pointer items-center justify-center rounded-[3px] px-1 font-display text-[11px] font-medium transition-transform hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plan"
              :class="tileClass[asset.status]"
            >{{ tileLabels[asset.asset_id] }}</button>
          </div>
        </div>
      </div>
    </div>

    <p v-else class="border-t border-rule py-4 text-sm text-ink-2">
      Add your first asset to see it here.
      <NuxtLink to="/assets" class="text-plan hover:underline">Go to assets</NuxtLink>
    </p>

    <p v-if="groups.length" class="mt-1.5 text-xs text-ink-2">{{ typesInUse }}</p>
  </section>
</template>
