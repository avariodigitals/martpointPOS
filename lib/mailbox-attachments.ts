/** Build a storage-safe filename segment while keeping the original name in message metadata. */
export function mailboxAttachmentStorageName(filename: string): string {
  const safeName = filename
    .normalize("NFKD")
    .replace(/[\\/\0]/g, "_")
    .replace(/[^A-Za-z0-9._-]/g, "_")
    .replace(/_{2,}/g, "_")
    .replace(/^\.+/, "")
    .slice(0, 180)
  return safeName || "attachment"
}
