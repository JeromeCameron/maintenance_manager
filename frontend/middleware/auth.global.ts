export default defineNuxtRouteMiddleware(async (to) => {
  if (to.path === "/login") return

  const { isAuthenticated, restoreSession } = useAuth()

  await restoreSession()

  if (!isAuthenticated.value) {
    // Remember where they were going, so signing in takes them back there
    const back = to.fullPath !== "/" ? to.fullPath : undefined
    return navigateTo({ path: "/login", query: back ? { redirect: back } : {} })
  }
})
