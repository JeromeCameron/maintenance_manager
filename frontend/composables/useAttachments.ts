import type { Attachment, AttachmentOwner } from "~/types"

/** Photos and files on a work order, issue, machine or invoice. */
export const ATTACHMENT_ACCEPT = "image/jpeg,image/png,image/webp,application/pdf,.doc,.docx,.xls,.xlsx"
export const ATTACHMENT_MAX_MB = 20

const PHOTO_PIXELS = 2000
const PHOTO_BYTES = 1024 * 1024

/** A big photo made smaller before it's sent, to save mobile data and space. Anything else is left as it is. */
export async function shrinkPhoto(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file
  try {
    const photo = await createImageBitmap(file, { imageOrientation: "from-image" })
    const scale = Math.min(1, PHOTO_PIXELS / Math.max(photo.width, photo.height))
    const known = ["image/jpeg", "image/png", "image/webp"].includes(file.type)
    if (known && scale === 1 && file.size <= PHOTO_BYTES) return file
    const canvas = document.createElement("canvas")
    canvas.width = Math.round(photo.width * scale)
    canvas.height = Math.round(photo.height * scale)
    const ctx = canvas.getContext("2d")!
    ctx.fillStyle = "#fff"
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(photo, 0, 0, canvas.width, canvas.height)
    photo.close()
    const small = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85))
    if (!small || (known && small.size >= file.size)) return file
    return new File([small], `${file.name.replace(/\.[^.]*$/, "") || "photo"}.jpg`, { type: "image/jpeg" })
  } catch { return file } // the server says so if it can't be read
}

export function attachmentSize(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export function useAttachments() {
  const { get, post, del } = useApi()
  const { token } = useAuth()
  const base = useRuntimeConfig().public.apiBase

  const list = (owner: AttachmentOwner, id: number | string) =>
    get<Attachment[]>(`/attachments?${owner}=${encodeURIComponent(id)}`)
  const remove = (id: number) => del(`/attachments/${id}`)
  /** Work orders that have an invoice with a file on it. */
  const getInvoicedWorkOrders = () => get<number[]>("/attachments/invoiced-work-orders")

  async function add(owner: AttachmentOwner, id: number | string, file: File) {
    if (file.size > ATTACHMENT_MAX_MB * 1024 * 1024) throw { data: { detail: `${file.name} is bigger than ${ATTACHMENT_MAX_MB} MB.` } }
    const body = new FormData()
    body.append(owner, String(id))
    body.append("file", file, file.name)
    return post<Attachment>("/attachments", body)
  }
  /** The file itself. It needs the sign-in, so it can't be a plain link. */
  const getFile = (id: number) =>
    $fetch<Blob>(`${base}/attachments/${id}/file`, { responseType: "blob", headers: { Authorization: `Bearer ${token.value}` } })

  return { list, add, remove, getFile, getInvoicedWorkOrders }
}
