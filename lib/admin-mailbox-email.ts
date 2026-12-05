import "server-only"

import { appendSignatureToHtml, buildSignatureHtml, htmlToText, normalizeCompanySignatureContacts, textToHtml } from "@/lib/email-html"
import { getProfileSignatureScale, normalizeMartPointSignatureAssets, prepareProfileSignatureHtml } from "@/lib/email-signature"
import { readSettings } from "@/lib/settings"
import { sanitizeSupportHtml } from "@/lib/support-html"
import type { MailboxConfig } from "@/lib/admin-mailbox"

export async function buildMailboxEmailContent(mailbox: Pick<MailboxConfig, "signature_html" | "signature_format">, bodyHtml: string) {
  const safeBodyHtml = sanitizeSupportHtml(bodyHtml)
  const bodyText = htmlToText(safeBodyHtml)
  const storedSignature = normalizeCompanySignatureContacts(normalizeMartPointSignatureAssets(String(mailbox.signature_html || "")))
  const signatureHtml = mailbox.signature_format === "plain" ? textToHtml(storedSignature) : sanitizeSupportHtml(storedSignature)
  const globalSettings = await readSettings()
  const emailSettings = (globalSettings?.email || {}) as Record<string, unknown>
  const scaledSignatureHtml = mailbox.signature_format === "html"
    ? prepareProfileSignatureHtml(signatureHtml, getProfileSignatureScale(emailSettings.profileSignatureScale))
    : signatureHtml
  const signatureText = mailbox.signature_format === "plain" ? storedSignature.trim() : htmlToText(scaledSignatureHtml)
  const signatureBlock = signatureText ? buildSignatureHtml(scaledSignatureHtml, "") : ""

  return {
    html: appendSignatureToHtml(safeBodyHtml, signatureBlock),
    bodyText,
    text: `${bodyText}${signatureText ? `\n\n--\n${signatureText}` : ""}`,
  }
}
