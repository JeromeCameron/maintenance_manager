interface AuthUser {
  user_id: number
  username: string
  role: "admin" | "user" | "moderator"
  firstname: string
  lastname: string
  show_your_day?: boolean
}

export const useAuth = () => {
  const config = useRuntimeConfig()
  const apiBase = config.public.apiBase

  const token = useCookie<string | null>("auth_token", {
    maxAge: 60 * 60 * 2, // 2 hours (matches server token expiry)
    sameSite: "strict",
    // httpOnly: true  — requires server-side login handler (Nuxt server route) to work
    // secure: true    — enable once HTTPS is configured on the server
  })

  const user = useState<AuthUser | null>("auth_user", () => null)

  const justSignedIn = useState("your_day_signed_in", () => false) // the first sign-in today, read by useYourDay

  const isAuthenticated = computed(() => !!token.value)
  const isAdmin = computed(() => user.value?.role === "admin")
  const canWrite = computed(() => user.value?.role !== "moderator")
  const isModerator = computed(() => user.value?.role === "moderator")

  async function login(username: string, password: string) {
    const form = new URLSearchParams()
    form.append("username", username)
    form.append("password", password)

    const res = await $fetch<AuthUser & { access_token: string; first_today: boolean }>(
      `${apiBase}/auth/login`,
      {
        method: "POST",
        body: form.toString(),
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
      }
    )

    token.value = res.access_token
    user.value = {
      user_id: res.user_id,
      username: res.username,
      role: res.role,
      firstname: res.firstname,
      lastname: res.lastname,
      show_your_day: res.show_your_day,
    }
    justSignedIn.value = res.first_today
  }

  /** Signs out. reason "idle" tells the sign-in page to say why; the current page is kept to return to. */
  async function logout(reason?: "idle") {
    if (token.value) {
      try {
        await $fetch(`${apiBase}/auth/logout`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token.value}` },
        })
      } catch {
        // best-effort — never block logout on this
      }
    }
    token.value = null
    user.value = null
    const route = useRoute()
    const query: Record<string, string> = {}
    if (reason) query.reason = reason
    if (reason && route.path !== "/login" && route.fullPath !== "/") query.redirect = route.fullPath
    navigateTo({ path: "/login", query })
  }

  // Restore user state from token on app load
  async function restoreSession() {
    if (!token.value || user.value) return
    try {
      const me = await $fetch<AuthUser>(`${apiBase}/users/me`, {
        headers: { Authorization: `Bearer ${token.value}` },
      })
      user.value = {
        user_id: me.user_id ?? (me as any).id,
        username: me.username,
        role: me.role,
        firstname: me.firstname,
        lastname: me.lastname,
        show_your_day: me.show_your_day,
      }
    } catch {
      token.value = null
    }
  }

  return { token, user, isAuthenticated, isAdmin, canWrite, isModerator, login, logout, restoreSession }
}
