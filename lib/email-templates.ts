/* ───────────────────────────  Email templates  ───────────────────────────
 * Predefined outbound-email copy. Each template has a subject + plain-text
 * body with {{variable}} placeholders. Admins can override any template in
 * /admin/settings/email-templates; overrides are stored in
 * settings.data.email.templates and merged over the defaults at send time.
 */

import { supabase, isSupabaseConfigured } from "./supabase"

export interface EmailTemplate {
  subject: string
  text: string
  /** Optional HTML body; if empty the text body is used. */
  html?: string
}

export interface TemplateDefinition extends EmailTemplate {
  key: string
  label: string
  description: string
  variables: string[]
}

/** Escape user/admin-supplied text before embedding it in an HTML email. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

export type StatusTone = "success" | "info" | "warning" | "danger" | "neutral"

const STATUS_TONE_COLORS: Record<StatusTone, { bg: string; fg: string }> = {
  success: { bg: "#d1fae5", fg: "#065f46" },
  info: { bg: "#dbeafe", fg: "#1e40af" },
  warning: { bg: "#fef3c7", fg: "#92400e" },
  danger: { bg: "#fee2e2", fg: "#991b1b" },
  neutral: { bg: "#e5e7eb", fg: "#374151" },
}

/** Rounded status badge used inside HTML status emails. Label is HTML-escaped. */
export function statusPillHtml(label: string, tone: StatusTone): string {
  const c = STATUS_TONE_COLORS[tone]
  return `<span style="display:inline-block; padding:6px 14px; border-radius:9999px; font-size:13px; font-weight:600; background-color:${c.bg}; color:${c.fg};">${escapeHtml(label)}</span>`
}

/* ───────────────────────────  Branded HTML shell  ───────────────────────────
 * Wraps a body fragment in the standard MartPoint email layout (gradient
 * header with the MartPoint wordmark + logo, white card, grey footer).
 * {{variable}} placeholders inside `body` are substituted at send time.
 *
 * Exported so every email sender (lead outbound, onboarding, quotations,
 * marketing, notifications) renders the same branded shell. When the site base
 * URL is available the header shows the real logo image; otherwise it falls
 * back to the MartPoint wordmark so it always looks intentional.
 */
export interface EmailFooterOptions {
  /** Social profile URLs keyed by network (facebook, instagram, x/twitter, linkedin, youtube, tiktok). */
  social?: Record<string, string | undefined>
  contactEmail?: string
  phone?: string
  whatsappNumber?: string
  companyName?: string
  website?: string
  address?: string
  /** Absolute URL of the footer banner image. Defaults to `<site>/footerbanner.png`. */
  bannerImageUrl?: string
}

/**
 * Social networks shown in the email footer. Rendered as brand-coloured
 * letter-mark "chips" — pure table/CSS markup with no external image, so they
 * render identically in every mail client (Gmail, Outlook, Apple Mail, etc.).
 */
const SOCIAL_META: Record<string, { label: string }> = {
  facebook: { label: "Facebook" },
  instagram: { label: "Instagram" },
  twitter: { label: "X" },
  linkedin: { label: "LinkedIn" },
  youtube: { label: "YouTube" },
  tiktok: { label: "TikTok" },
}

function buildEmailFooter(signoff: string, opts: EmailFooterOptions): { cardFooter: string; banner: string } {
  const year = new Date().getFullYear()
  const company = opts.companyName || "MartPoint"
  const website = (opts.website || "martpoint.com.ng").replace(/^https?:\/\//, "").replace(/\/$/, "")
  const email = (opts.contactEmail || "").trim()
  const phone = (opts.phone || "").trim()

  const social = Object.entries(opts.social || {})
    .filter(([key, url]) => url && (url as string).trim() && SOCIAL_META[key])
    .map(([key, url]) => ({ key, url: (url as string).trim(), ...SOCIAL_META[key] }))

  // Use readable text links instead of letter-mark icon chips. Some mailbox
  // renderers strip their table styling and leave artifacts such as "figXin▶♫".
  const socialRow = social.length
    ? `<p style="font-size:12px; color:#6b7280; margin:0 0 16px; line-height:1.7;">${social.map((item) => `<a href="${escapeHtml(item.url)}" target="_blank" style="color:#0057FF; text-decoration:none;">${escapeHtml(item.label)}</a>`).join(" &nbsp;&middot;&nbsp; ")}</p>`
    : ""

  const contactBits: string[] = []
  if (email) contactBits.push(`<a href="mailto:${escapeHtml(email)}" style="color:#0057FF; text-decoration:none;">${escapeHtml(email)}</a>`)
  if (phone) contactBits.push(`<a href="tel:${escapeHtml(phone.replace(/[^\d+]/g, ""))}" style="color:#0057FF; text-decoration:none;">${escapeHtml(phone)}</a>`)
  const contactRow = contactBits.length
    ? `<p style="font-size:13px; color:#6b7280; margin:0 0 16px; line-height:1.7;">${contactBits.join(' &nbsp;&middot;&nbsp; ')}</p>`
    : ""

  // Must be a <tr>/<td>: a bare <div> between </tr> tags is invalid inside
  // <table>, and browsers/Gmail "foster-parent" it above the whole email.
  const cardFooter = `
              <tr><td align="center" style="padding:0;">
              <div style="padding:32px 40px 28px; background-color:#f9fafb; text-align:center; border-top:1px solid #e5e7eb;">
                <p style="font-size:13px; color:#6b7280; margin:0 0 8px; line-height:1.6;">Best regards,<br/><strong style="color:#111827; font-size:14px;">${escapeHtml(signoff)}</strong></p>
                <p style="font-size:12px; color:#6b7280; margin:0 0 28px; line-height:1.6;">MartPoint &mdash; the operating system for growing African businesses.<br/>Point of sale, inventory and accounting, all in one place.</p>
                ${socialRow}
                ${contactRow}
                <div style="border-top:1px solid #e5e7eb; margin-top:8px; padding-top:18px;">
                  <p style="font-size:12px; color:#9ca3af; margin:0 0 4px; line-height:1.6;">&copy; ${year} ${escapeHtml(company)}. All rights reserved.</p>
                  <p style="font-size:12px; color:#9ca3af; margin:0; line-height:1.6;">
                    <a href="https://${escapeHtml(website)}" style="color:#9ca3af; text-decoration:underline;">${escapeHtml(website)}</a>
                    &nbsp;&middot;&nbsp; Built in Africa for African businesses.
                  </p>
                </div>
              </div>
              </td></tr>`

  // Brand banner strip *after* (below) the card. Prefers the hosted MartPoint
  // banner image (`/footerbanner.png`); falls back to a styled blue bar with a
  // headline + CTA if the image is not configured. Centred within the column.
  const bannerImage =
    (opts.bannerImageUrl ?? `${(process.env.NEXT_PUBLIC_BASE_URL || "https://martpoint.com.ng").replace(/\/$/, "")}/footerbanner.png`).trim()
  const banner = bannerImage
    ? `
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" align="center" style="max-width:600px; width:100%; margin:20px auto 0;">
          <tr>
            <td align="center" style="text-align:center;">
              <a href="https://${escapeHtml(website)}" target="_blank" style="text-decoration:none; display:inline-block;">
                <img src="${escapeHtml(bannerImage)}" alt="MartPoint — ${escapeHtml(company)}" width="600" style="display:block; width:100%; max-width:600px; height:auto; margin:0 auto; border:0; border-radius:12px; outline:none; text-decoration:none;" />
              </a>
            </td>
          </tr>
        </table>`
    : `
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" align="center" style="max-width:600px; width:100%; margin:20px auto 0;">
          <tr>
            <td style="background-color:#0047CC; background-image:linear-gradient(135deg, #0057FF 0%, #003BB3 100%); border-radius:12px; padding:22px 32px; text-align:center;">
              <p style="color:#ffffff; font-size:15px; font-weight:700; margin:0 0 4px; letter-spacing:-0.2px;">${escapeHtml(company)} &mdash; The operating system for African retail</p>
              <p style="color:#DCE8FF; font-size:12px; margin:0 0 14px; line-height:1.6;">Sell smarter, manage stock, and delight your customers &mdash; all in one place.</p>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center">
                <tr>
                  <td style="border-radius:8px; background-color:#ffffff;">
                    <a href="https://${escapeHtml(website)}" target="_blank" style="display:inline-block; padding:10px 24px; font-size:13px; font-weight:600; color:#0057FF; text-decoration:none; border-radius:8px;">Visit ${escapeHtml(website)}</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>`

  return { cardFooter, banner }
}

/**
 * Default footer content for every branded email. Social profile URLs and
 * general company details can be customized with env vars.
 * The public footer phone is fixed to the approved company number, and the
 * public WhatsApp link is intentionally omitted.
 *   EMAIL_SOCIAL_FACEBOOK / INSTAGRAM / X / LINKEDIN / YOUTUBE / TIKTOK
 *   EMAIL_CONTACT_EMAIL / EMAIL_WEBSITE / EMAIL_COMPANY_ADDRESS
 * Falls back to the known MartPoint profiles when unset.
 */
export function defaultEmailFooter(): EmailFooterOptions {
  const env = (k: string, fallback = "") => (process.env[k] || fallback).trim()
  const website = env("EMAIL_WEBSITE", "https://martpoint.com.ng")
  return {
    social: {
      facebook: env("EMAIL_SOCIAL_FACEBOOK", "https://facebook.com/usemartpoint"),
      instagram: env("EMAIL_SOCIAL_INSTAGRAM", "https://instagram.com/usemartpoint"),
      twitter: env("EMAIL_SOCIAL_X", "https://x.com/usemartpoint"),
      linkedin: env("EMAIL_SOCIAL_LINKEDIN", "https://www.linkedin.com/company/usemartpoint"),
      youtube: env("EMAIL_SOCIAL_YOUTUBE", "https://www.youtube.com/@usemartpoint"),
      tiktok: env("EMAIL_SOCIAL_TIKTOK", "https://www.tiktok.com/@usemartpoint"),
    },
    contactEmail: env("EMAIL_CONTACT_EMAIL", "sales@martpoint.com.ng"),
    phone: "+2342017001229",
    whatsappNumber: "",
    companyName: env("EMAIL_COMPANY_NAME", "MartPoint Solutions"),
    website,
    address: env("EMAIL_COMPANY_ADDRESS"),
  }
}

export function brandedEmailHtml(
  body: string,
  opts: {
    eyebrow?: string
    title?: string
    signoff?: string
    logoUrl?: string
    logoWhiteUrl?: string | null
    preheader?: string
    footer?: EmailFooterOptions
  } = {}
): string {
  const eyebrow = opts.eyebrow === undefined ? "MartPoint" : opts.eyebrow
  const title = opts.title || "MartPoint"
  const signoff = opts.signoff || "MartPoint Team"
  const preheader = opts.preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${escapeHtml(opts.preheader)}${"&zwnj;&nbsp;".repeat(20)}</div>`
    : ""

  // The header sits on a dark blue gradient, so it needs a WHITE (or
  // white-on-transparent) logo — a coloured logo looks broken here. We use the
  // white logo asset when available; otherwise we fall back to a crisp white
  // "MartPoint" wordmark, which always looks right.
  // `logoWhiteUrl: null` explicitly falls back to the wordmark; a string (or
  // the configured default) renders the white logo image.
  const whiteLogo = opts.logoWhiteUrl === null ? "" : (opts.logoWhiteUrl ?? getEmailWhiteLogoUrl() ?? "").trim()
  const headerMark = whiteLogo
    ? `<img src="${whiteLogo}" alt="MartPoint" width="126" height="36" style="width:126px; height:36px; display:inline-block; margin:0 auto; border:0; outline:none; text-decoration:none;" />`
    : `<div style="color:#ffffff; font-size:26px; font-weight:700; letter-spacing:-0.5px; line-height:1;">MartPoint</div>`

  const { cardFooter, banner } = buildEmailFooter(signoff, opts.footer || defaultEmailFooter())

  return `${preheader}<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light" />
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0; padding:0; background-color:#f5f6f7; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color:#111827; -webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f5f6f7; padding:40px 0;">
    <tr>
      <td align="center" style="padding:0 12px;">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="background-color:#ffffff; border-radius:12px; overflow:hidden; box-shadow:0 4px 24px rgba(0,0,0,0.06); max-width:600px; width:100%;">
          <tr>
            <td style="padding:40px 40px 28px; text-align:center; background-color:#0057FF; background-image:linear-gradient(135deg, #0057FF 0%, #003BB3 100%);">
              ${headerMark}
              ${eyebrow ? `<div style="color:#E0EAFF; font-size:12px; text-transform:uppercase; letter-spacing:2px; margin-top:12px;">${escapeHtml(eyebrow)}</div>` : ""}
            </td>
          </tr>
          <tr>
            <td style="padding:40px 40px 48px;">
${body}
            </td>
          </tr>
          ${cardFooter}
        </table>
        ${banner}
      </td>
    </tr>
  </table>
</body>
</html>`
}

/** Personal correspondence: plain white canvas; the caller supplies any
 * sender signature as part of the body. Do not append the company marketing
 * footer here, since that duplicates the personal profile signature. */
export function normalEmailHtml(body: string, opts: { title?: string } = {}): string {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${escapeHtml(opts.title || "Message from MartPoint")}</title>
<style>p{margin:0 0 12px}a{color:#0057ff}img{max-width:100%;height:auto}blockquote{margin:12px 0;padding-left:16px;border-left:2px solid #ddd}h2{font-size:20px}h3{font-size:17px}</style></head>
<body data-martpoint-layout="normal" style="margin:0;padding:16px;background-color:#ffffff;color:#111827;font:14px/1.6 Arial,Helvetica,sans-serif;text-align:left;">
<div style="max-width:720px;">${body}</div></body></html>`
}

/** Absolute URL of the white logo used on branded email headers. */
export function getEmailWhiteLogoUrl(): string | undefined {
  const configured = (process.env.EMAIL_LOGO_WHITE_URL || "").trim()
  if (configured) return configured
  return `${(process.env.NEXT_PUBLIC_BASE_URL || "https://martpoint.com.ng").replace(/\/$/, "")}/logo-white.png`
}

/**
 * Guarantee an outbound HTML email renders inside the branded MartPoint shell.
 * - Full documents (a real <!DOCTYPE/ <html>) are assumed to be already
 *   branded and pass through untouched — except legacy hand-rolled shells that
 *   lack the MartPoint header, which we re-wrap.
 * - Fragments and plain text are wrapped in the branded shell so no email can
 *   ever go out looking unbranded.
 */
export function ensureBrandedHtml(
  html: string | undefined,
  opts: { eyebrow?: string; title?: string; signoff?: string; text?: string; logoWhiteUrl?: string | null; footer?: EmailFooterOptions } = {}
): string {
  const isFullDoc = /<!DOCTYPE|<html[\s>]/i.test(html || "")
  // A branded email always contains the MartPoint gradient header (with or
  // without the white logo image) and the branded footer tagline.
  const alreadyBranded =
    /data-martpoint-layout="normal"/i.test(html || "") ||
    /linear-gradient\(135deg,\s*#0057FF/i.test(html || "") ||
    /MartPoint &middot; martpoint\.com\.ng/i.test(html || "")

  if (html && isFullDoc && alreadyBranded) return html

  // Unwrap a full doc's <body> contents so we can re-house it in the branded shell.
  let inner = html || ""
  if (isFullDoc) {
    const bodyMatch = inner.match(/<body[^>]*>([\s\S]*?)<\/body>/i)
    inner = bodyMatch ? bodyMatch[1] : inner.replace(/<!DOCTYPE[^>]*>/i, "").replace(/<\/?html[^>]*>/gi, "").replace(/<head[\s\S]*?<\/head>/i, "")
  } else if (!inner) {
    inner = escapeHtml(opts.text || "").replace(/\n/g, "<br/>")
  }

  return brandedEmailHtml(inner.trim(), opts)
}

/**
 * Branded shell for the founder check-in emails: the same shell as every
 * MartPoint email, plus a "greeting-card" header — blue watercolor florals
 * with the client's own business name on the card — and the {{signatureBlock}}
 * (founder's handwritten signature image, empty when not configured) before
 * the sign-off. cardScript is the handwritten word on the card
 * ("Thank you", "30 days", …).
 */
function founderCheckinEmailHtml(
  body: string,
  opts: { eyebrow?: string; title?: string; signoff?: string; cardScript?: string } = {}
): string {
  const base = (process.env.NEXT_PUBLIC_BASE_URL || "https://martpoint.com.ng").replace(/\/$/, "")
  const card = `<div style="border:1px solid #dbe6ff;border-radius:12px;background-color:#fbfcff;text-align:center;padding:22px 20px 0;margin:0 0 26px;overflow:hidden;">
  <div style="font-size:11px;text-transform:uppercase;letter-spacing:2px;color:#5b7bd6;margin:0;">A personal note from the founder</div>
  <div style="font-size:23px;font-weight:700;color:#101828;letter-spacing:-0.2px;line-height:1.3;margin:8px 0 0;">{{businessName}}</div>
  <div style="font-family:'Snell Roundhand','Brush Script MT','Segoe Script',cursive;font-style:italic;font-size:64px;line-height:1.15;color:#3f5fa5;margin:4px 0 0;">${escapeHtml(opts.cardScript || "With gratitude")}</div>
  <img src="${base}/emails/founder-card-flowers.png" alt="" width="520" style="display:block;width:calc(100% + 40px);max-width:none;height:auto;margin:8px -20px 0;" />
</div>`
  const signature = `<div style="margin-top:28px;">{{signatureBlock}}</div>`
  // The blue header keeps only the logo — the card already says
  // "A personal note from the founder", so don't repeat it above.
  return brandedEmailHtml(`${card}${body}${signature}`, { ...opts, eyebrow: "" })
}

export const EMAIL_TEMPLATES: TemplateDefinition[] = [
  {
    key: "partner_application_received",
    label: "Application Received (applicant)",
    description: "Sent to the applicant right after they submit a partner application.",
    variables: ["fullName", "reference", "statusUrl"],
    subject: "MartPoint Partner Application Received — {{reference}}",
    text: `Hi {{fullName}},

Thank you for applying to become a MartPoint partner. Your application has been received.

Application Reference: {{reference}}

You can check your application status anytime at:
{{statusUrl}}

You will need your application reference and the email used to apply.

Best regards,
MartPoint Partner Team`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                Thank you for applying to become a MartPoint partner. Your application has been received and is now being reviewed by our team.
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f9fafb; border-radius:8px; margin:0 0 24px;">
                <tr>
                  <td style="padding:16px;">
                    <p style="font-size:14px; color:#6b7280; margin:0 0 4px;">Application reference</p>
                    <p style="font-size:17px; font-weight:700; color:#111827; margin:0; letter-spacing:0.5px;">{{reference}}</p>
                  </td>
                </tr>
              </table>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 24px;">
                <tr>
                  <td style="border-radius:8px; background-color:#0057FF; text-align:center;">
                    <a href="{{statusUrl}}" target="_blank" style="display:inline-block; padding:14px 32px; font-size:15px; font-weight:600; color:#ffffff; text-decoration:none; border-radius:8px;">Track Your Application</a>
                  </td>
                </tr>
              </table>
              <p style="font-size:13px; line-height:1.5; margin:0 0 16px; color:#6b7280; word-break:break-all;">
                Or copy and paste this link into your browser:<br />
                <a href="{{statusUrl}}" style="color:#0057FF; text-decoration:underline;">{{statusUrl}}</a>
              </p>
              <p style="font-size:13px; line-height:1.5; margin:0; color:#6b7280;">
                You will need your application reference and the email used to apply.
              </p>`,
      { title: "Application received" }
    ),
  },
  {
    key: "partner_application_admin",
    label: "Application Received (internal copy)",
    description: "Notification to the team when a new partner application arrives.",
    variables: ["fullName", "reference", "email"],
    subject: "New Partner Application — {{reference}}",
    text: `A new partner application was submitted.

Reference: {{reference}}
Applicant: {{fullName}}
Email: {{email}}

Review it in the Control Centre.`,
  },
  {
    key: "application_status_change",
    label: "Application Status Update",
    description: "Sent to the applicant whenever the application status changes.",
    variables: ["fullName", "reference", "statusLabel", "statusPill", "previousLabel", "previousLabelBlock", "previousLabelHtmlBlock", "message", "messageBlock", "messageHtmlBlock", "statusUrl"],
    subject: "MartPoint Partner Application Update — {{reference}}",
    text: `Hi {{fullName}},

Your MartPoint partner application (Reference: {{reference}}) has been updated.

Current status: {{statusLabel}}{{previousLabelBlock}}{{messageBlock}}

You can view the latest status and any required actions at:
{{statusUrl}}

Best regards,
MartPoint Partner Team`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                Your MartPoint partner application <strong>{{reference}}</strong> has been updated.
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f9fafb; border-radius:8px; margin:0 0 24px;">
                <tr>
                  <td style="padding:20px;">
                    <p style="font-size:12px; text-transform:uppercase; letter-spacing:1px; color:#6b7280; margin:0 0 10px;">Current status</p>
                    {{statusPill}}
                    {{previousLabelHtmlBlock}}
                  </td>
                </tr>
              </table>
              {{messageHtmlBlock}}
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 24px;">
                <tr>
                  <td style="border-radius:8px; background-color:#0057FF; text-align:center;">
                    <a href="{{statusUrl}}" target="_blank" style="display:inline-block; padding:14px 32px; font-size:15px; font-weight:600; color:#ffffff; text-decoration:none; border-radius:8px;">View Application Status</a>
                  </td>
                </tr>
              </table>
              <p style="font-size:13px; line-height:1.5; margin:0; color:#6b7280; word-break:break-all;">
                Or copy and paste this link into your browser:<br />
                <a href="{{statusUrl}}" style="color:#0057FF; text-decoration:underline;">{{statusUrl}}</a>
              </p>`,
      { title: "Application status update" }
    ),
  },
  {
    key: "compliance_doc_request",
    label: "Compliance Document Request",
    description: "One-time upload link emailed when admin requests a compliance document.",
    variables: ["fullName", "reference", "docType", "uploadUrl"],
    subject: "Action required: submit your {{docType}} for MartPoint partner application {{reference}}",
    text: `Hi {{fullName}},

Thank you for your interest in partnering with MartPoint. Before we can proceed, please submit the following compliance document:

Document: {{docType}}
Application reference: {{reference}}

Upload here (one-time link, expires in 7 days):
{{uploadUrl}}

Once submitted, this link will become invalid. If you need to submit a revised document, the MartPoint team will send you a new link.

Best regards,
MartPoint Partner Team`,
    html: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Submit your {{docType}}</title>
</head>
<body style="margin:0; padding:0; background-color:#f5f6f7; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color:#111827;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f5f6f7; padding:40px 0;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="background-color:#ffffff; border-radius:12px; overflow:hidden; box-shadow:0 4px 24px rgba(0,0,0,0.06); max-width:600px; width:100%;">
          <tr>
            <td style="padding:48px 40px 32px; text-align:center; background:linear-gradient(135deg, #0057FF 0%, #003BB3 100%);">
              <div style="color:#ffffff; font-size:24px; font-weight:700; letter-spacing:-0.5px;">MartPoint</div>
              <div style="color:#E0EAFF; font-size:12px; text-transform:uppercase; letter-spacing:2px; margin-top:6px;">Partner Programme</div>
            </td>
          </tr>
          <tr>
            <td style="padding:40px;">
              <p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                Thank you for your interest in partnering with MartPoint. Before we can proceed, please submit the following compliance document.
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f9fafb; border-radius:8px; margin:0 0 24px;">
                <tr>
                  <td style="padding:16px;">
                    <p style="font-size:14px; color:#6b7280; margin:0 0 4px;">Document requested</p>
                    <p style="font-size:15px; font-weight:600; color:#111827; margin:0;">{{docType}}</p>
                    <p style="font-size:14px; color:#6b7280; margin:12px 0 4px;">Application reference</p>
                    <p style="font-size:15px; font-weight:600; color:#111827; margin:0;">{{reference}}</p>
                  </td>
                </tr>
              </table>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 32px;">
                <tr>
                  <td style="border-radius:8px; background-color:#0057FF; text-align:center;">
                    <a href="{{uploadUrl}}" target="_blank" style="display:inline-block; padding:14px 32px; font-size:15px; font-weight:600; color:#ffffff; text-decoration:none; border-radius:8px;">Upload {{docType}}</a>
                  </td>
                </tr>
              </table>
              <p style="font-size:13px; line-height:1.5; margin:0 0 24px; color:#6b7280; word-break:break-all;">
                Or copy and paste this one-time link into your browser (expires in 7 days):<br />
                <a href="{{uploadUrl}}" style="color:#0057FF; text-decoration:underline;">{{uploadUrl}}</a>
              </p>
              <p style="font-size:13px; line-height:1.5; margin:0; color:#6b7280;">
                Once submitted, this link will become invalid. If you need to submit a revised document, the MartPoint team will send you a new link.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 40px; background-color:#f9fafb; text-align:center; border-top:1px solid #e5e7eb;">
              <p style="font-size:12px; color:#6b7280; margin:0;">Best regards,<br/><strong>MartPoint Partner Team</strong></p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`,
  },
  {
    key: "compliance_docs_request",
    label: "Compliance Documents Request",
    description: "One branded email with all upload links when admin requests compliance documents.",
    variables: ["fullName", "reference", "documentsTextBlock", "documentsBlock"],
    subject: "Action required: submit your compliance documents for MartPoint partner application {{reference}}",
    text: `Hi {{fullName}},

Thank you for your interest in partnering with MartPoint. Before we can proceed, please submit the following compliance documents:

{{documentsTextBlock}}

Application reference: {{reference}}

Each link is one-time and expires in 7 days. Once a document is submitted, that link will become invalid.

Best regards,
MartPoint Partner Team`,
    html: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Submit your compliance documents</title>
</head>
<body style="margin:0; padding:0; background-color:#f5f6f7; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color:#111827;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f5f6f7; padding:40px 0;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="background-color:#ffffff; border-radius:12px; overflow:hidden; box-shadow:0 4px 24px rgba(0,0,0,0.06); max-width:600px; width:100%;">
          <tr>
            <td style="padding:48px 40px 32px; text-align:center; background:linear-gradient(135deg, #0057FF 0%, #003BB3 100%);">
              <div style="color:#ffffff; font-size:24px; font-weight:700; letter-spacing:-0.5px;">MartPoint</div>
              <div style="color:#E0EAFF; font-size:12px; text-transform:uppercase; letter-spacing:2px; margin-top:6px;">Partner Programme</div>
            </td>
          </tr>
          <tr>
            <td style="padding:40px;">
              <p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                Thank you for your interest in partnering with MartPoint. Before we can proceed, please submit the following compliance documents.
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f9fafb; border-radius:8px; margin:0 0 24px;">
                <tr>
                  <td style="padding:16px;">
                    <p style="font-size:14px; color:#6b7280; margin:0 0 4px;">Application reference</p>
                    <p style="font-size:15px; font-weight:600; color:#111827; margin:0;">{{reference}}</p>
                  </td>
                </tr>
              </table>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                {{documentsBlock}}
              </table>
              <p style="font-size:13px; line-height:1.5; margin:0; color:#6b7280;">
                Each button above is a one-time link and expires in 7 days. Once a document is submitted, that link becomes invalid.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 40px; background-color:#f9fafb; text-align:center; border-top:1px solid #e5e7eb;">
              <p style="font-size:12px; color:#6b7280; margin:0;">Best regards,<br/><strong>MartPoint Partner Team</strong></p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`,
  },
  {
    key: "compliance_doc_reminder",
    label: "Compliance Document Reminder",
    description: "New one-time upload link when admin resends a document request.",
    variables: ["fullName", "reference", "docType", "uploadUrl"],
    subject: "Reminder: submit your {{docType}} for MartPoint partner application {{reference}}",
    text: `Hi {{fullName}},

Please submit the following document using this one-time upload link:

Document: {{docType}}
Upload link (expires in 7 days):
{{uploadUrl}}

Best regards,
MartPoint Partner Team`,
    html: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Reminder: submit your {{docType}}</title>
</head>
<body style="margin:0; padding:0; background-color:#f5f6f7; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color:#111827;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f5f6f7; padding:40px 0;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="background-color:#ffffff; border-radius:12px; overflow:hidden; box-shadow:0 4px 24px rgba(0,0,0,0.06); max-width:600px; width:100%;">
          <tr>
            <td style="padding:48px 40px 32px; text-align:center; background:linear-gradient(135deg, #0057FF 0%, #003BB3 100%);">
              <div style="color:#ffffff; font-size:24px; font-weight:700; letter-spacing:-0.5px;">MartPoint</div>
              <div style="color:#E0EAFF; font-size:12px; text-transform:uppercase; letter-spacing:2px; margin-top:6px;">Partner Programme</div>
            </td>
          </tr>
          <tr>
            <td style="padding:40px;">
              <p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                Please submit the following document using this one-time upload link.
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f9fafb; border-radius:8px; margin:0 0 24px;">
                <tr>
                  <td style="padding:16px;">
                    <p style="font-size:14px; color:#6b7280; margin:0 0 4px;">Document</p>
                    <p style="font-size:15px; font-weight:600; color:#111827; margin:0;">{{docType}}</p>
                    <p style="font-size:14px; color:#6b7280; margin:12px 0 4px;">Application reference</p>
                    <p style="font-size:15px; font-weight:600; color:#111827; margin:0;">{{reference}}</p>
                  </td>
                </tr>
              </table>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 32px;">
                <tr>
                  <td style="border-radius:8px; background-color:#0057FF; text-align:center;">
                    <a href="{{uploadUrl}}" target="_blank" style="display:inline-block; padding:14px 32px; font-size:15px; font-weight:600; color:#ffffff; text-decoration:none; border-radius:8px;">Upload {{docType}}</a>
                  </td>
                </tr>
              </table>
              <p style="font-size:13px; line-height:1.5; margin:0; color:#6b7280; word-break:break-all;">
                Or copy and paste this link (expires in 7 days):<br />
                <a href="{{uploadUrl}}" style="color:#0057FF; text-decoration:underline;">{{uploadUrl}}</a>
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 40px; background-color:#f9fafb; text-align:center; border-top:1px solid #e5e7eb;">
              <p style="font-size:12px; color:#6b7280; margin:0;">Best regards,<br/><strong>MartPoint Partner Team</strong></p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`,
  },
  {
    key: "compliance_doc_submitted",
    label: "Compliance Document Submitted",
    description: "Sent to the applicant after they successfully submit a compliance document.",
    variables: ["fullName", "reference", "docType"],
    subject: "MartPoint received your {{docType}} for application {{reference}}",
    text: `Hi {{fullName}},

We have received your {{docType}} for application {{reference}}.

Our team will review it and get back to you if anything else is needed.

Best regards,
MartPoint Partner Team`,
    html: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Document received</title>
</head>
<body style="margin:0; padding:0; background-color:#f5f6f7; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color:#111827;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f5f6f7; padding:40px 0;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="background-color:#ffffff; border-radius:12px; overflow:hidden; box-shadow:0 4px 24px rgba(0,0,0,0.06); max-width:600px; width:100%;">
          <tr>
            <td style="padding:48px 40px 32px; text-align:center; background:linear-gradient(135deg, #0057FF 0%, #003BB3 100%);">
              <div style="color:#ffffff; font-size:24px; font-weight:700; letter-spacing:-0.5px;">MartPoint</div>
              <div style="color:#E0EAFF; font-size:12px; text-transform:uppercase; letter-spacing:2px; margin-top:6px;">Partner Programme</div>
            </td>
          </tr>
          <tr>
            <td style="padding:40px;">
              <p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                We have received your <strong>{{docType}}</strong> for application <strong>{{reference}}</strong>.
              </p>
              <p style="font-size:15px; line-height:1.6; margin:0; color:#374151;">
                Our team will review it and contact you if anything else is needed.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 40px; background-color:#f9fafb; text-align:center; border-top:1px solid #e5e7eb;">
              <p style="font-size:12px; color:#6b7280; margin:0;">Best regards,<br/><strong>MartPoint Partner Team</strong></p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`,
  },
  {
    key: "compliance_doc_status_update",
    label: "Compliance Document Status Update",
    description: "Sent to the applicant when an admin reviews a compliance document.",
    variables: ["fullName", "reference", "docType", "statusLabel", "notesTextBlock", "notesHtmlBlock"],
    subject: "Update on your {{docType}} for MartPoint partner application {{reference}}",
    text: `Hi {{fullName}},

Your {{docType}} for application {{reference}} has been updated.

Status: {{statusLabel}}{{notesTextBlock}}

Best regards,
MartPoint Partner Team`,
    html: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Document status update</title>
</head>
<body style="margin:0; padding:0; background-color:#f5f6f7; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color:#111827;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f5f6f7; padding:40px 0;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="background-color:#ffffff; border-radius:12px; overflow:hidden; box-shadow:0 4px 24px rgba(0,0,0,0.06); max-width:600px; width:100%;">
          <tr>
            <td style="padding:48px 40px 32px; text-align:center; background:linear-gradient(135deg, #0057FF 0%, #003BB3 100%);">
              <div style="color:#ffffff; font-size:24px; font-weight:700; letter-spacing:-0.5px;">MartPoint</div>
              <div style="color:#E0EAFF; font-size:12px; text-transform:uppercase; letter-spacing:2px; margin-top:6px;">Partner Programme</div>
            </td>
          </tr>
          <tr>
            <td style="padding:40px;">
              <p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                Your <strong>{{docType}}</strong> for application <strong>{{reference}}</strong> has been reviewed.
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f9fafb; border-radius:8px; margin:0 0 24px;">
                <tr>
                  <td style="padding:16px;">
                    <p style="font-size:14px; color:#6b7280; margin:0 0 4px;">Status</p>
                    <p style="font-size:15px; font-weight:600; color:#111827; margin:0;">{{statusLabel}}</p>
                    {{notesHtmlBlock}}
                  </td>
                </tr>
              </table>
              <p style="font-size:15px; line-height:1.6; margin:0; color:#374151;">
                We will contact you if anything else is needed.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 40px; background-color:#f9fafb; text-align:center; border-top:1px solid #e5e7eb;">
              <p style="font-size:12px; color:#6b7280; margin:0;">Best regards,<br/><strong>MartPoint Partner Team</strong></p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`,
  },
  {
    key: "partner_user_invite",
    label: "Partner Portal Invitation",
    description: "Sent when a partner user is invited to the partner portal.",
    variables: ["fullName", "businessName", "link"],
    subject: "Invitation to join the MartPoint Partner Portal",
    text: `Hi {{fullName}},

You have been invited to join the MartPoint Partner Portal for {{businessName}}.

Click the link below to accept your invitation and set your password. This link expires in 7 days and can only be used once.

{{link}}

Welcome,
MartPoint Partner Team`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                You have been invited to join the <strong>MartPoint Partner Portal</strong> for <strong>{{businessName}}</strong>.
              </p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 32px; color:#374151;">
                Accept your invitation and set your password to get started.
              </p>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 24px;">
                <tr>
                  <td style="border-radius:8px; background-color:#0057FF; text-align:center;">
                    <a href="{{link}}" target="_blank" style="display:inline-block; padding:14px 32px; font-size:15px; font-weight:600; color:#ffffff; text-decoration:none; border-radius:8px;">Accept Invitation</a>
                  </td>
                </tr>
              </table>
              <p style="font-size:13px; line-height:1.5; margin:0 0 16px; color:#6b7280; word-break:break-all;">
                Or copy and paste this link into your browser:<br />
                <a href="{{link}}" style="color:#0057FF; text-decoration:underline;">{{link}}</a>
              </p>
              <p style="font-size:13px; line-height:1.5; margin:0; color:#6b7280;">
                This link expires in 7 days and can only be used once.
              </p>`,
      { title: "Partner Portal invitation" }
    ),
  },
  {
    key: "partner_user_invite_resent",
    label: "Partner Portal Invitation (resend)",
    description: "Sent when a partner portal invitation link is re-issued.",
    variables: ["fullName", "businessName", "link"],
    subject: "Your MartPoint Partner Portal invitation",
    text: `Hi {{fullName}},

Here is your new invitation link to join the MartPoint Partner Portal for {{businessName}}.

{{link}}

This link expires in 7 days and can only be used once.

MartPoint Partner Team`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 32px; color:#374151;">
                Here is your new invitation link to join the <strong>MartPoint Partner Portal</strong> for <strong>{{businessName}}</strong>.
              </p>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 24px;">
                <tr>
                  <td style="border-radius:8px; background-color:#0057FF; text-align:center;">
                    <a href="{{link}}" target="_blank" style="display:inline-block; padding:14px 32px; font-size:15px; font-weight:600; color:#ffffff; text-decoration:none; border-radius:8px;">Accept Invitation</a>
                  </td>
                </tr>
              </table>
              <p style="font-size:13px; line-height:1.5; margin:0 0 16px; color:#6b7280; word-break:break-all;">
                Or copy and paste this link into your browser:<br />
                <a href="{{link}}" style="color:#0057FF; text-decoration:underline;">{{link}}</a>
              </p>
              <p style="font-size:13px; line-height:1.5; margin:0; color:#6b7280;">
                This link expires in 7 days and can only be used once.
              </p>`,
      { title: "Partner Portal invitation" }
    ),
  },
  {
    key: "partner_password_reset",
    label: "Partner Password Reset",
    description: "Password-reset link for partner portal users.",
    variables: ["fullName", "link"],
    subject: "Reset your MartPoint Partner Portal password",
    text: `Hi {{fullName}},

You requested a password reset for your MartPoint Partner Portal account.

Click the link below to set a new password. This link expires in 1 hour and can only be used once.

{{link}}

If you did not request this, please ignore this email.

MartPoint Partner Team`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 32px; color:#374151;">
                We received a request to reset the password for your MartPoint Partner Portal account.
              </p>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 24px;">
                <tr>
                  <td style="border-radius:8px; background-color:#0057FF; text-align:center;">
                    <a href="{{link}}" target="_blank" style="display:inline-block; padding:14px 32px; font-size:15px; font-weight:600; color:#ffffff; text-decoration:none; border-radius:8px;">Reset Password</a>
                  </td>
                </tr>
              </table>
              <p style="font-size:13px; line-height:1.5; margin:0 0 16px; color:#6b7280; word-break:break-all;">
                Or copy and paste this link into your browser:<br />
                <a href="{{link}}" style="color:#0057FF; text-decoration:underline;">{{link}}</a>
              </p>
              <p style="font-size:13px; line-height:1.5; margin:0; color:#6b7280;">
                This link expires in 1 hour and can only be used once. If you did not request this, you can ignore this email — your password will stay the same.
              </p>`,
      { title: "Reset your password" }
    ),
  },
  {
    key: "partner_lead_invite",
    label: "Partner Lead — Invite to Apply",
    description: "Sent when an admin invites a partner lead or prospect to complete the partner application form.",
    variables: ["contactName", "businessName", "inviteLink"],
    subject: "Let's grow together — your MartPoint Partner invitation",
    text: `Hi {{contactName}},

Thank you for your interest in partnering with MartPoint. We help ambitious businesses across Africa sell smarter, manage inventory, and delight their customers — and we're building a partner ecosystem to make that impact even bigger.

We'd love to invite you to formally apply to the MartPoint Partner Program. We have pre-filled some of the information you shared with us, so the application should only take a few minutes.

Complete your application here:
{{inviteLink}}

If you have any questions before applying, simply reply to this email and our Partner Team will be happy to help.

Looking forward to building something great together.

Warm regards,
The MartPoint Partner Team`,
    html: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Your MartPoint Partner invitation</title>
</head>
<body style="margin:0; padding:0; background-color:#f5f6f7; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color:#111827;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f5f6f7; padding:40px 0;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="background-color:#ffffff; border-radius:12px; overflow:hidden; box-shadow:0 4px 24px rgba(0,0,0,0.06); max-width:600px; width:100%;">
          <tr>
            <td style="padding:48px 40px 32px; text-align:center; background:linear-gradient(135deg, #0057FF 0%, #003BB3 100%);">
              <div style="color:#ffffff; font-size:24px; font-weight:700; letter-spacing:-0.5px;">MartPoint</div>
              <div style="color:#E0EAFF; font-size:12px; text-transform:uppercase; letter-spacing:2px; margin-top:6px;">Partner Programme</div>
            </td>
          </tr>
          <tr>
            <td style="padding:40px;">
              <p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{contactName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                Thank you for your interest in partnering with MartPoint. We help ambitious businesses across Africa sell smarter, manage inventory, and delight their customers — and we're growing a partner ecosystem to make that impact even bigger.
              </p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 32px; color:#374151;">
                We'd love to invite you to formally apply to the <strong>MartPoint Partner Program</strong>. We've pre-filled some of the details you shared, so the application should only take a few minutes.
              </p>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 32px;">
                <tr>
                  <td style="border-radius:8px; background-color:#0057FF; text-align:center;">
                    <a href="{{inviteLink}}" target="_blank" style="display:inline-block; padding:14px 32px; font-size:15px; font-weight:600; color:#ffffff; text-decoration:none; border-radius:8px;">Complete Your Application</a>
                  </td>
                </tr>
              </table>
              <p style="font-size:13px; line-height:1.5; margin:0 0 24px; color:#6b7280; word-break:break-all;">
                Or copy and paste this link into your browser:<br />
                <a href="{{inviteLink}}" style="color:#0057FF; text-decoration:underline;">{{inviteLink}}</a>
              </p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 8px; color:#374151;">
                If you have any questions before applying, simply reply to this email — our Partner Team will be happy to help.
              </p>
              <p style="font-size:15px; line-height:1.6; margin:0; color:#374151;">
                Looking forward to building something great together.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 40px; background-color:#f9fafb; text-align:center; border-top:1px solid #e5e7eb;">
              <p style="font-size:12px; color:#6b7280; margin:0;">Warm regards,<br/><strong>The MartPoint Partner Team</strong></p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`,
  },
  {
    key: "lead_submission",
    label: "New Website Lead (internal)",
    description: "Internal notification when a public lead form is submitted. Recipient is controlled by the lead_submission email route.",
    variables: ["fullName", "businessName", "email", "phone", "productInterest", "branches", "staffSize", "challenge", "message", "source", "referringPartnerBlock"],
    subject: "New Lead: {{fullName}} — {{businessName}}",
    text: `New lead submitted via {{source}}{{referringPartnerBlock}}

Name: {{fullName}}
Business: {{businessName}}
Email: {{email}}
Phone: {{phone}}
Product: {{productInterest}}
Branches: {{branches}}
Staff: {{staffSize}}

Challenge: {{challenge}}
Message: {{message}}`,
  },
  {
    key: "estimate_submission",
    label: "Cost Estimator Submission (internal)",
    description: "Internal notification when a visitor completes the cost estimator. Recipient is controlled by the estimate_submission email route.",
    variables: ["fullName", "businessName", "email", "phone", "businessType", "country", "branches", "staffSize", "productCount", "productOrService", "onlineStore", "hardwareAvailable", "receiptHardware", "dataMigration", "offlineOperation", "erpInterest", "trainingPreference", "retailPlan", "retailRange", "retailTier", "erpBlock", "notes"],
    subject: "New Estimate Request: {{fullName}} — {{businessName}}",
    text: `New estimate request from the Cost Estimator.

CONTACT
Name: {{fullName}}
Business: {{businessName}}
Email: {{email}}
Phone: {{phone}}

BUSINESS PROFILE
Type: {{businessType}}
Country: {{country}}
Branches: {{branches}}
Staff: {{staffSize}}
Products/Services: {{productCount}} ({{productOrService}})

REQUIREMENTS
Online store: {{onlineStore}}
Hardware available: {{hardwareAvailable}}
Receipt printer/scanner: {{receiptHardware}}
Data migration: {{dataMigration}}
Offline operation: {{offlineOperation}}
ERP interest: {{erpInterest}}
Training: {{trainingPreference}}

RECOMMENDED PLAN
{{retailPlan}} ({{retailTier}}) — {{retailRange}}
{{erpBlock}}
Notes: {{notes}}

Review and follow up via the Leads dashboard.`,
  },
  {
    key: "career_application",
    label: "Career Application (internal)",
    description: "Notification for a new job application. The CV is attached to the email. Recipient is controlled by the career_application email route.",
    variables: ["fullName", "email", "phone", "linkedin"],
    subject: "New Career Application: {{fullName}}",
    text: `New career application received.

Full Name: {{fullName}}
Email: {{email}}
Phone: {{phone}}
LinkedIn: {{linkedin}}

Reply to this candidate at {{email}}.`,
  },
  {
    key: "payout_request_admin",
    label: "Partner Payout Request (internal)",
    description: "Notification to the finance team when a partner requests a withdrawal.",
    variables: ["partnerId", "amount", "notes"],
    subject: "Partner payout request — ₦{{amount}}",
    text: `A partner has requested a commission payout.

Partner: {{partnerId}}
Amount: ₦{{amount}}
Notes: {{notes}}

Review it in the Control Centre under Partners → Payout Requests.`,
  },
  {
    key: "payout_approved",
    label: "Payout Request Approved",
    description: "Sent to the partner user when a withdrawal request is approved.",
    variables: ["fullName", "amount", "payoutReference"],
    subject: "Your MartPoint payout request was approved",
    text: `Hi {{fullName}},

Your payout request for ₦{{amount}} has been approved and scheduled for payment (reference {{payoutReference}}).

MartPoint Partner Team`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                Good news — your payout request has been approved and scheduled for payment.
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f9fafb; border-radius:8px; margin:0 0 24px;">
                <tr>
                  <td style="padding:16px;">
                    <p style="font-size:14px; color:#6b7280; margin:0 0 4px;">Amount</p>
                    <p style="font-size:17px; font-weight:700; color:#111827; margin:0;">₦{{amount}}</p>
                    <p style="font-size:14px; color:#6b7280; margin:12px 0 4px;">Payout reference</p>
                    <p style="font-size:15px; font-weight:600; color:#111827; margin:0;">{{payoutReference}}</p>
                  </td>
                </tr>
              </table>`,
      { title: "Payout approved" }
    ),
  },
  {
    key: "payout_rejected",
    label: "Payout Request Declined",
    description: "Sent to the partner user when a withdrawal request is rejected.",
    variables: ["fullName", "amount", "reasonBlock", "reasonHtmlBlock"],
    subject: "Your MartPoint payout request was declined",
    text: `Hi {{fullName}},

Your payout request for ₦{{amount}} was declined.{{reasonBlock}}

Contact your partner manager if you have questions.

MartPoint Partner Team`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                Your payout request for <strong>₦{{amount}}</strong> was declined.
              </p>
              {{reasonHtmlBlock}}
              <p style="font-size:15px; line-height:1.6; margin:0; color:#374151;">
                Contact your partner manager if you have questions.
              </p>`,
      { title: "Payout declined" }
    ),
  },
  {
    key: "partner_status_change",
    label: "Partner Account Status Update",
    description: "Sent to partner portal users whenever the partner account status changes (e.g. suspended, reactivated, terminated).",
    variables: ["fullName", "businessName", "statusLabel", "statusPill", "previousLabel", "previousLabelBlock", "previousLabelHtmlBlock", "message", "messageBlock", "messageHtmlBlock", "portalUrl"],
    subject: "MartPoint Partner Account Update — {{businessName}}",
    text: `Hi {{fullName}},

The status of your MartPoint partner account ({{businessName}}) has been updated.

Current status: {{statusLabel}}{{previousLabelBlock}}{{messageBlock}}

You can sign in to the Partner Portal at:
{{portalUrl}}

Best regards,
MartPoint Partner Team`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                The status of your MartPoint partner account (<strong>{{businessName}}</strong>) has been updated.
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f9fafb; border-radius:8px; margin:0 0 24px;">
                <tr>
                  <td style="padding:20px;">
                    <p style="font-size:12px; text-transform:uppercase; letter-spacing:1px; color:#6b7280; margin:0 0 10px;">Current status</p>
                    {{statusPill}}
                    {{previousLabelHtmlBlock}}
                  </td>
                </tr>
              </table>
              {{messageHtmlBlock}}
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 24px;">
                <tr>
                  <td style="border-radius:8px; background-color:#0057FF; text-align:center;">
                    <a href="{{portalUrl}}" target="_blank" style="display:inline-block; padding:14px 32px; font-size:15px; font-weight:600; color:#ffffff; text-decoration:none; border-radius:8px;">Sign in to Partner Portal</a>
                  </td>
                </tr>
              </table>`,
      { title: "Partner account update" }
    ),
  },
  {
    key: "partner_user_status_change",
    label: "Partner Portal Access Update",
    description: "Sent to a partner portal user when their access status changes (e.g. suspended, re-enabled).",
    variables: ["fullName", "businessName", "statusLabel", "statusPill", "portalUrl"],
    subject: "Your MartPoint Partner Portal access — {{businessName}}",
    text: `Hi {{fullName}},

Your access to the MartPoint Partner Portal for {{businessName}} has been updated.

Status: {{statusLabel}}

{{portalUrl}}

MartPoint Partner Team`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                Your access to the MartPoint Partner Portal for <strong>{{businessName}}</strong> has been updated.
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f9fafb; border-radius:8px; margin:0 0 24px;">
                <tr>
                  <td style="padding:20px;">
                    <p style="font-size:12px; text-transform:uppercase; letter-spacing:1px; color:#6b7280; margin:0 0 10px;">Account status</p>
                    {{statusPill}}
                  </td>
                </tr>
              </table>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 24px;">
                <tr>
                  <td style="border-radius:8px; background-color:#0057FF; text-align:center;">
                    <a href="{{portalUrl}}" target="_blank" style="display:inline-block; padding:14px 32px; font-size:15px; font-weight:600; color:#ffffff; text-decoration:none; border-radius:8px;">Sign in to Partner Portal</a>
                  </td>
                </tr>
              </table>`,
      { title: "Partner Portal access update" }
    ),
  },
  {
    key: "onboarding_welcome",
    label: "Onboarding Welcome",
    description: "Sent when an onboarding record is created. Note: a custom message entered in the admin UI overrides this body.",
    variables: ["fullName", "setupQuestions", "formLink"],
    subject: "Welcome to MartPoint — Action Required: Setup Your Account",
    text: `Hi {{fullName}},

Welcome to MartPoint! To get your system up and running, we need a few critical details.

{{setupQuestions}}

Complete your onboarding form:
{{formLink}}

Best regards,
MartPoint Team`,
    html: brandedEmailHtml(
      `<p style="font-size:18px;font-weight:600;margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px;line-height:1.6;margin:0 0 24px;color:#374151;">
                Welcome to MartPoint! To get your system up and running, we need a few critical details.
              </p>
              <div style="font-size:15px;line-height:1.6;color:#374151;background-color:#f9fafb;border-radius:8px;padding:16px;margin:0 0 24px;white-space:pre-line;">{{setupQuestions}}</div>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 24px;">
                <tr><td style="border-radius:8px;background-color:#0057FF;text-align:center;"><a href="{{formLink}}" target="_blank" style="display:inline-block;padding:14px 32px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px;">Complete Onboarding Form</a></td></tr>
              </table>
              <p style="font-size:13px;line-height:1.5;margin:0;color:#6b7280;word-break:break-all;">Or copy and paste this link: <a href="{{formLink}}" style="color:#0057FF;text-decoration:underline;">{{formLink}}</a></p>`,
      { eyebrow: "Onboarding", title: "Welcome to MartPoint", signoff: "MartPoint Team" }
    ),
  },
  {
    key: "onboarding_invoice",
    label: "Onboarding Invoice",
    description: "Invoice email for onboarding customers. Note: a custom message entered in the admin UI overrides this body.",
    variables: ["fullName", "businessName", "description", "amount", "tax", "total", "dueDate", "formLink"],
    subject: "Your MartPoint Invoice — {{businessName}}",
    text: `Hi {{fullName}},

Thank you for choosing MartPoint. Please find your invoice below:

Description: {{description}}
Amount: ₦{{amount}}
Tax: ₦{{tax}}
Total Due: ₦{{total}}
Due Date: {{dueDate}}

You can complete your onboarding here: {{formLink}}

Best regards,
MartPoint Team`,
    html: brandedEmailHtml(
      `<p style="font-size:18px;font-weight:600;margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px;line-height:1.6;margin:0 0 24px;color:#374151;">Thank you for choosing MartPoint. Please find your invoice below.</p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f9fafb;border-radius:8px;margin:0 0 24px;">
                <tr><td style="padding:16px;">
                  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                    <tr><td style="font-size:14px;color:#6b7280;padding-bottom:6px;">Description</td><td align="right" style="font-size:15px;color:#111827;padding-bottom:6px;">{{description}}</td></tr>
                    <tr><td style="font-size:14px;color:#6b7280;padding-bottom:6px;">Amount</td><td align="right" style="font-size:15px;color:#111827;padding-bottom:6px;">₦{{amount}}</td></tr>
                    <tr><td style="font-size:14px;color:#6b7280;padding-bottom:6px;">Tax</td><td align="right" style="font-size:15px;color:#111827;padding-bottom:6px;">₦{{tax}}</td></tr>
                    <tr><td style="font-size:14px;color:#6b7280;padding-bottom:6px;">Due date</td><td align="right" style="font-size:15px;color:#111827;padding-bottom:6px;">{{dueDate}}</td></tr>
                  </table>
                  <div style="border-top:1px solid #e5e7eb;margin-top:12px;padding-top:12px;">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td style="font-size:14px;color:#6b7280;">Total due</td><td align="right" style="font-size:20px;font-weight:700;color:#0057FF;">₦{{total}}</td></tr></table>
                  </div>
                </td></tr>
              </table>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 24px;">
                <tr><td style="border-radius:8px;background-color:#0057FF;text-align:center;"><a href="{{formLink}}" target="_blank" style="display:inline-block;padding:14px 32px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px;">Complete Onboarding</a></td></tr>
              </table>`,
      { eyebrow: "Billing", title: "Your MartPoint Invoice", signoff: "MartPoint Team" }
    ),
  },
  {
    key: "onboarding_access",
    label: "Onboarding Access Details",
    description: "Sent after deployment to share the client's software URL, admin credentials and support information. Note: a custom message entered in the admin UI overrides this body.",
    variables: ["fullName", "businessName", "productLabel", "softwareUrl", "adminUsername", "tempPassword", "onlineStoreBlock", "supportGroupBlock", "supportContact", "trainingSchedule"],
    subject: "Welcome to MartPoint — Your Access Details ({{businessName}})",
    text: `Hi {{fullName}},

Welcome to MartPoint! We're pleased to confirm that your MartPoint {{productLabel}} system is ready.

Your MartPoint Access Details

Software URL: {{softwareUrl}}
Admin Username/Email: {{adminUsername}}
Temporary Password: {{tempPassword}}

For security, please change the temporary password after your first login and do not share your login credentials with anyone who is not authorised to access your business account.

{{onlineStoreBlock}}Your training session will be arranged according to the agreed schedule, and our team will guide you through the system, your initial setup and the key features your team will be using.

{{supportGroupBlock}}Support Hours
Monday–Friday: 9:00 a.m.–5:00 p.m.
Time Zone: West Africa Time (WAT)

Messages received outside these hours will be attended to on the next business day.

What Standard MartPoint Support Covers

Your MartPoint licence and standard support cover the MartPoint Retail software and assistance with using the system.

Hardware, computers, printers, internet connections, power supply, data entry, third-party applications and services outside the MartPoint software are not covered under standard support.

Online Store & Marketing Services

Please note that Online Store services and Marketing services are not included in the standard MartPoint licence fee.

These are optional add-on services that can be requested separately depending on your business needs. This may include online store setup or customisation, product uploads, marketing campaigns, and other related digital services. Where required, the scope and cost will be provided separately before any additional service begins.

Transactional email allowance

Up to 1,000 business transactional email recipients per store each Lagos calendar month. This includes storefront order and appointment emails, invoices, quotations, payment receipts, payment links, order progress updates and similar non-promotional messages. Owner/branch alerts and customer messages each count as a recipient.

Promotional campaigns and newsletters require email credits. MartPoint account security and system emails are separate and do not use this store allowance. Transactional emails pause when the allowance is reached and resume next month.

When reporting an issue, please include a clear description together with a screenshot or short screen recording where possible.

For security, please do not share passwords, payment information or sensitive customer information in the support group or over email.

Your MartPoint Support Contact: {{supportContact}}
Training Date & Time: {{trainingSchedule}}

Our commitment does not end with providing the software. We will guide your team through onboarding and continue to support the proper use of MartPoint so your business can operate confidently.

We appreciate your patronage.

Best regards,
MartPoint Team`,
  },
  {
    key: "client_welcome",
    label: "Founder Welcome (Client Check-ins)",
    description: "Emotional welcome from the founder, sent right after the client receives their access details. First message of the check-in sequence (day 0). Replies go to the founder.",
    variables: ["fullName", "businessName", "founderName", "signatureBlock"],
    subject: "You're in, {{fullName}} — welcome to the MartPoint family",
    text: `Dear {{fullName}},

I'm {{founderName}}, the founder of MartPoint. This one is not from a support queue or a no-reply address — it's from me.

Today, {{businessName}} officially joined the MartPoint family, and I don't take that lightly. Running a business in this country takes a special kind of courage. You carry your team, your customers, your family — and now you trusted us with a piece of that weight. Thank you.

From this moment, our job is simple: make MartPoint work so hard for {{businessName}} that you rarely have to think about it again.

And I will not disappear after today. Over the coming months I'll personally check in on you — at 30, 60, 90, 120, 180 and 270 days — and when you turn one full year with us, I'll write to simply say thank you. At every one of those visits I'll ask the same thing: is this really helping your business?

Until then, if anything ever feels confusing, broken or unfair, reply directly to this email. It comes straight to me.

Welcome home.

{{founderName}}
Founder, MartPoint`,
    html: founderCheckinEmailHtml(
      `<p style="font-size:18px;font-weight:600;margin:0 0 16px;">Dear {{fullName}},</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;">I'm <strong>{{founderName}}</strong>, the founder of MartPoint. This one is not from a support queue or a no-reply address — it's from me.</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;">Today, <strong>{{businessName}}</strong> officially joined the MartPoint family, and I don't take that lightly. Running a business in this country takes a special kind of courage. You carry your team, your customers, your family — and now you trusted us with a piece of that weight. <em>Thank you.</em></p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;">From this moment, our job is simple: make MartPoint work so hard for {{businessName}} that you rarely have to think about it again.</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;">And I will not disappear after today. Over the coming months I'll personally check in on you — at 30, 60, 90, 120, 180 and 270 days — and when you turn one full year with us, I'll write to simply say thank you. At every visit I'll ask one thing: <strong>is this really helping your business?</strong></p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;">Until then, if anything ever feels confusing, broken or unfair, reply directly to this email. It comes straight to me.</p>
              <p style="font-size:15px;line-height:1.7;margin:0;color:#374151;">Welcome home.</p>`,
      { title: "Welcome to the MartPoint family", signoff: "{{founderName}} · Founder, MartPoint", cardScript: "Welcome" }
    ),
  },
  {
    key: "client_checkin_30",
    label: "Founder Check-in — 30 Days",
    description: "Emotional founder check-in sent 30 days after the client connected (access details sent). Replies go to the founder.",
    variables: ["fullName", "businessName", "founderName", "signatureBlock"],
    subject: "30 days in, {{fullName}} — how does it feel?",
    text: `Dear {{fullName}},

{{founderName}} here — the founder of MartPoint. I promised I'd check in personally, so here I am.

It's been 30 days since {{businessName}} opened MartPoint for the first time. The first month is always the hardest: new habits, a team still learning the ropes, maybe a few "how do I do this?" moments at odd hours.

So I'm not writing to sell you anything. I'm writing to ask, honestly:

Is MartPoint actually making {{businessName}}'s day easier — or is it just another thing you manage?

If it's helping, that makes my whole week. If something is frustrating, slow or missing, tell me. Reply to this email — it lands directly in my inbox, not a ticket queue. Every word you write gets read and acted on.

We built MartPoint for people like you who keep this country running. I intend to earn that trust every single month.

With gratitude,
{{founderName}}
Founder, MartPoint`,
    html: founderCheckinEmailHtml(
      `<p style="font-size:18px;font-weight:600;margin:0 0 16px;">Dear {{fullName}},</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;"><strong>{{founderName}}</strong> here — the founder of MartPoint. I promised I'd check in personally, so here I am.</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;">It's been <strong>30 days</strong> since {{businessName}} opened MartPoint for the first time. The first month is always the hardest: new habits, a team still learning the ropes, maybe a few "how do I do this?" moments at odd hours.</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;">So I'm not writing to sell you anything. I'm writing to ask, honestly:</p>
              <p style="font-size:16px;line-height:1.7;margin:0 0 16px;color:#111827;font-weight:600;">Is MartPoint actually making {{businessName}}'s day easier — or is it just another thing you manage?</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;">If it's helping, that makes my whole week. If something is frustrating, slow or missing, <a href="mailto:ralph@martpoint.com.ng" style="color:#0057FF;text-decoration:underline;">reply to this email</a> — it lands directly in my inbox, not a ticket queue.</p>
              <p style="font-size:15px;line-height:1.7;margin:0;color:#374151;">We built MartPoint for people like you who keep this country running. I intend to earn that trust every single month.</p>`,
      { title: "30 days in — how does it feel?", signoff: "{{founderName}} · Founder, MartPoint", cardScript: "30 days" }
    ),
  },
  {
    key: "client_checkin_60",
    label: "Founder Check-in — 60 Days",
    description: "Emotional founder check-in sent 60 days after the client connected. Replies go to the founder.",
    variables: ["fullName", "businessName", "founderName", "signatureBlock"],
    subject: "60 days, {{fullName}} — I'm still thinking about {{businessName}}",
    text: `Dear {{fullName}},

Two months ago, {{businessName}} joined MartPoint. I still remember the early days of building this — the fear of whether real businesses would ever trust us with their daily sales. You did. That's why I keep writing to you personally.

By now, MartPoint should feel less like "new software" and more like the shop assistant that never goes home: counting stock, holding records, keeping your numbers honest at 7 a.m. and 7 p.m.

But honest software needs honest feedback, so I'll ask again the way a friend would:

What's one thing MartPoint still doesn't do well for you?

Big or small, reply to this email and tell me. I read every one. If it matters to {{businessName}}, it matters to our roadmap.

Two months down. I'm not going anywhere, and neither is your support team.

Warmly,
{{founderName}}
Founder, MartPoint`,
    html: founderCheckinEmailHtml(
      `<p style="font-size:18px;font-weight:600;margin:0 0 16px;">Dear {{fullName}},</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;">Two months ago, <strong>{{businessName}}</strong> joined MartPoint. I still remember the early days of building this — the fear of whether real businesses would ever trust us with their daily sales. You did. That's why I keep writing to you personally.</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;">By now, MartPoint should feel less like "new software" and more like the shop assistant that never goes home: counting stock, holding records, keeping your numbers honest at 7 a.m. and 7 p.m.</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;">But honest software needs honest feedback, so I'll ask again the way a friend would:</p>
              <p style="font-size:16px;line-height:1.7;margin:0 0 16px;color:#111827;font-weight:600;">What's one thing MartPoint still doesn't do well for you?</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;">Big or small, <a href="mailto:ralph@martpoint.com.ng" style="color:#0057FF;text-decoration:underline;">reply to this email</a> and tell me. I read every one. If it matters to {{businessName}}, it matters to our roadmap.</p>
              <p style="font-size:15px;line-height:1.7;margin:0;color:#374151;">Two months down. I'm not going anywhere, and neither is your support team.</p>`,
      { title: "60 days — still thinking about you", signoff: "{{founderName}} · Founder, MartPoint", cardScript: "60 days" }
    ),
  },
  {
    key: "client_checkin_90",
    label: "Founder Check-in — 90 Days",
    description: "Emotional founder check-in sent 90 days after the client connected. Replies go to the founder.",
    variables: ["fullName", "businessName", "founderName", "signatureBlock"],
    subject: "90 days with you — a thank-you from MartPoint's founder",
    text: `Dear {{fullName}},

90 days. A quarter of the year.

Somewhere in these three months, {{businessName}} rang up sale after sale on MartPoint — busy Saturdays, quiet Mondays, the restock you forgot and the customer you didn't. Through all of it, our system quietly kept your count true. And through all of it, you chose us. Thank you.

I'm writing because three months is when many software companies go quiet. I refuse to be that company. So this is me, the founder, still asking:

How is {{businessName}} doing — really? Are the numbers telling the story you want to see?

Whatever your answer — shining, steady, or stuck — reply to this email and tell me. A founder who stops asking is a founder who stops earning your trust.

Here's to the next quarter together.

With respect,
{{founderName}}
Founder, MartPoint`,
    html: founderCheckinEmailHtml(
      `<p style="font-size:18px;font-weight:600;margin:0 0 16px;">Dear {{fullName}},</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;"><strong>90 days.</strong> A quarter of the year.</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;">Somewhere in these three months, {{businessName}} rang up sale after sale on MartPoint — busy Saturdays, quiet Mondays, the restock you forgot and the customer you didn't. Through all of it, our system quietly kept your count true. And through all of it, <em>you chose us.</em> Thank you.</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;">I'm writing because three months is when many software companies go quiet. I refuse to be that company. So this is me, the founder, still asking:</p>
              <p style="font-size:16px;line-height:1.7;margin:0 0 16px;color:#111827;font-weight:600;">How is {{businessName}} doing — really? Are the numbers telling the story you want to see?</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;">Whatever your answer — shining, steady, or stuck — <a href="mailto:ralph@martpoint.com.ng" style="color:#0057FF;text-decoration:underline;">reply to this email</a> and tell me. A founder who stops asking is a founder who stops earning your trust.</p>
              <p style="font-size:15px;line-height:1.7;margin:0;color:#374151;">Here's to the next quarter together.</p>`,
      { title: "90 days — a thank-you", signoff: "{{founderName}} · Founder, MartPoint", cardScript: "90 days" }
    ),
  },
  {
    key: "client_checkin_120",
    label: "Founder Check-in — 120 Days",
    description: "Emotional founder check-in sent 120 days (4 months) after the client connected. Last scheduled message of the check-in sequence. Replies go to the founder.",
    variables: ["fullName", "businessName", "founderName", "signatureBlock"],
    subject: "Four months, {{fullName}} — and my promise still stands",
    text: `Dear {{fullName}},

Four months ago, {{businessName}} trusted MartPoint with its daily truth — its sales, its stock, its numbers. Today I'm checking one thing: was that trust well placed?

These are the emails I never wanted to stop sending. The 30-day note, the 60-day question, the 90-day thank-you — this is the last one of the sequence, and I hope it finds you smiling at your end-of-day report.

But my promise was never four months long. It's this: as long as {{businessName}} runs on MartPoint, there is a founder a single reply away.

So if anything ever feels off — a number, a feature, a slow day where support felt far — reply to this email. It still lands directly with me, long after the "check-ins" officially end.

Thank you for four months. Thank you in advance for many more.

Gratefully,
{{founderName}}
Founder, MartPoint`,
    html: founderCheckinEmailHtml(
      `<p style="font-size:18px;font-weight:600;margin:0 0 16px;">Dear {{fullName}},</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;">Four months ago, {{businessName}} trusted MartPoint with its daily truth — its sales, its stock, its numbers. Today I'm checking one thing: <strong>was that trust well placed?</strong></p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;">These are the emails I never wanted to stop sending. The 30-day note, the 60-day question, the 90-day thank-you — this is the last one of the sequence, and I hope it finds you smiling at your end-of-day report.</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;">But my promise was never four months long. It's this: <em>as long as {{businessName}} runs on MartPoint, there is a founder a single reply away.</em></p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;">So if anything ever feels off — a number, a feature, a slow day where support felt far — <a href="mailto:ralph@martpoint.com.ng" style="color:#0057FF;text-decoration:underline;">reply to this email</a>. It still lands directly with me, long after the "check-ins" officially end.</p>
              <p style="font-size:15px;line-height:1.7;margin:0;color:#374151;">Thank you for four months. Thank you in advance for many more.</p>`,
      { title: "Four months — promise still stands", signoff: "{{founderName}} · Founder, MartPoint", cardScript: "120 days" }
    ),
  },
  {
    key: "client_checkin_180",
    label: "Founder Check-in — 6 Months",
    description: "Emotional founder check-in sent 180 days (two quarters) after the client connected. Replies go to the founder.",
    variables: ["fullName", "businessName", "founderName", "signatureBlock"],
    subject: "Six months, {{fullName}} — {{businessName}} and MartPoint, still growing together",
    text: `Dear {{fullName}},

Half a year. 🌿

Six months ago, {{businessName}} and MartPoint started a journey together. I've watched seasons change from this side of the screen — your quiet days and your "please God, help me" busy days — and through all of them, your counter kept counting.

At six months, most businesses have settled into a rhythm. So here's my honest question today:

Is {{businessName}} growing the way you hoped when you started?

If yes — celebrate it; you earned it. If not yet — tell me what's missing. Reply to this email and it comes straight to me, the founder. Sometimes one conversation changes the whole year.

Halfway to your first anniversary. I'll be checking in again.

With pride in how far you've come,
{{founderName}}
Founder, MartPoint`,
    html: founderCheckinEmailHtml(
      `<p style="font-size:18px;font-weight:600;margin:0 0 16px;">Dear {{fullName}},</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;"><strong>Half a year.</strong> 🌿</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;">Six months ago, {{businessName}} and MartPoint started a journey together. I've watched seasons change from this side of the screen — your quiet days and your "please God, help me" busy days — and through all of them, your counter kept counting.</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;">At six months, most businesses have settled into a rhythm. So here's my honest question today:</p>
              <p style="font-size:16px;line-height:1.7;margin:0 0 16px;color:#111827;font-weight:600;">Is {{businessName}} growing the way you hoped when you started?</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;">If yes — celebrate it; you earned it. If not yet — tell me what's missing. <a href="mailto:ralph@martpoint.com.ng" style="color:#0057FF;text-decoration:underline;">Reply to this email</a> and it comes straight to me, the founder. Sometimes one conversation changes the whole year.</p>
              <p style="font-size:15px;line-height:1.7;margin:0;color:#374151;">Halfway to your first anniversary. I'll be checking in again.</p>`,
      { title: "Six months — still growing together", signoff: "{{founderName}} · Founder, MartPoint", cardScript: "Six months" }
    ),
  },
  {
    key: "client_checkin_270",
    label: "Founder Check-in — 9 Months",
    description: "Emotional founder check-in sent 270 days (three quarters) after the client connected. Replies go to the founder.",
    variables: ["fullName", "businessName", "founderName", "signatureBlock"],
    subject: "Nine months of running with you, {{fullName}} 🌸",
    text: `Dear {{fullName}},

Nine months — three quarters of the year — and {{businessName}} has run on MartPoint through all of it.

I keep count of these things because every month you stayed was a month we had to earn. Some of our best ideas came from clients who simply replied to an email like this one and said, "it would be better if…"

So, three quarters in, one quarter to your first anniversary:

• What's one thing MartPoint does that genuinely makes life easier?
• What's one thing you still wish it could do?

Reply with even half an answer — I read every word, and "half an answer" from a business owner is worth a whole meeting room of opinions.

Thank you for nine months of trust.

Warmly,
{{founderName}}
Founder, MartPoint`,
    html: founderCheckinEmailHtml(
      `<p style="font-size:18px;font-weight:600;margin:0 0 16px;">Dear {{fullName}},</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;"><strong>Nine months</strong> — three quarters of the year — and {{businessName}} has run on MartPoint through all of it. 🌸</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;">I keep count of these things because every month you stayed was a month we had to earn. Some of our best ideas came from clients who simply replied to an email like this one and said, "it would be better if…"</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 12px;color:#374151;">So, three quarters in, one quarter to your first anniversary:</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 8px;color:#111827;">• What's one thing MartPoint does that genuinely makes life easier?</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#111827;">• What's one thing you still wish it could do?</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;"><a href="mailto:ralph@martpoint.com.ng" style="color:#0057FF;text-decoration:underline;">Reply</a> with even half an answer — I read every word, and "half an answer" from a business owner is worth a whole meeting room of opinions.</p>
              <p style="font-size:15px;line-height:1.7;margin:0;color:#374151;">Thank you for nine months of trust.</p>`,
      { title: "Nine months of running with you", signoff: "{{founderName}} · Founder, MartPoint", cardScript: "Nine months" }
    ),
  },
  {
    key: "client_anniversary",
    label: "Founder Thank-you — 1 Year",
    description: "One-year thank-you from the founder, sent 365 days after the client connected. Final scheduled message of the sequence. Replies go to the founder.",
    variables: ["fullName", "businessName", "founderName", "signatureBlock"],
    subject: "One year 🌻 — thank you for trusting MartPoint, {{fullName}}",
    text: `Dear {{fullName}},

One year ago today, {{businessName}} took a leap of faith and chose MartPoint.

Today, exactly one year later, I want to do the simple thing most software companies never do:

Thank you. Truly.

A year of your mornings opened with our login screen. A year of "how far is sales today?" answered in seconds. A year of stock counted, receipts printed, and closing balances squared — and somewhere in there, a year of you trusting us with the heartbeat of {{businessName}}.

That trust is the reason MartPoint exists. Not invoices. Not features. You.

🌻 Happy one year, {{businessName}}.

From this point, you'll never need to wait for a calendar to reach me — my inbox is always open, and it stays that way. If we've ever fallen short, today is a beautiful day to tell me, and if we've made you smile, today is a beautiful day to tell someone else.

With gratitude that fits in no email,
{{founderName}}
Founder, MartPoint`,
    html: founderCheckinEmailHtml(
      `<p style="font-size:18px;font-weight:600;margin:0 0 16px;">Dear {{fullName}},</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;">One year ago today, {{businessName}} took a leap of faith and chose MartPoint.</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;">Today, exactly one year later, I want to do the simple thing most software companies never do:</p>
              <p style="font-size:17px;line-height:1.7;margin:0 0 16px;color:#111827;font-weight:600;">Thank you. Truly.</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;">A year of your mornings opened with our login screen. A year of "how far is sales today?" answered in seconds. A year of stock counted, receipts printed, and closing balances squared — and somewhere in there, a year of you trusting us with the heartbeat of {{businessName}}.</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;">That trust is the reason MartPoint exists. Not invoices. Not features. <em>You.</em></p>
              <p style="font-size:16px;line-height:1.7;margin:0 0 16px;color:#111827;font-weight:600;">🌻 Happy one year, {{businessName}}.</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;">From this point, you'll never need to wait for a calendar to reach me — <a href="mailto:ralph@martpoint.com.ng" style="color:#0057FF;text-decoration:underline;">my inbox is always open</a>, and it stays that way. If we've ever fallen short, today is a beautiful day to tell me; and if we've made you smile, today is a beautiful day to tell someone else.</p>
              <p style="font-size:15px;line-height:1.7;margin:0;color:#374151;">With gratitude that fits in no email,</p>`,
      { title: "One year — thank you", signoff: "{{founderName}} · Founder, MartPoint", cardScript: "Thank you" }
    ),
  },
  {
    key: "client_dormant",
    label: "Founder Note — No Recent Check-In",
    description: "Gentle founder note sent when an install that used to report activity has not sent a check-in for 30 days. Never claims the client stopped using MartPoint; only that no recent check-in was received. Sent once per quiet period; the clock resets on the next check-in. Replies go to the founder.",
    variables: ["fullName", "businessName", "founderName", "signatureBlock"],
    subject: "{{fullName}}, we haven't received a recent check-in — is everything okay?",
    text: `Dear {{fullName}},

It's {{founderName}}, founder of MartPoint. This note is a little different from my usual check-ins — we simply haven't received a recent check-in from {{businessName}}'s MartPoint, and I wanted to reach out personally rather than leave it to a dashboard.

So the only question I have is a human one: is everything okay?

Quiet spells happen for a hundred ordinary reasons — a busy season, a holiday, a change of staff, a network that has been acting up, or a feature that stopped feeling right. Sometimes it's none of those and it just got busy. I genuinely want to know which it is for {{businessName}}, because whatever it is, there is a person on my side who can act on it — me.

If everything is fine and you'll be back when things settle, this email needs no reply at all. If something is in the way — confusing, broken, unfair, or simply missing — reply directly to this email. It lands in my personal inbox, and I'll see it.

Either way, thank you for letting MartPoint carry a piece of {{businessName}}'s weight. My door — and this inbox — stays open.

With gratitude,
{{founderName}}
Founder, MartPoint`,
    html: founderCheckinEmailHtml(
      `<p style="font-size:18px;font-weight:600;margin:0 0 16px;">Dear {{fullName}},</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;">It's <strong>{{founderName}}</strong>, founder of MartPoint. This note is a little different from my usual check-ins — we simply <strong>haven't received a recent check-in</strong> from {{businessName}}'s MartPoint, and I wanted to reach out personally rather than leave it to a dashboard.</p>
              <p style="font-size:16px;line-height:1.7;margin:0 0 16px;color:#111827;font-weight:600;">So the only question I have is a human one: is everything okay?</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;">Quiet spells happen for a hundred ordinary reasons — a busy season, a holiday, a change of staff, a network that has been acting up, or a feature that stopped feeling right. I genuinely want to know which it is for {{businessName}}, because whatever it is, there is a person on my side who can act on it — me.</p>
              <p style="font-size:15px;line-height:1.7;margin:0 0 16px;color:#374151;">If everything is fine and you'll be back when things settle, this email needs no reply at all. If something is in the way — confusing, broken, unfair, or simply missing — <a href="mailto:ralph@martpoint.com.ng" style="color:#0057FF;text-decoration:underline;">reply directly to this email</a>. It lands in my personal inbox, and I'll see it.</p>
              <p style="font-size:15px;line-height:1.7;margin:0;color:#374151;">Either way, thank you for letting MartPoint carry a piece of {{businessName}}'s weight. My door — and this inbox — stays open.</p>`,
      { title: "Checking in on you", signoff: "{{founderName}} · Founder, MartPoint", cardScript: "Thinking of you" }
    ),
  },
  {
    key: "partner_installation_handover",
    label: "Partner Installation Handover",
    description: "Sent by an implementation partner to a client after installing and setting up their MartPoint store — shares the store URL and the login created during installation. Installation guides can be attached. Note: a custom message entered in the portal overrides this body.",
    variables: ["contactName", "businessName", "partnerName", "softwareUrl", "adminUsername", "tempPassword", "messageBlock", "supportBlock"],
    subject: "Your MartPoint store is ready — {{businessName}}",
    text: `Hi {{contactName}},

Great news — {{partnerName}}, a certified MartPoint implementation partner, has finished installing and setting up MartPoint for {{businessName}}.

Your Access Details

Store / Login URL: {{softwareUrl}}
Admin Username/Email: {{adminUsername}}
Temporary Password: {{tempPassword}}

For security, please sign in and change this temporary password as soon as possible, and do not share your login credentials with anyone who is not authorised to access your business account.

{{messageBlock}}If an installation guide is attached to this email, please keep it handy — it walks you through the essentials of running your new store.

{{supportBlock}}We appreciate your patronage.

Best regards,
{{partnerName}}
MartPoint Partner`,
    html: brandedEmailHtml(
      `<p style="font-size:18px;font-weight:600;margin:0 0 16px;">Hi {{contactName}},</p>
              <p style="font-size:15px;line-height:1.6;margin:0 0 24px;color:#374151;">
                Great news — <strong>{{partnerName}}</strong>, a certified MartPoint implementation partner, has finished installing and setting up MartPoint for <strong>{{businessName}}</strong>.
              </p>
              <p style="font-size:12px;text-transform:uppercase;letter-spacing:1px;color:#6b7280;margin:0 0 12px;">Your access details</p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f9fafb;border-radius:8px;margin:0 0 24px;">
                <tr><td style="padding:16px;">
                  <p style="font-size:14px;color:#6b7280;margin:0 0 4px;">Store / Login URL</p>
                  <p style="font-size:15px;font-weight:600;color:#0057FF;margin:0 0 12px;word-break:break-all;">{{softwareUrl}}</p>
                  <p style="font-size:14px;color:#6b7280;margin:0 0 4px;">Admin Username / Email</p>
                  <p style="font-size:15px;font-weight:600;color:#111827;margin:0 0 12px;">{{adminUsername}}</p>
                  <p style="font-size:14px;color:#6b7280;margin:0 0 4px;">Temporary Password</p>
                  <p style="font-size:15px;font-weight:600;color:#111827;margin:0;">{{tempPassword}}</p>
                </td></tr>
              </table>
              <p style="font-size:14px;line-height:1.6;color:#374151;margin:0 0 16px;">For security, please sign in and change this temporary password as soon as possible, and do not share your login credentials with anyone who is not authorised to access your business account.</p>
              <div style="font-size:14px;line-height:1.6;color:#374151;margin:0 0 16px;">{{messageBlock}}</div>
              <p style="font-size:14px;line-height:1.6;color:#374151;margin:0 0 16px;">If an installation guide is attached to this email, please keep it handy — it walks you through the essentials of running your new store.</p>
              <div style="font-size:14px;line-height:1.6;color:#374151;margin:0 0 16px;">{{supportBlock}}</div>
              <p style="font-size:14px;line-height:1.6;color:#374151;margin:0;">We appreciate your patronage.</p>`,
      { eyebrow: "Partner Programme", title: "Your store is ready", signoff: "{{partnerName}} · MartPoint Partner" }
    ),
  },
  {
    key: "support_magic_link",
    label: "Support Sign-in Link",
    description: "Magic-link email for the customer support portal.",
    variables: ["contactName", "businessName", "link"],
    subject: "Your MartPoint Support sign-in link",
    text: `Hi {{contactName}},

Click the link below to sign in to the MartPoint customer support portal for {{businessName}}:

{{link}}

This link expires in 15 minutes and can only be used from this device.
If you did not request this link, you can ignore this email.`,
    html: brandedEmailHtml(
      `<p style="font-size:18px;font-weight:600;margin:0 0 16px;">Hi {{contactName}},</p>
              <p style="font-size:15px;line-height:1.6;margin:0 0 24px;color:#374151;">Click the button below to sign in to the MartPoint customer support portal for <strong>{{businessName}}</strong>.</p>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 24px;">
                <tr><td style="border-radius:8px;background-color:#0057FF;text-align:center;"><a href="{{link}}" target="_blank" style="display:inline-block;padding:14px 32px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px;">Sign in to Support</a></td></tr>
              </table>
              <p style="font-size:13px;line-height:1.5;margin:0 0 16px;color:#6b7280;word-break:break-all;">Or copy and paste this link: <a href="{{link}}" style="color:#0057FF;text-decoration:underline;">{{link}}</a></p>
              <p style="font-size:13px;line-height:1.5;margin:0;color:#6b7280;">This link expires in 15 minutes and can only be used from this device. If you did not request this link, you can ignore this email.</p>`,
      { eyebrow: "Support", title: "Your sign-in link", signoff: "MartPoint Support" }
    ),
  },
  {
    key: "quotation_subject",
    label: "Quotation Email — Subject",
    description: "Subject line for quotation emails (the quotation body is generated from the quote line items).",
    variables: ["quoteNumber", "titleBlock"],
    subject: "Quotation {{quoteNumber}}{{titleBlock}} from MartPoint",
    text: "",
  },
  {
    key: "quotation_revised_subject",
    label: "Revised Quotation Email — Subject",
    description: "Subject line for the email sent to a lead when their change request is approved and a revised quote is issued.",
    variables: ["quoteNumber", "titleBlock"],
    subject: "Revised Quotation {{quoteNumber}}{{titleBlock}} from MartPoint",
    text: "",
  },
  {
    key: "quotation_revised",
    label: "Revised Quotation (client)",
    description: "Sent to a lead when admin approves their change request and issues a revised quotation.",
    variables: ["fullName", "quoteNumber", "publicUrl"],
    subject: "Your MartPoint quotation has been revised",
    text: `Hi {{fullName}},

Your requested changes to quotation {{quoteNumber}} have been reviewed and a revised quotation is ready for you.

View your revised quotation here:
{{publicUrl}}

If you have any questions, reply to this email.

Best regards,
MartPoint Sales Team`,
    html: brandedEmailHtml(
      `<p style="font-size:18px;font-weight:600;margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px;line-height:1.6;margin:0 0 24px;color:#374151;">Your requested changes to quotation <strong>{{quoteNumber}}</strong> have been reviewed and a revised quotation is ready for you.</p>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 24px;">
                <tr><td style="border-radius:8px;background-color:#0057FF;text-align:center;"><a href="{{publicUrl}}" target="_blank" style="display:inline-block;padding:14px 32px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px;">View Revised Quotation</a></td></tr>
              </table>
              <p style="font-size:13px;line-height:1.5;margin:0 0 16px;color:#6b7280;word-break:break-all;">Or copy and paste this link: <a href="{{publicUrl}}" style="color:#0057FF;text-decoration:underline;">{{publicUrl}}</a></p>
              <p style="font-size:13px;line-height:1.5;margin:0;color:#6b7280;">If you have any questions, reply to this email.</p>`,
      { eyebrow: "Sales", title: "Revised quotation", signoff: "MartPoint Sales Team" }
    ),
  },
  {
    key: "quote_change_request_received",
    label: "Quote Change Request (internal)",
    description: "Internal notification when a lead submits a change request or counter-offer on a quotation. Recipient is controlled by the quote_change_request email route.",
    variables: ["quoteNumber", "leadName", "businessName", "requestType", "clientNote", "adminUrl"],
    subject: "Quote change request — {{quoteNumber}} ({{requestType}})",
    text: `A lead has submitted a change request on a quotation.

Quote: {{quoteNumber}}
Lead: {{leadName}} — {{businessName}}
Request type: {{requestType}}

Client note:
{{clientNote}}

Review and resolve it in the Control Centre:
{{adminUrl}}`,
  },
  {
    key: "quote_declined_client",
    label: "Quote Declined (client)",
    description: "Sent to the lead when they decline a quotation.",
    variables: ["fullName", "quoteNumber", "title", "total", "publicUrl"],
    subject: "Quotation {{quoteNumber}} declined",
    text: `Hi {{fullName}},

We have received your response and noted that you have declined quotation {{quoteNumber}} ({{total}}).

Title: {{title}}

If anything changes or you would like to discuss alternative options, reply to this email or contact us.

Best regards,
MartPoint Sales Team`,
    html: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Quotation declined</title>
</head>
<body style="margin:0; padding:0; background-color:#f5f6f7; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color:#111827;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f5f6f7; padding:40px 0;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="background-color:#ffffff; border-radius:12px; overflow:hidden; box-shadow:0 4px 24px rgba(0,0,0,0.06); max-width:600px; width:100%;">
          <tr>
            <td style="padding:48px 40px 32px; text-align:center; background:linear-gradient(135deg, #0057FF 0%, #003BB3 100%);">
              <div style="color:#ffffff; font-size:24px; font-weight:700; letter-spacing:-0.5px;">MartPoint</div>
              <div style="color:#E0EAFF; font-size:12px; text-transform:uppercase; letter-spacing:2px; margin-top:6px;">Sales</div>
            </td>
          </tr>
          <tr>
            <td style="padding:40px;">
              <p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                We have received your response and noted that you have declined quotation <strong>{{quoteNumber}}</strong> ({{total}}).
              </p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                Title: {{title}}
              </p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                If anything changes or you would like to discuss alternative options, reply to this email or contact us.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 40px; background-color:#f9fafb; text-align:center; border-top:1px solid #e5e7eb;">
              <p style="font-size:12px; color:#6b7280; margin:0;">Best regards,<br/><strong>MartPoint Sales Team</strong></p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`,
  },
  {
    key: "quote_declined_team",
    label: "Quote Declined (internal)",
    description: "Internal notification when a lead declines a quotation. Recipient is controlled by the quote_declined email route.",
    variables: ["quoteNumber", "title", "fullName", "businessName", "email", "adminUrl"],
    subject: "Quotation {{quoteNumber}} was declined",
    text: `A lead has declined a quotation.

Quote: {{quoteNumber}}
Title: {{title}}
Lead: {{fullName}} — {{businessName}}
Email: {{email}}

Review the quotation in the Control Centre:
{{adminUrl}}`,
    html: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Quotation declined</title>
</head>
<body style="margin:0; padding:0; background-color:#f5f6f7; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color:#111827;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f5f6f7; padding:40px 0;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="background-color:#ffffff; border-radius:12px; overflow:hidden; box-shadow:0 4px 24px rgba(0,0,0,0.06); max-width:600px; width:100%;">
          <tr>
            <td style="padding:48px 40px 32px; text-align:center; background:linear-gradient(135deg, #0057FF 0%, #003BB3 100%);">
              <div style="color:#ffffff; font-size:24px; font-weight:700; letter-spacing:-0.5px;">MartPoint</div>
              <div style="color:#E0EAFF; font-size:12px; text-transform:uppercase; letter-spacing:2px; margin-top:6px;">Partner Programme</div>
            </td>
          </tr>
          <tr>
            <td style="padding:40px;">
              <p style="font-size:18px; font-weight:600; margin:0 0 16px;">Quotation declined</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                A lead has declined quotation <strong>{{quoteNumber}}</strong>.
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f9fafb; border-radius:8px; margin:0 0 24px;">
                <tr>
                  <td style="padding:16px;">
                    <p style="font-size:14px; color:#6b7280; margin:0 0 4px;">Title</p>
                    <p style="font-size:15px; font-weight:600; color:#111827; margin:0;">{{title}}</p>
                    <p style="font-size:14px; color:#6b7280; margin:12px 0 4px;">Lead</p>
                    <p style="font-size:15px; font-weight:600; color:#111827; margin:0;">{{fullName}} — {{businessName}}</p>
                    <p style="font-size:14px; color:#6b7280; margin:12px 0 4px;">Email</p>
                    <p style="font-size:15px; font-weight:600; color:#111827; margin:0;">{{email}}</p>
                  </td>
                </tr>
              </table>
              <p style="font-size:15px; line-height:1.6; margin:0; color:#374151;">
                <a href="{{adminUrl}}" style="color:#0057FF; text-decoration:underline;">Review the quotation in the Control Centre</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`,
  },
  {
    key: "lead_questionnaire",
    label: "Lead Requirements Questionnaire",
    description: "Sent to a lead before a quotation is issued. Contains a unique per-client questionnaire link.",
    variables: ["fullName", "businessName", "questionnaireLink"],
    subject: "MartPoint Requirements Questionnaire — {{businessName}}",
    text: `Hi {{fullName}},

To prepare an accurate quote for {{businessName}}, please complete this short requirements questionnaire:

{{questionnaireLink}}

It only takes a few minutes and the details you provide will help us tailor the right MartPoint package for your business.

Best regards,
MartPoint Sales Team`,
    html: brandedEmailHtml(
      `<p style="font-size:18px;font-weight:600;margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px;line-height:1.6;margin:0 0 24px;color:#374151;">To prepare an accurate quote for <strong>{{businessName}}</strong>, please complete this short requirements questionnaire.</p>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 24px;">
                <tr><td style="border-radius:8px;background-color:#0057FF;text-align:center;"><a href="{{questionnaireLink}}" target="_blank" style="display:inline-block;padding:14px 32px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px;">Start Questionnaire</a></td></tr>
              </table>
              <p style="font-size:13px;line-height:1.5;margin:0 0 16px;color:#6b7280;word-break:break-all;">Or copy and paste this link: <a href="{{questionnaireLink}}" style="color:#0057FF;text-decoration:underline;">{{questionnaireLink}}</a></p>
              <p style="font-size:13px;line-height:1.5;margin:0;color:#6b7280;">It only takes a few minutes and the details you provide will help us tailor the right MartPoint package for your business.</p>`,
      { eyebrow: "Sales", title: "Requirements questionnaire", signoff: "MartPoint Sales Team" }
    ),
  },
  {
    key: "lead_additional_questions",
    label: "Lead Additional Questions",
    description: "Short follow-up questions sent to a lead after their initial requirements questionnaire was submitted.",
    variables: ["fullName", "businessName", "questionsLink"],
    subject: "A few additional questions — {{businessName}}",
    text: `Hi {{fullName}},

Thanks for completing our requirements questionnaire for {{businessName}}. To finalise your quote, we just need answers to a few additional questions:

{{questionsLink}}

This will only take a couple of minutes — you don't need to fill the full questionnaire again.

Best regards,
MartPoint Sales Team`,
    html: brandedEmailHtml(
      `<p style="font-size:18px;font-weight:600;margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px;line-height:1.6;margin:0 0 24px;color:#374151;">Thanks for completing our requirements questionnaire for <strong>{{businessName}}</strong>. To finalise your quote, we just need answers to a few additional questions.</p>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 24px;">
                <tr><td style="border-radius:8px;background-color:#0057FF;text-align:center;"><a href="{{questionsLink}}" target="_blank" style="display:inline-block;padding:14px 32px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px;">Answer Questions</a></td></tr>
              </table>
              <p style="font-size:13px;line-height:1.5;margin:0 0 16px;color:#6b7280;word-break:break-all;">Or copy and paste this link: <a href="{{questionsLink}}" style="color:#0057FF;text-decoration:underline;">{{questionsLink}}</a></p>
              <p style="font-size:13px;line-height:1.5;margin:0;color:#6b7280;">This will only take a couple of minutes — you don't need to fill the full questionnaire again.</p>`,
      { eyebrow: "Sales", title: "A few more questions", signoff: "MartPoint Sales Team" }
    ),
  },
  {
    key: "customer_feedback",
    label: "Customer Feedback (internal)",
    description: "Internal notification when a customer submits a rating. Recipient is controlled by the customer_feedback email route.",
    variables: ["fullName", "businessName", "average", "mood", "comment", "ratingsList"],
    subject: "Customer Feedback: {{fullName}} — {{average}}/5",
    text: `New customer feedback submitted.

Customer: {{fullName}}
Business: {{businessName}}
Average rating: {{average}}/5
Mood: {{mood}}

Ratings:
{{ratingsList}}

Comment: {{comment}}`,
  },
  {
    key: "meeting_invite",
    label: "Meeting / Demo Invite (lead)",
    description: "Sent to a lead when an admin invites them to pick a time for a call or demo.",
    variables: ["fullName", "businessNameBlock", "title", "durationMinutes", "bookingUrl"],
    subject: "{{title}} — pick a time that suits you",
    text: `Hi {{fullName}},

Thanks for your interest in MartPoint{{businessNameBlock}}. We'd love to walk you through it on a short {{durationMinutes}}-minute video call (Google Meet).

Pick a time that works best for you:
{{bookingUrl}}

Once you confirm, you'll get a calendar invite with the Google Meet link.

Note: our calls may be recorded and transcribed for notes.

If none of the times work, just reply to this email and we'll sort something out.

Best regards,
MartPoint Sales Team`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                Thanks for your interest in MartPoint{{businessNameBlock}}. We'd love to walk you through it on a short <strong>{{durationMinutes}}-minute</strong> video call (Google Meet).
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f9fafb; border-radius:8px; margin:0 0 24px;">
                <tr>
                  <td style="padding:16px;">
                    <p style="font-size:14px; color:#6b7280; margin:0 0 4px;">Meeting</p>
                    <p style="font-size:15px; font-weight:600; color:#111827; margin:0;">{{title}}</p>
                    <p style="font-size:14px; color:#6b7280; margin:12px 0 4px;">Length</p>
                    <p style="font-size:15px; font-weight:600; color:#111827; margin:0;">{{durationMinutes}} minutes · Google Meet</p>
                  </td>
                </tr>
              </table>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                Pick a time that works best for you:
              </p>
              <p style="margin:0 0 24px; text-align:center;">
                <a href="{{bookingUrl}}" style="display:inline-block; background-color:#0057FF; color:#ffffff; text-decoration:none; padding:14px 28px; border-radius:8px; font-size:15px; font-weight:600;">Choose a time</a>
              </p>
              <p style="font-size:12px; line-height:1.6; margin:0 0 24px; color:#6b7280;">
                Or copy this link: <a href="{{bookingUrl}}" style="color:#0057FF; text-decoration:underline;">{{bookingUrl}}</a>
              </p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 8px; color:#374151;">
                Once you confirm, you'll get a calendar invite with the Google Meet link.
              </p>
              <p style="font-size:12px; line-height:1.6; margin:0 0 8px; color:#6b7280;">
                Note: our calls may be recorded and transcribed for notes.
              </p>
              <p style="font-size:15px; line-height:1.6; margin:0; color:#374151;">
                If none of the times work, just reply to this email and we'll sort something out.
              </p>`,
      { eyebrow: "Sales", title: "Meeting invitation", signoff: "MartPoint Sales Team" },
    ),
  },
  {
    key: "meeting_confirmation",
    label: "Meeting Confirmation (lead)",
    description: "Sent to a lead once a meeting time is confirmed — by the lead picking a slot or by self-booking a demo.",
    variables: ["fullName", "title", "when", "durationMinutes", "joinLine", "joinBlock", "detailsUrl"],
    subject: "Confirmed: {{title}} — {{when}}",
    text: `Hi {{fullName}},

You're booked! Here are the details:

{{title}}
{{when}}
{{durationMinutes}} minutes

{{joinLine}}

Our call may be recorded and transcribed for notes.

You can revisit the details anytime at {{detailsUrl}}. Need to change the time? Just reply to this email.

Best regards,
MartPoint Sales Team`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                You're booked! Here are the details:
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f9fafb; border-radius:8px; margin:0 0 24px;">
                <tr>
                  <td style="padding:16px;">
                    <p style="font-size:15px; font-weight:600; color:#111827; margin:0 0 8px;">{{title}}</p>
                    <p style="font-size:15px; color:#111827; margin:0 0 4px;">{{when}}</p>
                    <p style="font-size:14px; color:#6b7280; margin:0;">{{durationMinutes}} minutes · Google Meet</p>
                  </td>
                </tr>
              </table>
              {{joinBlock}}
              <p style="font-size:12px; line-height:1.6; margin:0 0 16px; color:#6b7280;">
                Our call may be recorded and transcribed for notes.
              </p>
              <p style="font-size:12px; line-height:1.6; margin:0; color:#6b7280;">
                Details: <a href="{{detailsUrl}}" style="color:#0057FF; text-decoration:underline;">{{detailsUrl}}</a> — need to change the time? Just reply to this email.
              </p>`,
      { eyebrow: "Sales", title: "Meeting confirmed", signoff: "MartPoint Sales Team" },
    ),
  },
  {
    key: "meeting_rescheduled",
    label: "Meeting Rescheduled (lead)",
    description: "Sent to a lead when an admin moves a confirmed meeting to a new time.",
    variables: ["fullName", "title", "when", "durationMinutes", "joinLine", "joinBlock", "detailsUrl"],
    subject: "Rescheduled: {{title}} — {{when}}",
    text: `Hi {{fullName}},

Your meeting has been moved. Here are the new details:

{{title}}
{{when}}
{{durationMinutes}} minutes

{{joinLine}}

Our call may be recorded and transcribed for notes.

You can revisit the details anytime at {{detailsUrl}}. Need to change the time again? Just reply to this email.

Best regards,
MartPoint Sales Team`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                Your meeting has been moved. Here are the new details:
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f9fafb; border-radius:8px; margin:0 0 24px;">
                <tr>
                  <td style="padding:16px;">
                    <p style="font-size:15px; font-weight:600; color:#111827; margin:0 0 8px;">{{title}}</p>
                    <p style="font-size:15px; color:#111827; margin:0 0 4px;">{{when}}</p>
                    <p style="font-size:14px; color:#6b7280; margin:0;">{{durationMinutes}} minutes · Google Meet</p>
                  </td>
                </tr>
              </table>
              {{joinBlock}}
              <p style="font-size:12px; line-height:1.6; margin:0 0 16px; color:#6b7280;">
                Our call may be recorded and transcribed for notes.
              </p>
              <p style="font-size:12px; line-height:1.6; margin:0; color:#6b7280;">
                Details: <a href="{{detailsUrl}}" style="color:#0057FF; text-decoration:underline;">{{detailsUrl}}</a> — need to change the time again? Just reply to this email.
              </p>`,
      { eyebrow: "Sales", title: "Meeting rescheduled", signoff: "MartPoint Sales Team" },
    ),
  },
  {
    key: "meeting_summary",
    label: "Meeting Summary / Notes (lead)",
    description: "Sent to a lead when an admin shares the AI-generated summary and action items after a call.",
    variables: ["fullName", "title", "when", "summary", "summaryHtml", "actionItemsText", "actionItemsBlock", "linksText", "linksBlock"],
    subject: "Notes from our call — {{title}}",
    text: `Hi {{fullName}},

Thanks for your time on "{{title}}"{{when}}. Here's a quick recap:

{{summary}}

{{actionItemsText}}

{{linksText}}

Anything we missed or want to follow up on? Just reply to this email.

Best regards,
MartPoint Sales Team`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                Thanks for your time on <strong>{{title}}</strong>{{when}}. Here's a quick recap of what we discussed:
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f9fafb; border-radius:8px; margin:0 0 24px;">
                <tr>
                  <td style="padding:16px;">
                    <p style="font-size:14px; color:#6b7280; margin:0 0 6px;">Summary</p>
                    <p style="font-size:14px; line-height:1.6; color:#111827; margin:0;">{{summaryHtml}}</p>
                  </td>
                </tr>
              </table>
              {{actionItemsBlock}}
              {{linksBlock}}
              <p style="font-size:15px; line-height:1.6; margin:0; color:#374151;">
                Anything we missed or want to follow up on? Just reply to this email.
              </p>`,
      { eyebrow: "Sales", title: "Meeting notes", signoff: "MartPoint Sales Team" },
    ),
  },
  {
    key: "career_application_received",
    label: "Careers: Application Received",
    description: "Confirmation sent to an applicant right after submitting a vacancy application.",
    variables: ["fullName", "reference", "vacancyTitle", "statusUrl", "confirmationMessage", "confirmationMessageHtml"],
    subject: "Application received — {{vacancyTitle}} ({{reference}})",
    text: `Hi {{fullName}},

{{confirmationMessage}}

Application reference: {{reference}}

You can check your application status anytime at:
{{statusUrl}}

Best regards,
MartPoint Careers Team`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              {{confirmationMessageHtml}}
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f9fafb; border-radius:8px; margin:0 0 24px;">
                <tr>
                  <td style="padding:16px;">
                    <p style="font-size:14px; color:#6b7280; margin:0 0 4px;">Application reference</p>
                    <p style="font-size:17px; font-weight:700; color:#111827; margin:0; letter-spacing:0.5px;">{{reference}}</p>
                  </td>
                </tr>
              </table>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 24px;">
                <tr>
                  <td style="border-radius:8px; background-color:#0057FF; text-align:center;">
                    <a href="{{statusUrl}}" target="_blank" style="display:inline-block; padding:14px 32px; font-size:15px; font-weight:600; color:#ffffff; text-decoration:none; border-radius:8px;">Check Application Status</a>
                  </td>
                </tr>
              </table>
              <p style="font-size:13px; line-height:1.5; margin:0; color:#6b7280;">
                You will need your application reference and the email you applied with.
              </p>`,
      { eyebrow: "Careers", title: "Application received", signoff: "MartPoint Careers Team" }
    ),
  },
  {
    key: "career_application_admin",
    label: "Careers: Application Received (internal)",
    description: "Internal notification to the careers team when a new application arrives.",
    variables: ["fullName", "reference", "email", "vacancyTitle"],
    subject: "New application — {{vacancyTitle}} ({{reference}})",
    text: `A new careers application was submitted.

Vacancy: {{vacancyTitle}}
Reference: {{reference}}
Applicant: {{fullName}}
Email: {{email}}

Review it in the Control Centre under Careers → Applications.`,
  },
  {
    key: "career_shortlisted",
    label: "Careers: Shortlisted",
    description: "Sent when an applicant is shortlisted for a vacancy.",
    variables: ["fullName", "reference", "vacancyTitle", "statusUrl"],
    subject: "You have been shortlisted — {{vacancyTitle}}",
    text: `Hi {{fullName}},

Good news — your application for {{vacancyTitle}} (reference {{reference}}) has been shortlisted.

Our team will contact you with next steps. You can check your status anytime at:
{{statusUrl}}

Best regards,
MartPoint Careers Team`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 16px; color:#374151;">
                Good news — your application for <strong>{{vacancyTitle}}</strong> ({{reference}}) has been shortlisted.
              </p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                Our team will contact you with next steps.
              </p>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto;">
                <tr>
                  <td style="border-radius:8px; background-color:#0057FF; text-align:center;">
                    <a href="{{statusUrl}}" target="_blank" style="display:inline-block; padding:14px 32px; font-size:15px; font-weight:600; color:#ffffff; text-decoration:none; border-radius:8px;">Check Status</a>
                  </td>
                </tr>
              </table>`,
      { eyebrow: "Careers", title: "Shortlisted", signoff: "MartPoint Careers Team" }
    ),
  },
  {
    key: "career_assessment_invite",
    label: "Careers: Assessment Invitation",
    description: "Sent when an applicant is invited to an assessment.",
    variables: ["fullName", "reference", "vacancyTitle", "assessmentName", "assessmentDetails"],
    subject: "Assessment invitation — {{vacancyTitle}}",
    text: `Hi {{fullName}},

You have been invited to complete an assessment for {{vacancyTitle}} (reference {{reference}}).

Assessment: {{assessmentName}}
{{assessmentDetails}}

Best regards,
MartPoint Careers Team`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                You have been invited to complete an assessment for <strong>{{vacancyTitle}}</strong> ({{reference}}).
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f9fafb; border-radius:8px;">
                <tr>
                  <td style="padding:16px;">
                    <p style="font-size:14px; color:#6b7280; margin:0 0 4px;">Assessment</p>
                    <p style="font-size:15px; font-weight:600; color:#111827; margin:0;">{{assessmentName}}</p>
                    <p style="font-size:14px; line-height:1.6; color:#374151; margin:12px 0 0;">{{assessmentDetails}}</p>
                  </td>
                </tr>
              </table>`,
      { eyebrow: "Careers", title: "Assessment invitation", signoff: "MartPoint Careers Team" }
    ),
  },
  {
    key: "career_selected",
    label: "Careers: Selection Notification",
    description: "Sent when an applicant is selected for a role.",
    variables: ["fullName", "reference", "vacancyTitle", "nextSteps"],
    subject: "Congratulations — {{vacancyTitle}}",
    text: `Hi {{fullName}},

Congratulations — you have been selected for {{vacancyTitle}} (reference {{reference}}).

{{nextSteps}}

Best regards,
MartPoint Careers Team`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 16px; color:#374151;">
                Congratulations — you have been selected for <strong>{{vacancyTitle}}</strong> ({{reference}}).
              </p>
              <p style="font-size:15px; line-height:1.6; margin:0; color:#374151;">{{nextSteps}}</p>`,
      { eyebrow: "Careers", title: "Selected", signoff: "MartPoint Careers Team" }
    ),
  },
  {
    key: "career_reserve",
    label: "Careers: Reserve List",
    description: "Sent when an applicant is placed on the reserve list.",
    variables: ["fullName", "reference", "vacancyTitle"],
    subject: "Application update — {{vacancyTitle}}",
    text: `Hi {{fullName}},

Thank you for applying for {{vacancyTitle}} (reference {{reference}}).

You have been placed on our reserve list. We may contact you if a place opens up or a similar role becomes available.

Best regards,
MartPoint Careers Team`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 16px; color:#374151;">
                Thank you for applying for <strong>{{vacancyTitle}}</strong> ({{reference}}).
              </p>
              <p style="font-size:15px; line-height:1.6; margin:0; color:#374151;">
                You have been placed on our reserve list. We may contact you if a place opens up or a similar role becomes available.
              </p>`,
      { eyebrow: "Careers", title: "Application update", signoff: "MartPoint Careers Team" }
    ),
  },
  {
    key: "career_rejection",
    label: "Careers: Rejection / Closure",
    description: "Sent when an application is not taken forward.",
    variables: ["fullName", "reference", "vacancyTitle"],
    subject: "Application update — {{vacancyTitle}}",
    text: `Hi {{fullName}},

Thank you for your interest in {{vacancyTitle}} (reference {{reference}}) and for the time you invested in applying.

After careful review, we will not be moving forward with your application for this role. We encourage you to join our Talent Pool and apply for future openings.

Best regards,
MartPoint Careers Team`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 16px; color:#374151;">
                Thank you for your interest in <strong>{{vacancyTitle}}</strong> ({{reference}}) and for the time you invested in applying.
              </p>
              <p style="font-size:15px; line-height:1.6; margin:0; color:#374151;">
                After careful review, we will not be moving forward with your application for this role. We encourage you to join our Talent Pool and apply for future openings.
              </p>`,
      { eyebrow: "Careers", title: "Application update", signoff: "MartPoint Careers Team" }
    ),
  },
  {
    key: "career_deployment_invite",
    label: "Careers: Deployment Invitation",
    description: "Sent when a field worker is invited to a deployment.",
    variables: ["fullName", "deploymentName", "location", "dates", "details"],
    subject: "Deployment invitation — {{deploymentName}}",
    text: `Hi {{fullName}},

You have been invited to a MartPoint field deployment: {{deploymentName}}.

Location: {{location}}
Dates: {{dates}}
{{details}}

Please confirm your availability by replying to this email.

Best regards,
MartPoint Careers Team`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                You have been invited to a MartPoint field deployment: <strong>{{deploymentName}}</strong>.
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f9fafb; border-radius:8px;">
                <tr>
                  <td style="padding:16px;">
                    <p style="font-size:14px; color:#6b7280; margin:0 0 4px;">Location</p>
                    <p style="font-size:15px; font-weight:600; color:#111827; margin:0 0 12px;">{{location}}</p>
                    <p style="font-size:14px; color:#6b7280; margin:0 0 4px;">Dates</p>
                    <p style="font-size:15px; font-weight:600; color:#111827; margin:0 0 12px;">{{dates}}</p>
                    <p style="font-size:14px; line-height:1.6; color:#374151; margin:0;">{{details}}</p>
                  </td>
                </tr>
              </table>`,
      { eyebrow: "Careers", title: "Deployment invitation", signoff: "MartPoint Careers Team" }
    ),
  },
  {
    key: "career_deployment_reminder",
    label: "Careers: Deployment Reminder",
    description: "Reminder sent before a deployment starts.",
    variables: ["fullName", "deploymentName", "location", "dates"],
    subject: "Reminder — {{deploymentName}}",
    text: `Hi {{fullName}},

This is a reminder about your upcoming deployment: {{deploymentName}}.

Location: {{location}}
Dates: {{dates}}

Best regards,
MartPoint Careers Team`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                This is a reminder about your upcoming deployment: <strong>{{deploymentName}}</strong>.
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f9fafb; border-radius:8px;">
                <tr>
                  <td style="padding:16px;">
                    <p style="font-size:14px; color:#6b7280; margin:0 0 4px;">Location</p>
                    <p style="font-size:15px; font-weight:600; color:#111827; margin:0 0 12px;">{{location}}</p>
                    <p style="font-size:14px; color:#6b7280; margin:0 0 4px;">Dates</p>
                    <p style="font-size:15px; font-weight:600; color:#111827; margin:0;">{{dates}}</p>
                  </td>
                </tr>
              </table>`,
      { eyebrow: "Careers", title: "Deployment reminder", signoff: "MartPoint Careers Team" }
    ),
  },
  {
    key: "career_talent_pool_welcome",
    label: "Careers: Talent Pool Welcome",
    description: "Sent when a candidate joins the talent pool.",
    variables: ["fullName", "reference"],
    subject: "You are in the MartPoint Talent Pool",
    text: `Hi {{fullName}},

Thank you for joining the MartPoint Talent Pool (reference {{reference}}).

We will contact you when a role matching your skills and location opens up.

Best regards,
MartPoint Careers Team`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 16px; color:#374151;">
                Thank you for joining the MartPoint Talent Pool.
              </p>
              <p style="font-size:15px; line-height:1.6; margin:0; color:#374151;">
                Your talent pool reference is <strong>{{reference}}</strong>. We will contact you when a role matching your skills and location opens up.
              </p>`,
      { eyebrow: "Careers", title: "Talent pool", signoff: "MartPoint Careers Team" }
    ),
  },
  {
    key: "career_under_review",
    label: "Careers: Under Review",
    description: "Sent when an application moves into active review.",
    variables: ["fullName", "reference", "vacancyTitle", "statusUrl"],
    subject: "Application update — {{vacancyTitle}}",
    text: `Hi {{fullName}},

Your application for {{vacancyTitle}} (reference {{reference}}) is now under active review by our hiring team.

You can check your status anytime at:
{{statusUrl}}

Best regards,
MartPoint Careers Team`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                Your application for <strong>{{vacancyTitle}}</strong> ({{reference}}) is now under active review by our hiring team.
              </p>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto;">
                <tr>
                  <td style="border-radius:8px; background-color:#0057FF; text-align:center;">
                    <a href="{{statusUrl}}" target="_blank" style="display:inline-block; padding:14px 32px; font-size:15px; font-weight:600; color:#ffffff; text-decoration:none; border-radius:8px;">Check Status</a>
                  </td>
                </tr>
              </table>`,
      { eyebrow: "Careers", title: "Application update", signoff: "MartPoint Careers Team" }
    ),
  },
  {
    key: "career_interview_invite",
    label: "Careers: Interview Invitation",
    description: "Interview invitation. Includes a join button when a video meeting link is set, or the venue when in person. An .ics calendar file is attached automatically.",
    variables: ["fullName", "reference", "vacancyTitle", "assessmentName", "interviewWhen", "durationMinutes", "joinLine", "joinBlock", "locationLine", "locationBlock", "notes", "statusUrl"],
    subject: "Interview invitation — {{vacancyTitle}}",
    text: `Hi {{fullName}},

You are invited to an interview for {{vacancyTitle}} (reference {{reference}}).

Interview: {{assessmentName}}
When: {{interviewWhen}}
Duration: {{durationMinutes}} minutes
{{joinLine}}{{locationLine}}
{{notes}}

If the time does not work for you, reply to this email and we will reschedule.

Best regards,
MartPoint Careers Team`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                You are invited to an interview for <strong>{{vacancyTitle}}</strong> ({{reference}}).
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f9fafb; border-radius:8px; margin:0 0 24px;">
                <tr>
                  <td style="padding:16px;">
                    <p style="font-size:14px; color:#6b7280; margin:0 0 4px;">Interview</p>
                    <p style="font-size:15px; font-weight:600; color:#111827; margin:0 0 12px;">{{assessmentName}}</p>
                    <p style="font-size:14px; color:#6b7280; margin:0 0 4px;">When</p>
                    <p style="font-size:15px; font-weight:600; color:#111827; margin:0 0 12px;">{{interviewWhen}} · {{durationMinutes}} minutes</p>
                    {{locationBlock}}
                  </td>
                </tr>
              </table>
              {{joinBlock}}
              <p style="font-size:14px; line-height:1.6; color:#374151; margin:0 0 16px;">{{notes}}</p>
              <p style="font-size:13px; line-height:1.5; color:#6b7280; margin:0;">
                A calendar invite is attached to this email. If the time does not work for you, reply to this email and we will reschedule.
              </p>`,
      { eyebrow: "Careers", title: "Interview invitation", signoff: "MartPoint Careers Team" }
    ),
  },
  {
    key: "career_offer_letter",
    label: "Careers: Offer Letter",
    description: "Formal offer letter sent to a selected candidate. Sent from the application detail page with role terms.",
    variables: ["fullName", "reference", "vacancyTitle", "employmentType", "location", "compensation", "startDate", "workScheduleLine", "workScheduleRow", "benefitsLine", "benefitsBlock", "termsText", "termsBlock", "responseNote", "statusUrl"],
    subject: "Your offer — {{vacancyTitle}} at MartPoint",
    text: `Hi {{fullName}},

Following your application for {{vacancyTitle}} (reference {{reference}}), we are pleased to offer you the role at MartPoint.

ROLE DETAILS
Position: {{vacancyTitle}}
Employment type: {{employmentType}}
Location: {{location}}
Compensation: {{compensation}}
Start date: {{startDate}}
{{workScheduleLine}}{{benefitsLine}}
{{termsText}}
{{responseNote}}

To accept this offer, reply to this email. If you have any questions about the terms, we are happy to discuss them.

Congratulations — we look forward to working with you.

Best regards,
MartPoint Careers Team`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                Following your application for <strong>{{vacancyTitle}}</strong> ({{reference}}), we are pleased to offer you the role at MartPoint.
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f9fafb; border-radius:8px; margin:0 0 24px;">
                <tr>
                  <td style="padding:16px;">
                    <p style="font-size:13px; font-weight:700; text-transform:uppercase; letter-spacing:0.05em; color:#6b7280; margin:0 0 12px;">Role details</p>
                    <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                      <tr><td style="font-size:14px; color:#6b7280; padding:2px 16px 2px 0;">Position</td><td style="font-size:14px; font-weight:600; color:#111827; padding:2px 0;">{{vacancyTitle}}</td></tr>
                      <tr><td style="font-size:14px; color:#6b7280; padding:2px 16px 2px 0;">Employment type</td><td style="font-size:14px; color:#111827; padding:2px 0;">{{employmentType}}</td></tr>
                      <tr><td style="font-size:14px; color:#6b7280; padding:2px 16px 2px 0;">Location</td><td style="font-size:14px; color:#111827; padding:2px 0;">{{location}}</td></tr>
                      <tr><td style="font-size:14px; color:#6b7280; padding:2px 16px 2px 0;">Compensation</td><td style="font-size:14px; color:#111827; padding:2px 0;">{{compensation}}</td></tr>
                      <tr><td style="font-size:14px; color:#6b7280; padding:2px 16px 2px 0;">Start date</td><td style="font-size:14px; color:#111827; padding:2px 0;">{{startDate}}</td></tr>
                      {{workScheduleRow}}
                    </table>
                    {{benefitsBlock}}
                  </td>
                </tr>
              </table>
              {{termsBlock}}
              <p style="font-size:15px; line-height:1.6; margin:0 0 8px; color:#374151;">{{responseNote}}</p>
              <p style="font-size:15px; line-height:1.6; margin:0; color:#374151;">
                Congratulations — we look forward to working with you.
              </p>`,
      { eyebrow: "Careers", title: "Offer of engagement", signoff: "MartPoint Careers Team" }
    ),
  },

  /* ───────────────────────────  Creator Network  ─────────────────────────── */

  {
    key: "creator_application_received",
    label: "Creator Application Received (applicant)",
    description: "Sent to the applicant right after they submit a Creator Network application.",
    variables: ["fullName", "reference", "statusUrl"],
    subject: "MartPoint Creator Network Application Received — {{reference}}",
    text: `Hi {{fullName}},

Thank you for applying to the MartPoint Creator Network. Your application has been received and is now being reviewed.

Application Reference: {{reference}}

You can check your application status anytime at:
{{statusUrl}}

Please note: admission to the Creator Network is subject to review, and application does not guarantee acceptance or payment.

Best regards,
MartPoint Creator Network`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                Thank you for applying to the MartPoint Creator Network. Your application has been received and is now being reviewed by our team.
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f9fafb; border-radius:8px; margin:0 0 24px;">
                <tr>
                  <td style="padding:16px;">
                    <p style="font-size:14px; color:#6b7280; margin:0 0 4px;">Application reference</p>
                    <p style="font-size:17px; font-weight:700; color:#111827; margin:0; letter-spacing:0.5px;">{{reference}}</p>
                  </td>
                </tr>
              </table>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 24px;">
                <tr>
                  <td style="border-radius:8px; background-color:#0057FF; text-align:center;">
                    <a href="{{statusUrl}}" target="_blank" style="display:inline-block; padding:14px 32px; font-size:15px; font-weight:600; color:#ffffff; text-decoration:none; border-radius:8px;">Track Your Application</a>
                  </td>
                </tr>
              </table>
              <p style="font-size:13px; line-height:1.5; margin:0; color:#6b7280;">
                Admission is subject to review — applying does not guarantee acceptance or payment.
              </p>`,
      { eyebrow: "Creator Network", title: "Application received", signoff: "MartPoint Creator Network" }
    ),
  },

  {
    key: "creator_application_admin",
    label: "Creator Application Received (internal)",
    description: "Internal notification to the configured email route when a creator application arrives.",
    variables: ["fullName", "reference", "category", "state", "profilesSummary", "reviewUrl"],
    subject: "New Creator Application — {{reference}} ({{fullName}})",
    text: `New Creator Network application received.

Reference: {{reference}}
Name: {{fullName}}
Category: {{category}}
State: {{state}}
Profiles: {{profilesSummary}}

Review: {{reviewUrl}}`,
  },

  {
    key: "creator_interview_invite",
    label: "Creator Interview Invite",
    description: "Sent when an admin schedules an interview with an applicant.",
    variables: ["fullName", "reference", "interviewWhen", "durationMinutes", "joinLine", "joinBlock", "locationLine", "locationBlock", "notes", "statusUrl"],
    subject: "MartPoint Creator Network — Interview Invitation ({{reference}})",
    text: `Hi {{fullName}},

We would like to invite you to a short interview as part of your MartPoint Creator Network application ({{reference}}).

When: {{interviewWhen}}
Duration: {{durationMinutes}} minutes
{{joinLine}}{{locationLine}}
{{notes}}

An .ics calendar invite is attached to this email.

Best regards,
MartPoint Creator Network`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                We would like to invite you to a short interview as part of your Creator Network application ({{reference}}).
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f9fafb; border-radius:8px; margin:0 0 24px;">
                <tr>
                  <td style="padding:16px;">
                    <p style="font-size:14px; color:#6b7280; margin:0 0 4px;">When</p>
                    <p style="font-size:15px; font-weight:600; color:#111827; margin:0 0 12px;">{{interviewWhen}}</p>
                    <p style="font-size:14px; color:#6b7280; margin:0 0 4px;">Duration</p>
                    <p style="font-size:15px; font-weight:600; color:#111827; margin:0 0 12px;">{{durationMinutes}} minutes</p>
                    {{locationBlock}}
                  </td>
                </tr>
              </table>
              {{joinBlock}}
              <p style="font-size:13px; line-height:1.5; margin:0; color:#6b7280;">{{notes}}</p>`,
      { eyebrow: "Creator Network", title: "Interview invitation", signoff: "MartPoint Creator Network" }
    ),
  },

  {
    key: "creator_approved",
    label: "Creator Application Approved",
    description: "Sent when an application is approved — includes creator codes and set-password link.",
    variables: ["fullName", "reference", "creatorId", "referralCode", "trackingUrl", "setPasswordUrl", "loginUrl"],
    subject: "Welcome to the MartPoint Creator Network — you're approved",
    text: `Hi {{fullName}},

Great news — your MartPoint Creator Network application ({{reference}}) has been approved.

Your Creator ID: {{creatorId}}
Your Referral Code: {{referralCode}}
Your tracking link: {{trackingUrl}}

Activate your account and set your password:
{{setPasswordUrl}}

Then sign in at: {{loginUrl}}

Best regards,
MartPoint Creator Network`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Welcome aboard, {{fullName}}!</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                Your MartPoint Creator Network application ({{reference}}) has been approved. Here are your creator details:
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f9fafb; border-radius:8px; margin:0 0 24px;">
                <tr>
                  <td style="padding:16px;">
                    <p style="font-size:14px; color:#6b7280; margin:0 0 4px;">Creator ID</p>
                    <p style="font-size:17px; font-weight:700; color:#111827; margin:0 0 12px; letter-spacing:0.5px;">{{creatorId}}</p>
                    <p style="font-size:14px; color:#6b7280; margin:0 0 4px;">Referral code</p>
                    <p style="font-size:17px; font-weight:700; color:#111827; margin:0 0 12px; letter-spacing:0.5px;">{{referralCode}}</p>
                    <p style="font-size:14px; color:#6b7280; margin:0 0 4px;">Your tracking link</p>
                    <p style="font-size:14px; font-weight:600; color:#0057FF; margin:0; word-break:break-all;">{{trackingUrl}}</p>
                  </td>
                </tr>
              </table>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 24px;">
                <tr>
                  <td style="border-radius:8px; background-color:#0057FF; text-align:center;">
                    <a href="{{setPasswordUrl}}" target="_blank" style="display:inline-block; padding:14px 32px; font-size:15px; font-weight:600; color:#ffffff; text-decoration:none; border-radius:8px;">Activate Your Account</a>
                  </td>
                </tr>
              </table>
              <p style="font-size:13px; line-height:1.5; margin:0; color:#6b7280;">
                This activation link expires in 72 hours. After setting your password, sign in at {{loginUrl}} to start onboarding.
              </p>`,
      { eyebrow: "Creator Network", title: "You're approved", signoff: "MartPoint Creator Network" }
    ),
  },

  {
    key: "creator_waitlisted",
    label: "Creator Application Waitlisted",
    description: "Sent when an applicant is placed on the waitlist.",
    variables: ["fullName", "reference", "statusUrl"],
    subject: "MartPoint Creator Network — application update ({{reference}})",
    text: `Hi {{fullName}},

Thank you for your interest in the MartPoint Creator Network. Your application ({{reference}}) has been placed on our waitlist.

This means your application impressed us, but we are not able to offer you a place in the current cohort. We may reach out again as the network expands.

Check your status anytime: {{statusUrl}}

Best regards,
MartPoint Creator Network`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                Your Creator Network application ({{reference}}) has been placed on our waitlist. Your application impressed us, but we are not able to offer you a place in the current cohort — we may reach out again as the network expands.
              </p>`,
      { eyebrow: "Creator Network", title: "Application update", signoff: "MartPoint Creator Network" }
    ),
  },

  {
    key: "creator_rejected",
    label: "Creator Application Rejected",
    description: "Sent when an application is not accepted.",
    variables: ["fullName", "reference"],
    subject: "MartPoint Creator Network — application update ({{reference}})",
    text: `Hi {{fullName}},

Thank you for applying to the MartPoint Creator Network ({{reference}}).

After careful review, we are unable to offer you a place in the network at this time. This does not reflect on the quality of your content — places are limited and we review many applications.

You are welcome to apply again in the future as the programme grows.

Best regards,
MartPoint Creator Network`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                Thank you for applying to the MartPoint Creator Network ({{reference}}). After careful review, we are unable to offer you a place at this time.
              </p>
              <p style="font-size:15px; line-height:1.6; margin:0; color:#374151;">
                This does not reflect on the quality of your content — places are limited and we review many applications. You are welcome to apply again in the future.
              </p>`,
      { eyebrow: "Creator Network", title: "Application update", signoff: "MartPoint Creator Network" }
    ),
  },

  {
    key: "creator_set_password",
    label: "Creator Set Password",
    description: "Account activation / set-password link for a new creator.",
    variables: ["fullName", "setPasswordUrl"],
    subject: "Activate your MartPoint Creator account",
    text: `Hi {{fullName}},

Set your Creator Portal password using this link (valid for 72 hours):
{{setPasswordUrl}}

Best regards,
MartPoint Creator Network`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                Set your Creator Portal password to activate your account. The link is valid for 72 hours.
              </p>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 24px;">
                <tr>
                  <td style="border-radius:8px; background-color:#0057FF; text-align:center;">
                    <a href="{{setPasswordUrl}}" target="_blank" style="display:inline-block; padding:14px 32px; font-size:15px; font-weight:600; color:#ffffff; text-decoration:none; border-radius:8px;">Set Your Password</a>
                  </td>
                </tr>
              </table>`,
      { eyebrow: "Creator Network", title: "Activate your account", signoff: "MartPoint Creator Network" }
    ),
  },

  {
    key: "creator_password_reset",
    label: "Creator Password Reset",
    description: "Password reset link for an existing creator.",
    variables: ["fullName", "resetUrl"],
    subject: "Reset your MartPoint Creator password",
    text: `Hi {{fullName}},

We received a request to reset your Creator Portal password. Use this link (valid for 72 hours):
{{resetUrl}}

If you did not request this, you can ignore this email.

Best regards,
MartPoint Creator Network`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                We received a request to reset your Creator Portal password. This link is valid for 72 hours — if you did not request it, you can ignore this email.
              </p>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 24px;">
                <tr>
                  <td style="border-radius:8px; background-color:#0057FF; text-align:center;">
                    <a href="{{resetUrl}}" target="_blank" style="display:inline-block; padding:14px 32px; font-size:15px; font-weight:600; color:#ffffff; text-decoration:none; border-radius:8px;">Reset Password</a>
                  </td>
                </tr>
              </table>`,
      { eyebrow: "Creator Network", title: "Password reset", signoff: "MartPoint Creator Network" }
    ),
  },

  {
    key: "creator_onboarding_reminder",
    label: "Creator Onboarding Reminder",
    description: "Reminds an approved creator to finish onboarding.",
    variables: ["fullName", "portalUrl"],
    subject: "Finish your Creator onboarding to unlock challenges",
    text: `Hi {{fullName}},

You're approved for the MartPoint Creator Network — finish your onboarding to unlock challenges and start creating.

Continue here: {{portalUrl}}

Best regards,
MartPoint Creator Network`,
  },

  {
    key: "creator_onboarding_completed",
    label: "Creator Onboarding Completed",
    description: "Confirms a creator finished required onboarding and is challenge-ready.",
    variables: ["fullName", "portalUrl"],
    subject: "You're Creator Ready — challenges unlocked",
    text: `Hi {{fullName}},

You've completed the required Creator Network onboarding — you're now Creator Ready.

You can join Creator Challenges, submit content and track your results from your dashboard:
{{portalUrl}}

Best regards,
MartPoint Creator Network`,
  },

  {
    key: "creator_assessment_passed",
    label: "Creator Assessment Passed",
    description: "Notifies a creator they passed the onboarding assessment.",
    variables: ["fullName", "score", "portalUrl"],
    subject: "Assessment passed — {{score}}%",
    text: `Hi {{fullName}},

You passed the Creator onboarding assessment with {{score}}%. Nice work.

Keep going in your portal: {{portalUrl}}

Best regards,
MartPoint Creator Network`,
  },

  {
    key: "creator_assessment_retry",
    label: "Creator Assessment Retry",
    description: "Notifies a creator they did not reach the passing score and may retry.",
    variables: ["fullName", "score", "passingScore", "portalUrl"],
    subject: "Assessment result — {{score}}% (retry available)",
    text: `Hi {{fullName}},

You scored {{score}}% on the Creator onboarding assessment. The passing score is {{passingScore}}%.

Review the lessons and try again: {{portalUrl}}

Best regards,
MartPoint Creator Network`,
  },

  {
    key: "creator_new_lesson",
    label: "New Required Lesson",
    description: "Announces a newly published required lesson to creators.",
    variables: ["fullName", "lessonTitle", "portalUrl"],
    subject: "New lesson: {{lessonTitle}}",
    text: `Hi {{fullName}},

A new required lesson is available in your Learning Centre: {{lessonTitle}}

Continue learning: {{portalUrl}}

Best regards,
MartPoint Creator Network`,
  },

  {
    key: "creator_new_resource",
    label: "New Creator Resource",
    description: "Announces a new Creator Kit resource to creators.",
    variables: ["fullName", "resourceName", "kitUrl"],
    subject: "New in your Creator Kit: {{resourceName}}",
    text: `Hi {{fullName}},

A new resource was added to your Creator Kit: {{resourceName}}

Open the kit: {{kitUrl}}

Best regards,
MartPoint Creator Network`,
  },

  {
    key: "creator_announcement",
    label: "Creator Announcement",
    description: "Custom broadcast message from MartPoint to creators.",
    variables: ["fullName", "title", "body", "linkUrl", "portalUrl"],
    subject: "{{title}}",
    text: `Hi {{fullName}},

{{body}}

{{linkUrl}}

Best regards,
MartPoint Creator Network`,
  },

  {
    key: "creator_challenge_announced",
    label: "New Creator Challenge",
    description: "Announces a new challenge to creators.",
    variables: ["fullName", "challengeName", "deadline", "challengeUrl"],
    subject: "New Creator Challenge: {{challengeName}}",
    text: `Hi {{fullName}},

A new Creator Challenge is live: {{challengeName}}
Submission deadline: {{deadline}}

View the brief and join: {{challengeUrl}}

Best regards,
MartPoint Creator Network`,
  },

  {
    key: "creator_submission_received",
    label: "Creator Submission Received",
    description: "Confirms receipt of a challenge content submission.",
    variables: ["fullName", "challengeName", "contentUrl"],
    subject: "Submission received — {{challengeName}}",
    text: `Hi {{fullName}},

We received your submission for "{{challengeName}}":
{{contentUrl}}

Our team will review it and update the status in your portal.

Best regards,
MartPoint Creator Network`,
  },

  {
    key: "creator_submission_decision",
    label: "Creator Submission Decision",
    description: "Notifies a creator of a submission review outcome.",
    variables: ["fullName", "challengeName", "decisionLabel", "feedback", "portalUrl"],
    subject: "Submission update — {{challengeName}}: {{decisionLabel}}",
    text: `Hi {{fullName}},

Your submission for "{{challengeName}}" has been updated: {{decisionLabel}}.

{{feedback}}

View it in your portal: {{portalUrl}}

Best regards,
MartPoint Creator Network`,
  },

  {
    key: "creator_deadline_reminder",
    label: "Creator Challenge Deadline Reminder",
    description: "Deadline reminder for an active challenge.",
    variables: ["fullName", "challengeName", "deadline", "challengeUrl"],
    subject: "Deadline reminder — {{challengeName}}",
    text: `Hi {{fullName}},

Reminder: submissions for "{{challengeName}}" close on {{deadline}}.

Submit your published content: {{challengeUrl}}

Best regards,
MartPoint Creator Network`,
  },

  {
    key: "creator_winner",
    label: "Creator Challenge Winner",
    description: "Notifies a creator they won a challenge award.",
    variables: ["fullName", "challengeName", "awardTitle", "rewardDetail"],
    subject: "You won — {{awardTitle}} in {{challengeName}}",
    text: `Hi {{fullName}},

Congratulations! You won "{{awardTitle}}" in the {{challengeName}} challenge.

{{rewardDetail}}

Best regards,
MartPoint Creator Network`,
  },

  {
    key: "creator_reward_approved",
    label: "Creator Reward Approved",
    description: "Notifies a creator that a reward was approved for payment.",
    variables: ["fullName", "rewardTitle", "amount"],
    subject: "Reward approved — {{rewardTitle}}",
    text: `Hi {{fullName}},

Your reward "{{rewardTitle}}" ({{amount}}) has been approved and is being processed for payment.

Best regards,
MartPoint Creator Network`,
  },

  {
    key: "creator_reward_paid",
    label: "Creator Reward Paid",
    description: "Notifies a creator that a reward was paid.",
    variables: ["fullName", "rewardTitle", "amount", "paymentReference"],
    subject: "Reward paid — {{rewardTitle}}",
    text: `Hi {{fullName}},

Your reward "{{rewardTitle}}" ({{amount}}) has been paid.
Payment reference: {{paymentReference}}

Best regards,
MartPoint Creator Network`,
  },

  {
    key: "payment_received",
    label: "Payment Confirmation / Receipt",
    description: "Sent to a business when a payment is confirmed, with a receipt PDF attached.",
    variables: ["contactName", "businessName", "receiptNumber", "invoiceNumber", "paymentReference", "amount", "paymentMethod", "paidAt"],
    subject: "Payment received — {{amount}} (Receipt {{receiptNumber}})",
    text: `Hi {{contactName}},

Thank you — we have received your payment for {{businessName}}.

Receipt: {{receiptNumber}}
Invoice: {{invoiceNumber}}
Payment reference: {{paymentReference}}
Amount paid: {{amount}}
Method: {{paymentMethod}}
Paid on: {{paidAt}}

A PDF copy of your receipt is attached.

If you believe this payment was recorded in error, please reply to this email.

Best regards,
MartPoint Billing`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{contactName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                Thank you — we have received your payment for <strong>{{businessName}}</strong>.
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f9fafb; border-radius:8px; margin-bottom:24px;">
                <tr>
                  <td style="padding:16px;">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                      <tr>
                        <td style="font-size:14px; color:#6b7280; padding-bottom:4px;">Receipt</td>
                        <td align="right" style="font-size:15px; font-weight:600; color:#111827; padding-bottom:4px;">{{receiptNumber}}</td>
                      </tr>
                      <tr>
                        <td style="font-size:14px; color:#6b7280; padding-bottom:4px;">Invoice</td>
                        <td align="right" style="font-size:15px; color:#111827; padding-bottom:4px;">{{invoiceNumber}}</td>
                      </tr>
                      <tr>
                        <td style="font-size:14px; color:#6b7280; padding-bottom:4px;">Payment reference</td>
                        <td align="right" style="font-size:15px; color:#111827; padding-bottom:4px;">{{paymentReference}}</td>
                      </tr>
                    </table>
                    <div style="border-top:1px solid #e5e7eb; margin:12px 0; padding-top:12px;">
                      <p style="font-size:14px; color:#6b7280; margin:0 0 4px;">Amount paid</p>
                      <p style="font-size:22px; font-weight:700; color:#0057FF; margin:0 0 12px;">{{amount}}</p>
                      <p style="font-size:14px; color:#6b7280; margin:0 0 4px;">Method</p>
                      <p style="font-size:15px; font-weight:600; color:#111827; margin:0 0 4px;">{{paymentMethod}}</p>
                      <p style="font-size:14px; color:#6b7280; margin:0 0 4px;">Paid on</p>
                      <p style="font-size:15px; color:#111827; margin:0;">{{paidAt}}</p>
                    </div>
                  </td>
                </tr>
              </table>
              <p style="font-size:14px; line-height:1.6; margin:0; color:#6b7280;">
                A PDF copy of your receipt is attached. If you believe this payment was recorded in error, please reply to this email.
              </p>`,
      { eyebrow: "Billing", title: "Payment received", signoff: "MartPoint Billing" }
    ),
  },

  {
    key: "invoice_sent",
    label: "Invoice",
    description: "Invoice email sent to a business when an invoice is issued or resent.",
    variables: ["contactName", "businessName", "invoiceNumber", "issueDate", "dueDate", "itemsSummary", "itemsHtml", "total", "balance", "notes", "paymentTerms", "bankDetails"],
    subject: "Invoice {{invoiceNumber}} from MartPoint — {{businessName}}",
    text: `Hi {{contactName}},

Please find your invoice for {{businessName}} below.

Invoice: {{invoiceNumber}}
Issued: {{issueDate}}
Due: {{dueDate}}

{{itemsSummary}}

Total: {{total}}
Balance due: {{balance}}

{{notes}}

Payment terms:
{{paymentTerms}}

Bank account:
{{bankDetails}}

A PDF copy of this invoice is attached.

To pay by bank transfer, quote the invoice number as the payment reference and send proof of payment in reply to this email.

Best regards,
MartPoint Billing`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{contactName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                Please find your invoice for <strong>{{businessName}}</strong> below.
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f9fafb; border-radius:8px; margin-bottom:24px;">
                <tr>
                  <td style="padding:16px;">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                      <tr>
                        <td style="font-size:14px; color:#6b7280; padding-bottom:4px;">Invoice</td>
                        <td align="right" style="font-size:15px; font-weight:600; color:#111827; padding-bottom:4px;">{{invoiceNumber}}</td>
                      </tr>
                      <tr>
                        <td style="font-size:14px; color:#6b7280; padding-bottom:4px;">Issued</td>
                        <td align="right" style="font-size:15px; color:#111827; padding-bottom:4px;">{{issueDate}}</td>
                      </tr>
                      <tr>
                        <td style="font-size:14px; color:#6b7280; padding-bottom:4px;">Due</td>
                        <td align="right" style="font-size:15px; font-weight:600; color:#111827; padding-bottom:4px;">{{dueDate}}</td>
                      </tr>
                    </table>
                    <div style="border-top:1px solid #e5e7eb; margin:8px 0; padding-top:12px; font-size:14px; line-height:1.7; color:#374151;">{{itemsHtml}}</div>
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-top:1px solid #e5e7eb; margin-top:8px; padding-top:12px;">
                      <tr>
                        <td style="font-size:14px; color:#6b7280; padding-top:12px;">Total</td>
                        <td align="right" style="font-size:15px; font-weight:600; color:#111827; padding-top:12px;">{{total}}</td>
                      </tr>
                      <tr>
                        <td style="font-size:14px; color:#6b7280;">Balance due</td>
                        <td align="right" style="font-size:18px; font-weight:700; color:#0057FF;">{{balance}}</td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
              <p style="font-size:14px; line-height:1.6; margin:0 0 16px; color:#374151;">{{notes}}</p>
              <div style="font-size:14px; line-height:1.6; margin:0 0 16px; color:#374151;"><strong>Payment terms</strong><br/>{{paymentTerms}}</div>
              <div style="font-size:14px; line-height:1.6; margin:0 0 16px; color:#374151;"><strong>Bank account</strong><br/>{{bankDetails}}</div>
              <p style="font-size:14px; line-height:1.6; margin:0; color:#6b7280;">
                To pay by bank transfer, quote the invoice number as the payment reference and send proof of payment in reply to this email.
              </p>`,
      { eyebrow: "Billing", title: "Invoice {{invoiceNumber}}", signoff: "MartPoint Billing" }
    ),
  },

  {
    key: "invoice_payment_reminder",
    label: "Invoice Payment Reminder",
    description: "Payment reminder sent for an unpaid invoice (manual or automated).",
    variables: ["contactName", "businessName", "invoiceNumber", "dueDate", "balance", "dueText", "paymentTerms", "bankDetails"],
    subject: "Payment reminder — Invoice {{invoiceNumber}} ({{balance}})",
    text: `Hi {{contactName}},

This is a friendly reminder that invoice {{invoiceNumber}} for {{businessName}} is {{dueText}}.

Balance due: {{balance}}
Due date: {{dueDate}}

Payment terms:
{{paymentTerms}}

Bank account:
{{bankDetails}}

A PDF copy of the invoice is attached for reference.

To pay by bank transfer, quote the invoice number as the payment reference and send proof of payment in reply to this email. If you have already paid, please disregard this message.

Best regards,
MartPoint Billing`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{contactName}},</p>
              <p style="font-size:15px; line-height:1.6; margin:0 0 24px; color:#374151;">
                This is a friendly reminder that invoice <strong>{{invoiceNumber}}</strong> for <strong>{{businessName}}</strong> is {{dueText}}.
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f9fafb; border-radius:8px; margin-bottom:24px;">
                <tr>
                  <td style="padding:16px;">
                    <p style="font-size:14px; color:#6b7280; margin:0 0 4px;">Balance due</p>
                    <p style="font-size:22px; font-weight:700; color:#0057FF; margin:0 0 12px;">{{balance}}</p>
                    <p style="font-size:14px; color:#6b7280; margin:0 0 4px;">Due date</p>
                    <p style="font-size:15px; font-weight:600; color:#111827; margin:0;">{{dueDate}}</p>
                  </td>
                </tr>
              </table>
              <p style="font-size:14px; line-height:1.6; margin:0; color:#6b7280;">
                <strong>Payment terms:</strong> {{paymentTerms}}<br/><strong>Bank account:</strong> {{bankDetails}}<br/><br/>
                To pay by bank transfer, quote the invoice number as the payment reference and send proof of payment in reply to this email. If you have already paid, please disregard this message.
              </p>`,
      { eyebrow: "Billing", title: "Payment reminder", signoff: "MartPoint Billing" }
    ),
  },

  {
    key: "lead_questionnaire_reminder",
    label: "Questionnaire Reminder (lead)",
    description: "Automated, friendly nudge to a lead who has not finished the requirements questionnaire. Sent every 48h (max 3).",
    variables: ["fullName", "businessName", "questionnaireLink"],
    subject: "Still with us, {{fullName}}? Your MartPoint setup is 2 minutes away",
    text: `Hi {{fullName}},

Quick one — we're ready to build the right MartPoint setup for {{businessName}}, and your short questionnaire is the last piece.

It takes about two minutes, and once it's in we'll turn it into an accurate quote for you:
{{questionnaireLink}}

No rush at all — whenever you're set, the link stays here.

Talk soon,
MartPoint`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.65; margin:0 0 18px; color:#374151;">
                Quick one — we're ready to build the right MartPoint setup for <strong>{{businessName}}</strong>, and your short questionnaire is the last piece.
              </p>
              <p style="font-size:15px; line-height:1.65; margin:0 0 24px; color:#374151;">
                It takes about <strong>two minutes</strong>, and once it's in we'll turn it into an accurate quote for you.
              </p>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 28px;">
                <tr>
                  <td style="border-radius:8px; background-color:#0057FF; text-align:center;">
                    <a href="{{questionnaireLink}}" target="_blank" style="display:inline-block; padding:14px 36px; font-size:15px; font-weight:600; color:#ffffff; text-decoration:none; border-radius:8px;">Finish my questionnaire</a>
                  </td>
                </tr>
              </table>
              <p style="font-size:14px; line-height:1.6; margin:0; color:#6b7280;">
                No rush at all — whenever you're set, the link stays here.
              </p>`,
      { eyebrow: "Your setup", title: "Just a nudge", signoff: "MartPoint" }
    ),
  },

  {
    key: "lead_quote_reminder",
    label: "Quote Reminder (lead)",
    description: "Automated, friendly nudge to a lead who has not accepted or declined a quotation. Sent every 48h (max 3).",
    variables: ["fullName", "businessName", "quoteNumber", "title", "total", "validUntil", "quoteLink"],
    subject: "Your MartPoint quote {{quoteNumber}} is ready when you are",
    text: `Hi {{fullName}},

Just circling back on your MartPoint quote for {{businessName}} — it's ready whenever you want to take the next step.

Quote: {{quoteNumber}}{{title}}
Total: {{total}}
Valid until: {{validUntil}}

View or accept it here:
{{quoteLink}}

Any questions? Simply reply to this email — happy to help.

MartPoint`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.65; margin:0 0 20px; color:#374151;">
                Just circling back on your MartPoint quote for <strong>{{businessName}}</strong> — it's ready whenever you want to take the next step.
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f9fafb; border-radius:8px; margin:0 0 24px;">
                <tr>
                  <td style="padding:16px;">
                    <p style="font-size:13px; color:#6b7280; margin:0 0 4px;">Quotation</p>
                    <p style="font-size:15px; font-weight:600; color:#111827; margin:0 0 12px;">{{quoteNumber}}{{title}}</p>
                    <p style="font-size:13px; color:#6b7280; margin:0 0 4px;">Total</p>
                    <p style="font-size:22px; font-weight:700; color:#0057FF; margin:0 0 12px;">{{total}}</p>
                    <p style="font-size:13px; color:#6b7280; margin:0 0 4px;">Valid until</p>
                    <p style="font-size:15px; font-weight:600; color:#111827; margin:0;">{{validUntil}}</p>
                  </td>
                </tr>
              </table>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 28px;">
                <tr>
                  <td style="border-radius:8px; background-color:#0057FF; text-align:center;">
                    <a href="{{quoteLink}}" target="_blank" style="display:inline-block; padding:14px 36px; font-size:15px; font-weight:600; color:#ffffff; text-decoration:none; border-radius:8px;">View my quote</a>
                  </td>
                </tr>
              </table>
              <p style="font-size:14px; line-height:1.6; margin:0; color:#6b7280;">
                Any questions? Simply reply to this email — happy to help.
              </p>`,
      { eyebrow: "Your quotation", title: "Ready when you are", signoff: "MartPoint Sales" }
    ),
  },

  {
    key: "lead_estimate_followup",
    label: "Estimate Follow-up (lead)",
    description: "Automated, friendly nudge to a visitor who received a cost estimate, inviting them to turn it into a proper quote. Sent every 48h (max 3).",
    variables: ["fullName", "businessName", "retailPlan", "retailRange", "erpBlock", "quoteLink", "whatsappBlock", "bookCallLink"],
    subject: "Your MartPoint estimate is ready — shall we make it official?",
    text: `Hi {{fullName}},

Thanks for using the MartPoint cost estimator for {{businessName}}. Based on what you told us, here's the fit we recommend:

{{retailPlan}} — {{retailRange}}
{{erpBlock}}

An estimate is a great starting point — but a proper quote locks in your exact plan, add-ons and pricing. It takes us no time, and there's no obligation.

Ready to move? Pick whichever suits you:
• Prepare my quote: {{quoteLink}}
• Chat on WhatsApp: we're one message away — just reply to this email
• Book a call: {{bookCallLink}}

Just reply to this email if you'd like to talk it through first — we're happy to help.

MartPoint`,
    html: brandedEmailHtml(
      `<p style="font-size:18px; font-weight:600; margin:0 0 16px;">Hi {{fullName}},</p>
              <p style="font-size:15px; line-height:1.65; margin:0 0 20px; color:#374151;">
                Thanks for using the MartPoint cost estimator for <strong>{{businessName}}</strong>. Based on what you told us, here's the fit we recommend:
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f9fafb; border-radius:8px; margin:0 0 24px;">
                <tr>
                  <td style="padding:16px;">
                    <p style="font-size:13px; color:#6b7280; margin:0 0 4px;">Recommended plan</p>
                    <p style="font-size:15px; font-weight:600; color:#111827; margin:0 0 10px;">{{retailPlan}}</p>
                    <p style="font-size:13px; color:#6b7280; margin:0 0 4px;">Estimated range</p>
                    <p style="font-size:22px; font-weight:700; color:#0057FF; margin:0;">{{retailRange}}</p>
                    {{erpBlock}}
                  </td>
                </tr>
              </table>
              <p style="font-size:15px; line-height:1.65; margin:0 0 20px; color:#374151;">
                An estimate is a great starting point — but a proper quote locks in your <strong>exact plan, add-ons and pricing</strong>. It takes us no time, and there's no obligation.
              </p>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 8px;">
                <tr>
                  <td style="border-radius:8px; background-color:#0057FF; text-align:center;">
                    <a href="{{quoteLink}}" target="_blank" style="display:inline-block; padding:14px 36px; font-size:15px; font-weight:600; color:#ffffff; text-decoration:none; border-radius:8px;">Prepare my quote</a>
                  </td>
                </tr>
              </table>
              {{whatsappBlock}}
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 28px;">
                <tr>
                  <td style="border-radius:8px; border:1px solid #d1d5db; text-align:center;">
                    <a href="{{bookCallLink}}" target="_blank" style="display:inline-block; padding:13px 32px; font-size:15px; font-weight:600; color:#111827; text-decoration:none; border-radius:8px;">Book a call</a>
                  </td>
                </tr>
              </table>
              <p style="font-size:14px; line-height:1.6; margin:0; color:#6b7280;">
                Just reply to this email if you'd like to talk it through first — we're happy to help.
              </p>`,
      { eyebrow: "Your estimate", title: "Shall we make it official?", signoff: "MartPoint Sales" }
    ),
  },
  {
    key: "creator_engagement_invitation",
    label: "Creator Engagement Invitation",
    description: "Private invitation to review a commercial creator engagement proposal.",
    variables: ["fullName", "title", "expiresAt", "portalUrl"],
    subject: "Private MartPoint Creator Engagement invitation: {{title}}",
    text: `Hi {{fullName}},\n\nYou have a private Creator Engagement invitation from MartPoint: {{title}}.\nReview the proposal in your authenticated Creator Portal: {{portalUrl}}\nInvitation expiry: {{expiresAt}}\n\nThis is a private commercial collaboration invitation, not an offer of employment.\n\nMartPoint Creator Network`,
  },
  {
    key: "creator_engagement_invitation_reminder",
    label: "Creator Engagement Invitation Reminder",
    description: "Reminder for an issued private Creator Engagement invitation.",
    variables: ["fullName", "title", "expiresAt", "portalUrl"],
    subject: "Reminder: Creator Engagement invitation expires {{expiresAt}}",
    text: `Hi {{fullName}},\n\nYour private Creator Engagement invitation, {{title}}, is still awaiting your response.\nIt expires {{expiresAt}}. Review it in your authenticated portal: {{portalUrl}}\n\nMartPoint Creator Network`,
  },
  {
    key: "creator_engagement_invitation_expired",
    label: "Creator Engagement Invitation Expired",
    description: "Confirms expiry of an unanswered engagement invitation.",
    variables: ["fullName", "title", "portalUrl"],
    subject: "Creator Engagement invitation expired: {{title}}",
    text: `Hi {{fullName}},\n\nThe invitation for {{title}} has expired without a response. No agreement or obligation was created.\nSign in to your portal to review any other engagement activity: {{portalUrl}}\n\nMartPoint Creator Network`,
  },
  {
    key: "creator_engagement_proposal_updated",
    label: "Creator Engagement Proposal Updated",
    description: "Acknowledges a proposal revision or revised commercial proposal.",
    variables: ["fullName", "title", "revision", "portalUrl"],
    subject: "Creator Engagement proposal updated: {{title}} (revision {{revision}})",
    text: `Hi {{fullName}},\n\nA new commercial proposal revision is available for {{title}} (revision {{revision}}). Earlier proposal revisions remain in your portal history.\nReview the current proposal here: {{portalUrl}}\n\nMartPoint Creator Network`,
  },
  {
    key: "creator_engagement_agreement_issued",
    label: "Creator Engagement Agreement Issued",
    description: "Notifies a creator that the approved agreement is ready for review and acceptance.",
    variables: ["fullName", "title", "agreementReference", "portalUrl"],
    subject: "Agreement {{agreementReference}} is ready for review",
    text: `Hi {{fullName}},\n\nThe approved Creator Engagement Agreement for {{title}} ({{agreementReference}}) is ready. Sign in to review the exact document and respond: {{portalUrl}}\n\nThe agreement does not activate until all required acceptance steps are complete.\n\nMartPoint Creator Network`,
  },
  {
    key: "creator_engagement_agreement_accepted",
    label: "Creator Engagement Agreement Accepted",
    description: "Confirms authenticated digital agreement acceptance.",
    variables: ["fullName", "title", "agreementReference", "portalUrl"],
    subject: "Agreement acceptance recorded: {{agreementReference}}",
    text: `Hi {{fullName}},\n\nYour acceptance of agreement {{agreementReference}} for {{title}} has been recorded against the exact document version.\nReview the agreement and engagement status in your portal: {{portalUrl}}\n\nMartPoint Creator Network`,
  },
  {
    key: "creator_engagement_activated",
    label: "Creator Engagement Activated",
    description: "Confirms a future-dated or immediate engagement activation.",
    variables: ["fullName", "title", "startsOn", "endsOn", "portalUrl"],
    subject: "Creator Engagement is active: {{title}}",
    text: `Hi {{fullName}},\n\nYour Creator Engagement, {{title}}, is now active from {{startsOn}} to {{endsOn}}. Your agreed briefs, deliverables and payment schedule are in the authenticated portal: {{portalUrl}}\n\nMartPoint Creator Network`,
  },
  {
    key: "creator_engagement_deliverable_assigned",
    label: "Creator Engagement Deliverable Assigned",
    description: "Notifies the creator of a contracted deliverable assignment.",
    variables: ["fullName", "title", "deliverableTitle", "dueDate", "portalUrl"],
    subject: "New contracted deliverable: {{deliverableTitle}}",
    text: `Hi {{fullName}},\n\nA deliverable has been assigned under {{title}}: {{deliverableTitle}}. Due date: {{dueDate}}.\nReview the brief and submit through your portal: {{portalUrl}}\n\nMartPoint Creator Network`,
  },
  {
    key: "creator_engagement_deliverable_reminder",
    label: "Creator Engagement Deliverable Reminder",
    description: "Upcoming deadline reminder for a contracted deliverable.",
    variables: ["fullName", "title", "deliverableTitle", "dueDate", "portalUrl"],
    subject: "Deliverable due soon: {{deliverableTitle}}",
    text: `Hi {{fullName}},\n\nReminder: {{deliverableTitle}} for {{title}} is due {{dueDate}}. Review the agreed brief and submit through your portal: {{portalUrl}}\n\nIf anything may affect the deadline, contact your MartPoint reviewer through the engagement channel.\n\nMartPoint Creator Network`,
  },
  {
    key: "creator_engagement_deliverable_overdue",
    label: "Creator Engagement Deliverable Overdue",
    description: "Notifies the creator and requests an update on an overdue deliverable.",
    variables: ["fullName", "title", "deliverableTitle", "dueDate", "portalUrl"],
    subject: "Update needed: overdue deliverable {{deliverableTitle}}",
    text: `Hi {{fullName}},\n\n{{deliverableTitle}} for {{title}} passed its agreed due date of {{dueDate}} and remains incomplete. Please update the delivery status in your portal or contact your reviewer: {{portalUrl}}\n\nMartPoint Creator Network`,
  },
  {
    key: "creator_engagement_deliverable_reviewed",
    label: "Creator Engagement Deliverable Reviewed",
    description: "Reports content approval, revision request, rejection or dispute outcome.",
    variables: ["fullName", "title", "deliverableTitle", "decision", "feedback", "portalUrl"],
    subject: "Deliverable review update: {{deliverableTitle}} — {{decision}}",
    text: `Hi {{fullName}},\n\nThe review for {{deliverableTitle}} under {{title}} is {{decision}}.\nReviewer notes: {{feedback}}\nOpen the submission and any required next steps: {{portalUrl}}\n\nMartPoint Creator Network`,
  },
  {
    key: "creator_engagement_performance_report",
    label: "Creator Engagement Performance Report",
    description: "Notifies a creator that a reviewed scorecard or metric report is available.",
    variables: ["fullName", "title", "period", "portalUrl"],
    subject: "Performance report available: {{title}}",
    text: `Hi {{fullName}},\n\nA reviewed performance report for {{title}} is available for {{period}}. It shows recorded and verified values separately.\nReview it in your portal: {{portalUrl}}\n\nMartPoint Creator Network`,
  },
  {
    key: "creator_engagement_payment_approved",
    label: "Creator Engagement Payment Approved",
    description: "Notifies a creator that a payment request or contracted milestone was approved.",
    variables: ["fullName", "title", "amount", "paymentReference", "portalUrl"],
    subject: "Creator Engagement payment approved: {{title}}",
    text: `Hi {{fullName}},\n\nA payment of {{amount}} for {{title}} has been approved for processing. Reference: {{paymentReference}}. Approval is not confirmation of transfer.\nView your payment schedule: {{portalUrl}}\n\nMartPoint Creator Network`,
  },
  {
    key: "creator_engagement_payment_completed",
    label: "Creator Engagement Payment Completed",
    description: "Confirms a recorded and reconciled Creator Engagement payment.",
    variables: ["fullName", "title", "amount", "paymentReference", "portalUrl"],
    subject: "Creator Engagement payment recorded: {{title}}",
    text: `Hi {{fullName}},\n\nA payment of {{amount}} for {{title}} has been recorded and reconciled. Reference: {{paymentReference}}.\nView the payment record in your portal: {{portalUrl}}\n\nMartPoint Creator Network`,
  },
  {
    key: "creator_engagement_rights_expiry",
    label: "Creator Engagement Content Rights Expiry",
    description: "Warns a creator about an approaching or completed content licence expiry.",
    variables: ["fullName", "title", "expiresOn", "days", "portalUrl"],
    subject: "Content usage rights notice: {{title}}",
    text: `Hi {{fullName}},\n\nA content licence for {{title}} expires {{expiresOn}} ({{days}} days notice). Check the rights summary in your portal and contact MartPoint if updated terms are required: {{portalUrl}}\n\nAn expiry notice does not confirm that external advertising has stopped.\n\nMartPoint Creator Network`,
  },
  {
    key: "creator_engagement_expiry",
    label: "Creator Engagement Expiry Reminder",
    description: "Reminder that a fixed-term Creator Engagement is approaching its end date.",
    variables: ["fullName", "title", "endsOn", "days", "portalUrl"],
    subject: "Creator Engagement end date approaching: {{title}}",
    text: `Hi {{fullName}},\n\nYour fixed-term Creator Engagement, {{title}}, ends on {{endsOn}} ({{days}} days from now). Any renewal requires a separate approved proposal and agreement.\nReview your status and remaining obligations: {{portalUrl}}\n\nMartPoint Creator Network`,
  },
  {
    key: "creator_engagement_completed",
    label: "Creator Engagement Completed",
    description: "Confirms fixed-term engagement completion and links to historical records.",
    variables: ["fullName", "title", "portalUrl"],
    subject: "Creator Engagement completed: {{title}}",
    text: `Hi {{fullName}},\n\nYour fixed-term Creator Engagement, {{title}}, has been marked complete. Historical agreements, deliverables and payment records remain available in your portal: {{portalUrl}}\n\nContact MartPoint if any accrued payment or other closeout item needs review.\n\nMartPoint Creator Network`,
  },
  {
    key: "creator_engagement_suspended",
    label: "Creator Engagement Suspended",
    description: "Notifies a creator that their engagement is suspended and gives the review channel.",
    variables: ["fullName", "title", "reason", "portalUrl"],
    subject: "Creator Engagement status update: {{title}}",
    text: `Hi {{fullName}},\n\nYour Creator Engagement, {{title}}, has been suspended. Reason: {{reason}}\nYour historical agreement and payment records remain available in your portal: {{portalUrl}}. Please contact your MartPoint representative about next steps.\n\nMartPoint Creator Network`,
  },
  {
    key: "creator_engagement_resumed",
    label: "Creator Engagement Resumed",
    description: "Confirms an approved resumption of a suspended Creator Engagement.",
    variables: ["fullName", "title", "reason", "portalUrl"],
    subject: "Creator Engagement resumed: {{title}}",
    text: `Hi {{fullName}},\n\nYour Creator Engagement, {{title}}, has resumed. Reason: {{reason}}\nReview the current briefs and schedule in your authenticated portal: {{portalUrl}}\n\nMartPoint Creator Network`,
  },
  {
    key: "creator_engagement_terminated",
    label: "Creator Engagement Terminated",
    description: "Confirms termination and preserves access to historical and accrued payment records.",
    variables: ["fullName", "title", "effectiveDate", "portalUrl"],
    subject: "Creator Engagement closeout: {{title}}",
    text: `Hi {{fullName}},\n\nYour Creator Engagement, {{title}}, has been terminated effective {{effectiveDate}}. Historical agreements and accrued payment records remain available in your portal: {{portalUrl}}\n\nPlease contact MartPoint about any remaining settlement questions.\n\nMartPoint Creator Network`,
  },
]

const templateMap = new Map(EMAIL_TEMPLATES.map((t) => [t.key, t]))

/**
 * Render a template: admin overrides from settings.data.email.templates are
 * merged over the defaults, then {{variables}} are substituted.
 * `{{xBlock}}` is a special variable containing a pre-built block (or "").
 */
export async function renderEmailTemplate(
  key: string,
  vars: Record<string, string | number | null | undefined>
): Promise<EmailTemplate> {
  const def = templateMap.get(key)
  if (!def) throw new Error(`Unknown email template: ${key}`)

  let override: Partial<EmailTemplate> = {}
  if (isSupabaseConfigured()) {
    try {
      const { data } = await supabase.from("settings").select("data").eq("id", 1).single()
      const overrides = ((data?.data as Record<string, unknown>)?.email as Record<string, unknown>)?.templates as
        | Record<string, { subject?: string; text?: string; html?: string }>
        | undefined
      override = overrides?.[key] || {}
    } catch {
      // fall back to defaults
    }
  }

  const tpl: EmailTemplate = {
    subject: override.subject || def.subject,
    text: override.text || def.text,
    html: override.html ?? def.html,
  }

  const substitute = (s: string) =>
    s.replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(vars[name] ?? ""))

  return {
    subject: substitute(tpl.subject),
    text: substitute(tpl.text),
    html: tpl.html ? substitute(tpl.html) : undefined,
  }
}
