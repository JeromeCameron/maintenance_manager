/** Role words shared by the users page and the person record. "moderator" is the read-only role. */
export const userRoleLabel: Record<string, string> = { admin: "Admin", user: "Staff", moderator: "View only" }
export const userRoleMeans: Record<string, string> = {
  admin: "Can do everything, including deleting records, changing settings and managing people.",
  user: "Can log and update work, but can't delete records or manage people.",
  moderator: "Can look at everything, but can't add or change anything.",
}
