import { loadMarketingSends } from "@/lib/marketing-sends"
import { NextResponse } from "next/server"
import crypto from "crypto"
import { getSession, hasPermissionForUser } from "@/lib/admin-auth"
import type { UserRole } from "@/lib/admin-auth"
import { supabase, isSupabaseConfigured } from "@/lib/supabase"
import { sendEmail, REPLY_TO, getEmailSettings } from "@/lib/email"
import { getEmailFooterSettings } from "@/lib/settings"
import type { EmailProvider } from "@/lib/email"
import {
  getAudienceRecipients,
  getSavedAudienceRecipients,
  getMarketingAudienceRecipients,
  getSystemEmailAudience,
  getSuppressedEmails,
  parseManualEmails,
  applyMergeTags,
  buildMarketingHtml,
  htmlToText,
  executeCampaign,
} from "@/lib/marketing"
import type { MarketingRecipient } from "@/lib/marketing"

async function guardMarketingAccess() {
  const session = await getSession()
  if (!session || !await hasPermissionForUser(session.userId, session.role as UserRole, "marketing")) {
    return null
  }
  return session
}

/* ─── GET: campaigns with aggregated metrics ─── */
export async function GET() {
  const session = await guardMarketingAccess()
  if (!session) return NextResponse.json({ error: "Forbidden" }, { status: 403 })

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ campaigns: [] })
  }

  const { data: campaigns, error } = await supabase
    .from("marketing_campaigns")
    .select("*")
    .order("created_at", { ascending: false })

  if (error) {
    console.error("[Marketing Campaigns GET Error]", error)
    return NextResponse.json({ error: "Failed to fetch campaigns" }, { status: 500 })
  }

  const { data: sends, error: sendsError } = await loadMarketingSends()

  if (sendsError) return NextResponse.json({ error: "Failed to load campaign metrics" }, { status: 500 })

  const metrics = new Map<string, { sent: number; failed: number; opens: number; openTotal: number; clicks: number; clickTotal: number }>()
  for (const s of sends || []) {
    const m = metrics.get(s.campaign_id) || { sent: 0, failed: 0, opens: 0, openTotal: 0, clicks: 0, clickTotal: 0 }
    if (s.status === "sent") m.sent += 1
    if (s.status === "failed") m.failed += 1
    if (s.opened_at) m.opens += 1
    m.openTotal += s.open_count || 0
    if (s.clicked_at) m.clicks += 1
    m.clickTotal += s.click_count || 0
    metrics.set(s.campaign_id, m)
  }

  return NextResponse.json({
    campaigns: (campaigns || []).map((c) => ({
      id: c.id,
      name: c.name,
      subject: c.subject,
      preheader: c.preheader || "",
      audience: c.audience,
      audienceName: c.audience_name || "",
      provider: c.provider,
      status: c.status,
      recipientCount: c.recipient_count,
      createdBy: c.created_by,
      createdAt: c.created_at,
      sentAt: c.sent_at,
      scheduledFor: c.scheduled_for || null,
      metrics: metrics.get(c.id) || { sent: 0, failed: 0, opens: 0, openTotal: 0, clicks: 0, clickTotal: 0 },
    })),
  })
}

/* ─── POST: send a campaign (or a test email) ─── */
export async function POST(request: Request) {
  const session = await guardMarketingAccess()
  if (!session) return NextResponse.json({ error: "Forbidden" }, { status: 403 })

  try {
    const body = await request.json()
    const {
      name,
      subject,
      preheader,
      html,
      text,
      audience,
      audienceId,
      audienceIds,
      campaignId: requestedCampaignId,
      saveDraft,
      provider,
      manualEmails,
      testEmail,
      scheduledFor,
      from,
      replyTo,
      showHeaderBrand,
      headerText,
    } = body

    if (!isSupabaseConfigured()) {
      return NextResponse.json({ error: "Supabase not configured" }, { status: 500 })
    }

    const providerOverride: EmailProvider | undefined =
      provider === "resend" || provider === "brevo" ? provider : undefined

    if (saveDraft) {
      if (String(subject || "").length > 500 || String(html || "").length > 2_000_000) {
        return NextResponse.json({ error: "Subject must be under 500 characters and email body under 2 MB" }, { status: 400 })
      }
      const selectedIds = Array.isArray(audienceIds) ? [...new Set(audienceIds.map((id: unknown) => String(id)))].slice(0, 20) : []
      const sources = await Promise.all(selectedIds.map(async (id: string) => {
        if (id === "manual") return { id, name: "Pasted recipients" }
        const system = getSystemEmailAudience(id)
        if (system) return { id, name: system.name }
        const { data: savedAudience } = await supabase.from("marketing_audiences").select("name").eq("id", id).maybeSingle()
        return { id, name: savedAudience?.name || "Saved audience" }
      }))
      const now = new Date().toISOString()
      const id = typeof requestedCampaignId === "string" ? requestedCampaignId : crypto.randomUUID()
      const values = {
        name: String(name || subject || "Untitled campaign").slice(0, 200),
        subject: String(subject || ""), preheader: String(preheader || ""), html: String(html || ""),
        text: String(text || htmlToText(String(html || ""))),
        audience: String(audience || "newsletter"),
        audience_id: audience === "saved" ? String(audienceId || "") || null : null,
        audience_sources: sources,
        provider: providerOverride || "default", status: "draft", recipient_count: 0,
        recipients_snapshot: selectedIds.includes("manual") ? parseManualEmails(String(manualEmails || "")) : [],
        from_address: String(from || ""), reply_to: String(replyTo || ""),
        show_header_brand: showHeaderBrand !== false, header_text: String(headerText || "").slice(0, 120),
        audience_name: sources.map((source) => source.name).join(", ") || null,
        scheduled_for: null,
      }
      const draftExists = typeof requestedCampaignId === "string"
        ? await supabase.from("marketing_campaigns").select("status").eq("id", id).maybeSingle()
        : null
      if (draftExists?.error) return NextResponse.json({ error: "Could not verify the campaign draft" }, { status: 500 })
      if (draftExists && draftExists.data?.status !== "draft") return NextResponse.json({ error: "Only campaign drafts can be updated" }, { status: 409 })
      const result = draftExists
        ? await supabase.from("marketing_campaigns").update(values).eq("id", id)
        : await supabase.from("marketing_campaigns").insert({ id, ...values, created_by: session.username || session.name || "admin", created_at: now, sent_at: null })
      if (result.error) {
        console.error("[Marketing Campaign Draft Save Error]", result.error)
        const dbError = result.error as { code?: string; message?: string }
        const missingColumn = String(dbError.message || "").match(/(?:could not find the ['"]([^'"]+)['"] column|column ['"]?([a-z_]+)['"]? of relation)/i)
        if (missingColumn) {
          const column = missingColumn[1] || missingColumn[2]
          const migration = ["show_header_brand", "header_text"].includes(column) ? "migration 225" : "the marketing schema migrations, including 224"
          return NextResponse.json({ error: `Draft save failed because marketing_campaigns.${column} is missing. Apply ${migration}, then retry.` }, { status: 500 })
        }
        const code = dbError.code ? ` (${dbError.code})` : ""
        return NextResponse.json({ error: `Draft save failed${code}. Verify Supabase marketing migrations 224 and 225 are applied, then retry.` }, { status: 500 })
      }
      return NextResponse.json({ success: true, campaignId: id, draft: true })
    }

    if (!subject || !html || String(subject).length > 500 || String(html).length > 2_000_000) {
      return NextResponse.json({ error: "A subject (up to 500 characters) and email body (up to 2 MB) are required" }, { status: 400 })
    }
    const baseUrl = (process.env.NEXT_PUBLIC_BASE_URL || "https://martpoint.com.ng").replace(/\/$/, "")
    const validMailbox = (value: unknown) => {
      const input = String(value || "").trim()
      if (!input || input.length > 320 || /[\r\n]/.test(input)) return false
      const angle = input.match(/^\s*(?:[^<>]*?)<\s*([^<>\s]+)\s*>\s*$/)
      if (/[<>]/.test(input) && !angle) return false
      const address = angle?.[1] || input
      return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(address)
    }
    if ((from !== undefined && !validMailbox(from)) || (replyTo !== undefined && !validMailbox(replyTo))) {
      const invalid = [from !== undefined && !validMailbox(from) ? "From" : "", replyTo !== undefined && !validMailbox(replyTo) ? "Reply-to" : ""].filter(Boolean).join(" and ")
      return NextResponse.json({ error: `${invalid} must contain one valid email address (From can use Name <email@example.com>)` }, { status: 400 })
    }

    // ── Test send: no campaign, no suppression check, fake tracking token ──
    if (testEmail) {
      const to = String(testEmail).trim().toLowerCase()
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
        return NextResponse.json({ error: "Invalid test email address" }, { status: 400 })
      }
      const token = crypto.randomUUID()
      const recipient = { email: to, name: "Test User" }
      const footerSettings = await getEmailFooterSettings()
      const trackedHtml = buildMarketingHtml(applyMergeTags(html, recipient), token, baseUrl, preheader, footerSettings.social, { showBrand: showHeaderBrand !== false, rightText: String(headerText || "").slice(0, 120) })
      const sent = await sendEmail({
        to,
        subject: `[TEST] ${applyMergeTags(subject, recipient)}`,
        text: text || htmlToText(html),
        html: trackedHtml,
        provider: providerOverride,
        route: "marketing",
        useRouteRecipients: false,
        skipBranding: true,
        from: typeof from === "string" ? from.trim() : undefined,
        replyTo: typeof replyTo === "string" ? replyTo.trim() : REPLY_TO.sales,
      })
      return NextResponse.json({ success: sent, test: true })
    }

    // ── Real campaign ──
    const selectedAudienceIds = Array.isArray(audienceIds) ? [...new Set(audienceIds.map((id: unknown) => String(id)))].slice(0, 20) : null
    let recipients: MarketingRecipient[]
    if (selectedAudienceIds?.length) {
      recipients = await getMarketingAudienceRecipients(selectedAudienceIds, String(manualEmails || ""))
    } else if (audience === "manual") {
      recipients = parseManualEmails(String(manualEmails || ""))
    } else if (audience === "saved") {
      recipients = await getSavedAudienceRecipients(String(audienceId || ""))
    } else {
      recipients = await getAudienceRecipients(String(audience || "leads"))
    }

    if (recipients.length === 0) {
      return NextResponse.json({ error: "No recipients for this audience" }, { status: 400 })
    }

    const suppressed = await getSuppressedEmails(recipients.map((r) => r.email))
    const deliverable = recipients.filter((r) => !suppressed.has(r.email))
    const skippedCount = recipients.length - deliverable.length

    if (deliverable.length === 0) {
      return NextResponse.json({ error: `All ${recipients.length} recipients have unsubscribed` }, { status: 400 })
    }

    const campaignId = typeof requestedCampaignId === "string" ? requestedCampaignId : crypto.randomUUID()
    const existingDraft = typeof requestedCampaignId === "string"
      ? await supabase.from("marketing_campaigns").select("status").eq("id", campaignId).maybeSingle()
      : null
    if (existingDraft?.error) return NextResponse.json({ error: "Could not verify the campaign draft" }, { status: 500 })
    if (existingDraft && existingDraft.data?.status !== "draft") return NextResponse.json({ error: "Only campaign drafts can be sent from the editor" }, { status: 409 })
    const now = new Date().toISOString()
    const plainText = text || htmlToText(html)

    // Scheduled send — snapshot recipients now, suppression is re-checked at send time
    const scheduledDate = scheduledFor ? new Date(String(scheduledFor)) : null
    if (scheduledFor && (!scheduledDate || isNaN(scheduledDate.getTime()) || scheduledDate.getTime() <= Date.now())) {
      return NextResponse.json({ error: "Scheduled time must be a valid future date" }, { status: 400 })
    }
    const isScheduled = scheduledDate && !isNaN(scheduledDate.getTime()) && scheduledDate.getTime() > Date.now()

    const settings = await getEmailSettings()
    const fromAddress = typeof from === "string" ? from.trim() : settings.fromEmail || settings.smtp?.fromEmail || process.env.SMTP_FROM_EMAIL || process.env.RESEND_FROM_EMAIL || "MartPoint <hello@martpoint.com.ng>"
    const replyAddress = typeof replyTo === "string" ? replyTo.trim() : REPLY_TO.sales
    let audienceName = ""
    let audienceSources: Array<{ id: string; name: string }> = []
    if (selectedAudienceIds?.length) {
      audienceSources = await Promise.all(selectedAudienceIds.map(async (id: string) => {
        if (id === "manual") return { id, name: "Pasted recipients" }
        const system = getSystemEmailAudience(id)
        if (system) return { id, name: system.name }
        const { data: savedAudience } = await supabase.from("marketing_audiences").select("name").eq("id", id).maybeSingle()
        return { id, name: savedAudience?.name || "Saved audience" }
      }))
      audienceName = audienceSources.map((source) => source.name).join(", ")
    } else if (audience === "saved" && audienceId) {
      const { data: savedAudience } = await supabase.from("marketing_audiences").select("name").eq("id", audienceId).maybeSingle()
      audienceName = savedAudience?.name || "Saved audience"
    }

    const campaignValues = {
      id: campaignId,
      name: name || subject,
      subject,
      preheader: preheader || "",
      html,
      text: plainText,
      audience: audience || "manual",
      audience_id: audience === "saved" ? audienceId || null : null,
      ...(selectedAudienceIds?.length ? { audience_sources: audienceSources } : {}),
      provider: providerOverride || "default",
      status: isScheduled ? "scheduled" : "sending",
      recipient_count: deliverable.length,
      recipients_snapshot: deliverable,
      from_address: fromAddress,
      reply_to: replyAddress,
      show_header_brand: showHeaderBrand !== false,
      header_text: String(headerText || "").slice(0, 120),
      audience_name: audienceName || null,
      scheduled_for: isScheduled ? scheduledDate.toISOString() : null,
      created_by: session.username || session.name || "admin",
      created_at: now,
      sent_at: isScheduled ? null : now,
    }
    const campaignWrite = existingDraft
      ? await supabase.from("marketing_campaigns").update(campaignValues).eq("id", campaignId)
      : await supabase.from("marketing_campaigns").insert(campaignValues)
    const insertError = campaignWrite.error

    if (insertError) {
      console.error("[Marketing Campaign Insert Error]", insertError)
      return NextResponse.json({ error: "Failed to create campaign" }, { status: 500 })
    }

    if (isScheduled) {
      return NextResponse.json({
        success: true,
        campaignId,
        scheduled: true,
        scheduledFor: scheduledDate.toISOString(),
        recipients: deliverable.length,
        skipped: skippedCount,
      })
    }

    const result = await executeCampaign(campaignId)

    return NextResponse.json({
      success: result.sent > 0,
      campaignId,
      sent: result.sent,
      failed: result.failed,
      skipped: result.skipped + skippedCount,
    })
  } catch {
    return NextResponse.json({ error: "Failed to send campaign" }, { status: 500 })
  }
}
