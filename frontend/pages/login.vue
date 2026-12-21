<script setup lang="ts">
definePageMeta({ layout: false, colorMode: "light" })
useHead({ title: "Sign in | Maintenance Manager" })

const route = useRoute()
const { login, isAuthenticated } = useAuth()
const apiBase = useRuntimeConfig().public.apiBase

// Where to go after signing in: the page they were on, if it's a page of this app
const redirect = computed(() => {
  const r = route.query.redirect
  return typeof r === "string" && r.startsWith("/") && !r.startsWith("//") && !r.startsWith("/login") ? r : "/"
})
if (isAuthenticated.value) await navigateTo(redirect.value)

const signedOutIdle = computed(() => route.query.reason === "idle")

const form = ref({ username: "", password: "" })
const loading = ref(false)
const error = ref<string | null>(null)
const showPassword = ref(false)
const capsLock = ref(false)
const onPasswordKey = (e: KeyboardEvent) => { capsLock.value = e.getModifierState?.("CapsLock") ?? false }

// Check the server as the page opens, so a dead connection is known before anyone types a password
const serverDown = ref(false)
const checking = ref(false)
async function checkServer() {
  checking.value = true
  try {
    await $fetch(`${apiBase}/health`, { timeout: 5000 })
    serverDown.value = false
  } catch {
    serverDown.value = true
  } finally { checking.value = false }
}
onMounted(checkServer)

async function submit() {
  error.value = null
  if (!form.value.username.trim() || !form.value.password) {
    error.value = "Enter your username and password."
    return
  }
  loading.value = true
  try {
    await login(form.value.username.trim(), form.value.password)
    await navigateTo(redirect.value)
  } catch (e) {
    const status = (e as { status?: number; statusCode?: number }).status ?? (e as { statusCode?: number }).statusCode
    if (status === 401) error.value = capsLock.value
      ? "That username and password don't match, and caps lock is on. Turn it off and try again."
      : "That username and password don't match. Check caps lock, or ask an admin to set a new password."
    else if (status === 429) error.value = "Too many tries in a row. Wait a minute, then try again."
    else { error.value = null; serverDown.value = true }
    form.value.password = ""
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="flex min-h-screen flex-col bg-panel text-ink lg:flex-row">
    <!-- Phone and tablet: a strip of the bale above the form -->
    <div class="relative h-24 shrink-0 overflow-hidden bg-ground lg:hidden" aria-hidden="true">
      <BaleFace :scale="1.3" :width="900" :height="120" class="absolute inset-0 h-full w-full" />
      <div class="bale-strap absolute inset-x-0 top-10 h-[5px] bg-ink-2" />
    </div>

    <!-- The form -->
    <main class="flex w-full flex-1 flex-col px-6 pb-8 pt-6 sm:px-12 lg:w-[440px] lg:flex-none lg:justify-center lg:px-14 lg:py-10">
      <div class="w-full max-w-sm">
        <p class="font-display text-lg font-semibold lg:hidden">Maintenance Manager</p>
        <h1 class="mt-6 font-display text-[2rem] font-semibold leading-tight lg:mt-0">Sign in</h1>
        <p class="mt-1 text-sm text-ink-2">Use the username your admin gave you.</p>

        <p v-if="signedOutIdle && !serverDown" class="mt-5 rounded-[4px] bg-ground px-3 py-2 text-sm">
          You were signed out after 30 minutes without activity. Sign in to carry on where you were.
        </p>
        <div v-if="serverDown" class="mt-5 rounded-[4px] bg-attn/15 px-3 py-2 text-sm text-attn-ink" role="alert">
          The server isn't answering, so signing in won't work yet. Check this device's network, or try again in a minute.
          <button type="button" class="mt-1 block cursor-pointer text-plan hover:underline disabled:cursor-wait" :disabled="checking" @click="checkServer">
            {{ checking ? "Checking…" : "Check again" }}
          </button>
        </div>

        <form class="mt-6 space-y-4" novalidate @submit.prevent="submit">
          <UFormField label="Username" name="username">
            <UInput
              v-model="form.username" autocomplete="username" autocapitalize="none" :spellcheck="false" size="lg" class="w-full"
              :aria-invalid="!!error" aria-describedby="login-error"
            />
          </UFormField>
          <UFormField label="Password" name="password">
            <UInput
              v-model="form.password" :type="showPassword ? 'text' : 'password'" autocomplete="current-password" size="lg" class="w-full"
              :ui="{ trailing: 'pe-1' }" :aria-invalid="!!error" aria-describedby="login-error login-caps"
              @keydown="onPasswordKey" @keyup="onPasswordKey" @blur="capsLock = false"
            >
              <template #trailing>
                <UButton
                  variant="link" color="neutral" size="sm"
                  :aria-pressed="showPassword" :aria-label="showPassword ? 'Hide password' : 'Show password'"
                  @click="showPassword = !showPassword"
                >{{ showPassword ? "Hide" : "Show" }}</UButton>
              </template>
            </UInput>
            <p id="login-caps" class="mt-1 text-[13px] text-attn-ink" :class="capsLock ? '' : 'sr-only'" aria-live="polite">{{ capsLock ? "Caps lock is on" : "" }}</p>
          </UFormField>

          <p id="login-error" role="alert" :class="error ? 'rounded-[4px] bg-down/10 px-3 py-2 text-sm text-down' : 'sr-only'">{{ error }}</p>

          <UButton type="submit" size="lg" block :loading="loading">{{ loading ? "Signing in…" : "Sign in" }}</UButton>
        </form>

        <p class="mt-6 text-[13px] text-ink-2">Forgotten your password? An admin can set a new one from Users.</p>
      </div>
    </main>

    <!-- Desktop: the face of a bale, with its tag -->
    <div class="relative hidden flex-1 overflow-hidden bg-ground lg:block" aria-hidden="true">
      <BaleFace class="absolute inset-0 h-full w-full" />
      <div class="bale-strap absolute inset-x-0 top-16 h-[7px] bg-ink-2" />
      <div class="bale-strap absolute inset-x-0 bottom-[18%] h-[7px] bg-ink-2" />
      <div class="bale-tag absolute left-1/2 top-[71px] w-64">
        <div class="mx-auto h-10 w-[2px] bg-ink-2" />
        <div class="relative rounded-[3px] rounded-b-md border border-rule bg-panel px-5 pb-4 pt-7">
          <span class="absolute left-1/2 top-2.5 h-2.5 w-2.5 -translate-x-1/2 rounded-full border-2 border-[#8FA3A0] bg-ground" />
          <p class="font-display text-[1.75rem] font-semibold leading-[1.05]">Maintenance Manager</p>
          <p class="mt-2 text-sm leading-snug text-ink/80">Keeps the balers, conveyors and forklifts running at every depot and redemption centre.</p>
          <p class="mt-3 border-t border-dashed border-rule pt-2 text-sm text-ink-2">Putting plastic in its place</p>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* One moment on load: the bale settles (in BaleFace), the straps pull tight, the tag swings into place */
.bale-strap {
  transform-origin: 0 50%;
  animation: strap-pull 0.5s ease-out 1s both;
}
.bale-tag {
  transform: translateX(-50%) rotate(-2.5deg);
  transform-origin: 50% 0;
  animation: tag-swing 0.9s ease-out 1.3s both;
}
@keyframes strap-pull {
  from { transform: scaleX(0); }
  to { transform: scaleX(1); }
}
@keyframes tag-swing {
  0% { transform: translateX(-50%) rotate(-9deg); opacity: 0; }
  40% { opacity: 1; }
  70% { transform: translateX(-50%) rotate(1deg); }
  100% { transform: translateX(-50%) rotate(-2.5deg); }
}
@media (prefers-reduced-motion: reduce) {
  .bale-strap, .bale-tag { animation: none; }
}
</style>
