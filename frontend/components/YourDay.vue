<script setup lang="ts">
/** The day's summary: my tasks, services due and, for admins, jobs to close. See useYourDay. */
const { user } = useAuth()
const { open, justSignedIn, sections, loading, failed, show, showAfterSignIn } = useYourDay()
onMounted(showAfterSignIn)
watch(justSignedIn, showAfterSignIn)
watch(user, (u) => { if (!u) open.value = false })

const today = woToday().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })
function go(to: string) {
  open.value = false
  navigateTo(to)
}
</script>

<template>
  <UModal v-model:open="open" title="Your day" :description="today" :ui="{ content: 'max-w-xl' }">
    <template #content>
      <div class="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-lg bg-panel text-ink">
        <header class="flex shrink-0 items-start gap-3 border-b border-rule px-5 pb-3 pt-4">
          <div class="min-w-0 flex-1">
            <h2 class="font-display text-[1.375rem] font-semibold leading-tight">Your day, {{ user?.firstname }}</h2>
            <p class="mt-0.5 text-[13px] text-ink-2">{{ today }}</p>
          </div>
          <UButton variant="ghost" color="neutral" size="sm" icon="i-heroicons-x-mark" aria-label="Close" class="shrink-0" @click="open = false" />
        </header>

        <div class="min-h-0 flex-1 overflow-y-auto">
          <p v-if="loading" class="px-5 py-10 text-center text-sm text-ink-2">Loading your day…</p>
          <div v-else-if="failed" class="flex flex-col items-center gap-2 px-5 py-10 text-sm">
            <p>Your day couldn't be loaded.</p>
            <UButton variant="outline" color="neutral" size="sm" @click="show">Try again</UButton>
          </div>
          <p v-else-if="!sections.length" class="px-5 py-10 text-center text-sm text-ink-2">Nothing is due in the next 7 days.</p>
          <section v-for="(s, i) in sections" v-else :key="s.key" :aria-label="s.label" :class="i ? 'border-t border-ink' : ''">
            <h3 class="px-5 pb-1.5 pt-3 text-[13px] text-ink-2">{{ s.label }}, {{ s.rows.length }}</h3>
            <ul>
              <li v-for="r in s.rows.slice(0, YOUR_DAY_ROWS)" :key="r.key" class="border-t border-rule">
                <button
                  type="button"
                  class="flex w-full cursor-pointer items-center gap-3 px-5 py-2 text-left hover:bg-ground/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-plan"
                  @click="go(r.to)"
                >
                  <span class="min-w-0 flex-1">
                    <span class="flex items-center gap-2">
                      <span class="truncate text-[14px]">{{ r.title }}</span>
                      <span v-if="r.isNew" class="shrink-0 rounded-[3px] bg-plan/15 px-1.5 text-[12px] text-plan">New</span>
                    </span>
                    <span v-if="r.detail" class="block truncate text-[13px] text-ink-2">{{ r.detail }}</span>
                  </span>
                  <span class="max-w-[45%] shrink-0 text-right text-[13px]" :class="r.late ? 'text-attn-ink' : 'text-ink-2'">{{ r.when }}</span>
                </button>
              </li>
            </ul>
            <button v-if="s.rows.length > YOUR_DAY_ROWS" type="button" class="block w-full cursor-pointer border-t border-rule px-5 py-2 text-left text-sm text-plan hover:underline" @click="go(s.to)">See all {{ s.rows.length }} {{ s.more }}</button>
          </section>
        </div>

        <footer class="flex shrink-0 justify-end border-t border-rule px-5 py-3">
          <UButton @click="open = false">Done</UButton>
        </footer>
      </div>
    </template>
  </UModal>
</template>
