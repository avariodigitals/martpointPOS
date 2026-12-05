/* ───────────────────────────  Email helper  ───────────────────────────
 * Outbound email can go through either Resend or Brevo. The active provider
 * is selected in the backend settings (data.email.provider) and falls back to
 * the PROVIDER env variable, then to "resend" by default.
 *
 * Settings are read from the `settings` table (data.email) and fall back to
 * environment variables so you are not locked to Vercel env vars.
 *
 * Emails can be tagged with a `route`. Routes are configured in
 * /admin/settings/email-routes and let you control where form/notification
 * emails are sent without touching code.
 *
 * Every attempt (sent or failed) is persisted to email_logs.
 * If the email log table is not available, the operation still logs to console.
 */

import { supabase, isSupabaseConfigured } from "./supabase"
import { ensureBrandedHtml, type EmailFooterOptions } from "./email-templates"
import { getEmailFooterSettings } from "./settings"

export type EmailProvider = "resend" | "brevo" | "smtp"

/** Standard Reply-To addresses for outbound mail, by department. */
export const REPLY_TO = {
  partners: "MartPoint Partners <partners@martpoint.com.ng>",
  sales: "MartPoint Sales <sales@martpoint.com.ng>",
  support: "MartPoint Support <support@martpoint.com.ng>",
  digitals: "MartPoint Digital <digitals@martpoint.com.ng>",
  creators: "MartPoint Creators <creators@martpoint.com.ng>",
  careers: "MartPoint Careers <careers@martpoint.com.ng>",
  noreply: "MartPoint <no-reply@martpoint.com.ng>",
  /** Founder check-in emails — replies land directly in the founder's inbox. */
  founder: "Ralph at MartPoint <ralph@martpoint.com.ng>",
} as const

export interface EmailAttachment {
  filename: string
  content: string
}

export interface EmailMessage {
  to?: string | string[]
  subject: string
  text: string
  html?: string
  from?: string
  route?: string
  /** False keeps routing/log identity but sends ONLY to explicit recipients. */
  useRouteRecipients?: boolean
  /** Carbon-copy recipients (visible to all recipients). */
  cc?: string | string[]
  /** Blind-carbon-copy recipients (hidden from other recipients). */
  bcc?: string | string[]
  attachments?: EmailAttachment[]
  /** Per-message provider override; defaults to the configured provider. */
  provider?: EmailProvider
  /** Address replies should go to (Reply-To header). */
  replyTo?: string
  /** Extra SMTP/API headers, e.g. List-Unsubscribe for marketing email. */
  headers?: Record<string, string>
  /** Skip the automatic MartPoint branding wrap (rarely needed). */
  skipBranding?: boolean
  /** Additional safe correlation data for the outbound email log. */
  logMetadata?: Record<string, unknown>
}

export interface SmtpSettings {
  host: string
  port: number
  secure: boolean
  user: string
  pass: string
  fromEmail: string
}

export interface ImapSettings {
  host: string
  port: number
  secure: boolean
  user: string
  pass: string
  mailbox: string
}

export interface EmailSettings {
  provider: EmailProvider
  resendApiKey: string
  brevoApiKey: string
  fromEmail: string
  notifyEmail: string
  signature: string
  /** HTML signature (from the rich editor). Takes precedence over `signature`. */
  signatureHtml: string
  profileSignatureHtmlTemplate: string
  smtp: SmtpSettings
  imap: ImapSettings
  routes: Record<string, string>
}

export interface EmailLogInsert {
  from: string
  to: string
  subject: string
  status: "pending" | "sent" | "failed"
  provider: string
  provider_response?: string | null
  error_message?: string | null
  metadata?: Record<string, unknown> | null
  sent_at?: string | null
}

/**
 * Everything needed to replay a failed send from the Email Logs screen.
 * Stored on the log row's `metadata.resend` at send time, because the log is
 * written after the attempt — we cannot decide to keep it only on failure.
 * Attachments are deliberately excluded (see `logBase` in sendEmail).
 */
export interface ResendPayload {
  to: string
  cc: string
  bcc?: string
  subject: string
  text: string
  html: string
  from: string | null
  replyTo: string | null
  route: string | null
  useRouteRecipients?: boolean
  skipBranding: boolean
}

const DEFAULT_ROUTES: Record<string, string> = {
  lead_submission: "sales@martpoint.com.ng",
  estimate_submission: "sales@martpoint.com.ng",
  quote_change_request: "sales@martpoint.com.ng",
  quote_declined: "sales@martpoint.com.ng",
  career_application: "careers@martpoint.com.ng",
  creator_application: "creators@martpoint.com.ng",
  partner_application: "partners@martpoint.com.ng",
  business_growth_application: "sales@martpoint.com.ng",
  partner_quote_request: "sales@martpoint.com.ng",
  partner_lead_registration: "sales@martpoint.com.ng",
  partner_payout_request: "sales@martpoint.com.ng",
  payment_proof_submitted: "sales@martpoint.com.ng",
  partner_compliance_document: "sales@martpoint.com.ng",
  partner_assessment_review: "sales@martpoint.com.ng",
  onboarding_welcome: "",
  onboarding_invoice: "",
  onboarding_access: "",
  marketing: "",
  support_ticket: "support@martpoint.com.ng",
  quotation: "",
  customer_feedback: "support@martpoint.com.ng",
}

let cachedSettings: EmailSettings | null = null
let cachedAt = 0
const CACHE_TTL_MS = 10_000

function toPort(value: unknown, fallback: number): number {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : fallback
}

function loadSmtpSettings(raw: Record<string, unknown>): SmtpSettings {
  return {
    host: String(raw.host || process.env.SMTP_HOST || ""),
    port: toPort(raw.port, toPort(process.env.SMTP_PORT, 465)),
    secure: raw.secure !== undefined ? Boolean(raw.secure) : process.env.SMTP_SECURE !== "false",
    user: String(raw.user || process.env.SMTP_USER || ""),
    pass: String(raw.pass || process.env.SMTP_PASS || ""),
    fromEmail: String(raw.fromEmail || process.env.SMTP_FROM_EMAIL || ""),
  }
}

function loadImapSettings(raw: Record<string, unknown>): ImapSettings {
  return {
    host: String(raw.host || process.env.IMAP_HOST || ""),
    port: toPort(raw.port, toPort(process.env.IMAP_PORT, 993)),
    secure: raw.secure !== undefined ? Boolean(raw.secure) : process.env.IMAP_SECURE !== "false",
    user: String(raw.user || process.env.IMAP_USER || ""),
    pass: String(raw.pass || process.env.IMAP_PASS || ""),
    mailbox: String(raw.mailbox || process.env.IMAP_MAILBOX || "INBOX"),
  }
}

async function loadEmailSettingsFromDb(): Promise<EmailSettings> {
  const empty: EmailSettings = {
    provider: "resend",
    resendApiKey: "",
    brevoApiKey: "",
    fromEmail: "",
    notifyEmail: "",
    signature: "",
    signatureHtml: "",
    profileSignatureHtmlTemplate: "",
    smtp: loadSmtpSettings({}),
    imap: loadImapSettings({}),
    routes: { ...DEFAULT_ROUTES },
  }

  if (!isSupabaseConfigured()) {
    return empty
  }

  try {
    const { data, error } = await supabase
      .from("settings")
      .select("data")
      .eq("id", 1)
      .single()

    if (error || !data) {
      console.error("[email] failed to load email settings:", error?.message)
      return empty
    }

    const settingsData = (data.data as Record<string, unknown> | undefined) || {}
    const email = (settingsData.email as Record<string, unknown> | undefined) || {}
    const routes = (email.routes as Record<string, unknown> | undefined) || {}
    const smtp = (email.smtp as Record<string, unknown> | undefined) || {}
    const imap = (email.imap as Record<string, unknown> | undefined) || {}

    const rawProvider = String(email.provider || process.env.EMAIL_PROVIDER || "resend").toLowerCase()
    const provider: EmailProvider = rawProvider === "brevo" ? "brevo" : "resend"

    return {
      provider,
      resendApiKey: String(email.resendApiKey || ""),
      brevoApiKey: String(email.brevoApiKey || ""),
      fromEmail: String(email.fromEmail || ""),
      notifyEmail: String(email.notifyEmail || ""),
      signature: String(email.signature || ""),
      signatureHtml: String(email.signatureHtml || ""),
      profileSignatureHtmlTemplate: String(email.profileSignatureHtmlTemplate || ""),
      smtp: loadSmtpSettings(smtp),
      imap: loadImapSettings(imap),
      routes: { ...DEFAULT_ROUTES, ...Object.fromEntries(Object.entries(routes).map(([k, v]) => [k, String(v)])) },
    }
  } catch (err) {
    console.error("[email] failed to load email settings:", err)
    return empty
  }
}

/**
 * The replayable copy of a message, stored on the log row so a failure can be
 * retried from the Email Logs screen. Returns null for messages that carried
 * attachments: we do not keep the files, and re-sending an invoice without its
 * PDF would be worse than refusing the retry.
 */
export function buildResendPayload(
  message: EmailMessage,
  toList: string[],
  ccList: string[],
  bccList: string[] = normalizeRecipients(message.bcc),
): ResendPayload | null {
  if (message.attachments?.length) return null
  return {
    to: toList.join(", "),
    cc: ccList.join(", "),
    ...(bccList.length ? { bcc: bccList.join(", ") } : {}),
    subject: message.subject,
    text: message.text || "",
    html: message.html || "",
    from: message.from || null,
    replyTo: message.replyTo || null,
    route: message.route || null,
    useRouteRecipients: message.useRouteRecipients,
    skipBranding: message.skipBranding === true,
  }
}

export async function getEmailSettings(): Promise<EmailSettings> {
  const now = Date.now()
  if (cachedSettings && now - cachedAt < CACHE_TTL_MS) {
    return cachedSettings
  }

  const settings = await loadEmailSettingsFromDb()
  cachedSettings = settings
  cachedAt = now
  return settings
}

export function clearEmailSettingsCache(): void {
  cachedSettings = null
  cachedAt = 0
}

export async function getEmailRoute(route: string): Promise<string[]> {
  const settings = await getEmailSettings()
  // An explicitly cleared route should use Notify Email in sendEmail(), while
  // a missing route still gets the application default.
  const raw = settings.routes[route] ?? DEFAULT_ROUTES[route] ?? ""
  if (!raw) return []
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.includes("@"))
}

export async function writeEmailLog(log: EmailLogInsert): Promise<void> {
  if (!isSupabaseConfigured()) return
  try {
    const { error } = await supabase.from("email_logs").insert(log)
    if (error) {
      console.error("[email] failed to write email log:", error.message)
    }
  } catch (err) {
    console.error("[email] failed to write email log:", err)
  }
}

function normalizeRecipients(value?: string | string[]): string[] {
  if (!value) return []
  const parts = Array.isArray(value) ? value : value.split(/[,;\n]+/)
  return parts
    .map((s) => s.trim())
    .filter((s) => s.includes("@"))
}

export async function sendEmail(message: EmailMessage): Promise<boolean> {
  const settings = await getEmailSettings()

  // "smtp" is only reachable via sendEmailViaSmtp (lib/email-smtp.ts) — this
  // module is also bundled into client components so it must stay free of
  // Node-only imports like nodemailer.
  const provider: EmailProvider =
    message.provider === "brevo" || message.provider === "resend"
      ? message.provider
      : settings.provider === "brevo" ? "brevo" : "resend"

  const from =
    message.from ||
    settings.fromEmail ||
    process.env.RESEND_FROM_EMAIL ||
    "MartPoint <hello@martpoint.com.ng>"

  const routeRecipients = message.route && message.useRouteRecipients !== false ? await getEmailRoute(message.route) : []
  const explicitRecipients = normalizeRecipients(message.to)

  let toList: string[]
  if (explicitRecipients.length === 0) {
    toList = routeRecipients
  } else {
    toList = explicitRecipients
    if (routeRecipients.length > 0) {
      toList = [...new Set([...toList, ...routeRecipients])]
    }
  }

  // If a route was used but produced no recipients, fall back to the general notify email.
  if (toList.length === 0 && message.route && message.useRouteRecipients !== false) {
    const notifyFallback = settings.notifyEmail || process.env.NOTIFY_EMAIL || ""
    if (notifyFallback) {
      toList = normalizeRecipients(notifyFallback)
    }
  }

  const to = toList.join(", ")
  const ccList = normalizeRecipients(message.cc)
  const visibleRecipients = new Set([...toList, ...ccList].map((address) => address.toLowerCase()))
  const bccList = normalizeRecipients(message.bcc).filter((address) => !visibleRecipients.has(address.toLowerCase()))

  // Keep a replayable copy of the message so a failure can be retried from the
  // Email Logs screen (see buildResendPayload for what is deliberately dropped).
  const logBase: EmailLogInsert = {
    from,
    to,
    subject: message.subject,
    status: "pending",
    provider,
    metadata: {
      ...(message.logMetadata || {}),
      html: !!message.html,
      route: message.route || null,
      cc: ccList.length ? ccList.join(", ") : null,
      bcc: bccList.length ? bccList.join(", ") : null,
      attachments: message.attachments?.length || 0,
      resend: buildResendPayload(message, toList, ccList, bccList),
    },
  }

  if (toList.length === 0) {
    console.warn("[email] No recipients for email:", message.subject)
    await writeEmailLog({
      ...logBase,
      status: "failed",
      error_message: "No recipients",
    })
    return false
  }

  // Brand every outgoing email: any HTML fragment (or plain text) that is not
  // already a fully-branded MartPoint document is wrapped in the standard shell.
  // The footer (social links, contact, copyright) is resolved from live admin
  // settings so it always matches the site configuration.
  let branded: EmailMessage = message
  if (!message.skipBranding) {
    let footer: EmailFooterOptions | undefined
    try {
      const f = await getEmailFooterSettings()
      footer = {
        social: f.social,
        contactEmail: f.contactEmail,
        phone: f.phone,
        whatsappNumber: f.whatsappNumber,
        companyName: f.companyName,
        website: f.website,
      }
    } catch {
      footer = undefined
    }
    branded = { ...message, html: ensureBrandedHtml(message.html, { text: message.text, footer }) }
  }

  if (provider === "brevo") {
    return sendViaBrevo(branded, settings, from, toList, ccList, bccList, logBase)
  }

  return sendViaResend(branded, settings, from, toList, ccList, bccList, logBase)
}

/** Parse a "Display Name <email@domain.com>" string into sender parts. */
function parseSender(from: string): { name: string; email: string } {
  const match = from.match(/^\s*(.*?)\s*<([^>]+)>\s*$/)
  if (match) {
    return { name: match[1] || "MartPoint", email: match[2].trim() }
  }
  // Bare email address
  const bare = from.match(/^[^@\s]+@[^@\s]+$/)
  if (bare) {
    return { name: "MartPoint", email: from.trim() }
  }
  return { name: "MartPoint", email: from.trim() }
}

async function sendViaResend(
  message: EmailMessage,
  settings: EmailSettings,
  from: string,
  toList: string[],
  ccList: string[],
  bccList: string[],
  logBase: EmailLogInsert,
): Promise<boolean> {
  const resendKey =
    settings.resendApiKey ||
    process.env.RESEND_API_KEY ||
    ""

  if (!resendKey) {
    console.warn("[email] RESEND_API_KEY not configured; email not sent.")
    await writeEmailLog({
      ...logBase,
      status: "failed",
      error_message: "RESEND_API_KEY not configured in backend or environment",
    })
    return false
  }

  try {
    const body: Record<string, unknown> = {
      from,
      to: toList,
      subject: message.subject,
      text: message.text,
    }
    if (message.html) body.html = message.html
    if (message.replyTo) body.reply_to = message.replyTo
    if (ccList.length) body.cc = ccList
    if (bccList.length) body.bcc = bccList
    if (message.attachments?.length) body.attachments = message.attachments
    if (message.headers) body.headers = message.headers

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    })

    const responseText = await res.text().catch(() => "unknown error")

    if (!res.ok) {
      console.error("[email] Resend error:", res.status, responseText)
      await writeEmailLog({
        ...logBase,
        status: "failed",
        provider_response: responseText,
        error_message: `Resend HTTP ${res.status}`,
      })
      return false
    }

    await writeEmailLog({
      ...logBase,
      status: "sent",
      provider_response: responseText,
      sent_at: new Date().toISOString(),
    })
    return true
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err)
    console.error("[email] send failed:", err)
    await writeEmailLog({
      ...logBase,
      status: "failed",
      error_message: errorMessage,
    })
    return false
  }
}

async function sendViaBrevo(
  message: EmailMessage,
  settings: EmailSettings,
  from: string,
  toList: string[],
  ccList: string[],
  bccList: string[],
  logBase: EmailLogInsert,
): Promise<boolean> {
  const brevoKey =
    settings.brevoApiKey ||
    process.env.BREVO_API_KEY ||
    ""

  if (!brevoKey) {
    console.warn("[email] BREVO_API_KEY not configured; email not sent.")
    await writeEmailLog({
      ...logBase,
      status: "failed",
      error_message: "BREVO_API_KEY not configured in backend or environment",
    })
    return false
  }

  const sender = parseSender(from)

  try {
    const body: Record<string, unknown> = {
      sender: { name: sender.name, email: sender.email },
      to: toList.map((email) => ({ email })),
      subject: message.subject,
      textContent: message.text,
    }
    if (message.html) body.htmlContent = message.html
    if (message.replyTo) {
      const rt = parseSender(message.replyTo)
      body.replyTo = { email: rt.email, name: rt.name }
    }
    if (ccList.length) body.cc = ccList.map((email) => ({ email }))
    if (bccList.length) body.bcc = bccList.map((email) => ({ email }))
    if (message.attachments?.length) {
      body.attachment = message.attachments.map((a) => ({ name: a.filename, content: a.content }))
    }
    if (message.headers) body.headers = message.headers

    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": brevoKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify(body),
    })

    const responseText = await res.text().catch(() => "unknown error")

    if (!res.ok) {
      console.error("[email] Brevo error:", res.status, responseText)
      await writeEmailLog({
        ...logBase,
        status: "failed",
        provider_response: responseText,
        error_message: `Brevo HTTP ${res.status}`,
      })
      return false
    }

    await writeEmailLog({
      ...logBase,
      status: "sent",
      provider_response: responseText,
      sent_at: new Date().toISOString(),
    })
    return true
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err)
    console.error("[email] send failed:", err)
    await writeEmailLog({
      ...logBase,
      status: "failed",
      error_message: errorMessage,
    })
    return false
  }
}

/** True when the admin has configured a mailbox (SMTP) for lead thread sending. */
export function isSmtpConfigured(settings: EmailSettings): boolean {
  return Boolean(settings.smtp.host && settings.smtp.user)
}

export function isImapConfigured(settings: EmailSettings): boolean {
  return Boolean(settings.imap.host && settings.imap.user)
}
