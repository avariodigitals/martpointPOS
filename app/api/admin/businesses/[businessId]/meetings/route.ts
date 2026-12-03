import { NextResponse } from "next/server"
import { z } from "zod"
import { authorizeAdmin } from "@/lib/admin-auth"
import { supabase, isSupabaseConfigured } from "@/lib/supabase"
import { isValidTimeZone } from "@/lib/scheduling"
import { sendEmail } from "@/lib/email"
import { escapeHtml } from "@/lib/email-html"
import { auditContextFromSession, recordAudit } from "@/lib/audit"

export const dynamic = "force-dynamic"

const createSchema = z.object({
  title: z.string().trim().min(1).max(200),
  scheduledAt: z.string().min(1),
  durationMinutes: z.number().int().min(10).max(240).default(30),
  timezone: z.string().default("Africa/Lagos"),
  meetingLink: z.string().trim().max(2000).optional().or(z.literal("")).refine(
    (value) => !value || /^https?:\/\//i.test(value),
    "Meeting link must start with http:// or https://"
  ),
  provider: z.string().trim().max(100).optional().or(z.literal("")),
  notes: z.string().trim().max(5000).optional().or(z.literal("")),
})

export async function GET(_: Request, { params }: { params: Promise<{ businessId: string }> }) {
  const { denied } = await authorizeAdmin("businesses", "view")
  if (denied) return denied
  if (!isSupabaseConfigured()) return NextResponse.json({ error: "Meeting records are unavailable" }, { status: 503 })

  const { businessId } = await params
  const { data, error } = await supabase
    .from("business_meetings")
    .select("*")
    .eq("business_id", businessId)
    .order("scheduled_at", { ascending: false })

  if (error) {
    console.error("[business meetings] GET failed:", error.message)
    return NextResponse.json({ error: "Could not load business meetings" }, { status: 500 })
  }
  return NextResponse.json({ meetings: data || [] })
}

export async function POST(request: Request, { params }: { params: Promise<{ businessId: string }> }) {
  const { session, denied } = await authorizeAdmin("businesses", "update")
  if (denied) return denied
  if (!isSupabaseConfigured()) return NextResponse.json({ error: "Meeting records are unavailable" }, { status: 503 })

  const { businessId } = await params
  const parsed = createSchema.safeParse(await request.json().catch(() => ({})))
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid meeting details" }, { status: 400 })
  const body = parsed.data
  const scheduledAt = new Date(body.scheduledAt)
  if (Number.isNaN(scheduledAt.getTime()) || scheduledAt.getTime() <= Date.now()) {
    return NextResponse.json({ error: "Choose a future meeting date and time" }, { status: 400 })
  }
  if (!isValidTimeZone(body.timezone)) return NextResponse.json({ error: "Choose a valid time zone" }, { status: 400 })

  const { data: business, error: businessError } = await supabase
    .from("businesses")
    .select("id, business_name, primary_contact_name, primary_email")
    .eq("id", businessId)
    .maybeSingle()
  if (businessError || !business) return NextResponse.json({ error: "Business not found" }, { status: 404 })

  const now = new Date().toISOString()
  const { data: meeting, error } = await supabase
    .from("business_meetings")
    .insert({
      business_id: businessId,
      title: body.title,
      scheduled_at: scheduledAt.toISOString(),
      duration_minutes: body.durationMinutes,
      timezone: body.timezone,
      meeting_link: body.meetingLink || null,
      provider: body.provider || null,
      notes: body.notes || null,
      status: "SCHEDULED",
      created_by: session.userId,
      created_at: now,
      updated_at: now,
    })
    .select("*")
    .single()

  if (error || !meeting) {
    console.error("[business meetings] create failed:", error?.message)
    return NextResponse.json({ error: "Could not schedule this meeting" }, { status: 500 })
  }

  let emailSent = false
  if (business.primary_email) {
    const when = scheduledAt.toLocaleString("en-NG", {
      dateStyle: "full",
      timeStyle: "short",
      timeZone: body.timezone,
    })
    const joinLine = body.meetingLink ? `\nMeeting link: ${body.meetingLink}` : ""
    try {
      emailSent = await sendEmail({
        to: String(business.primary_email),
        subject: `Meeting scheduled with MartPoint — ${String(business.business_name)}`,
        text: `Hello ${String(business.primary_contact_name || "there")},\n\nA meeting with MartPoint has been scheduled.\n\n${body.title}\n${when} (${body.timezone})\nDuration: ${body.durationMinutes} minutes${joinLine}${body.notes ? `\n\nDetails: ${body.notes}` : ""}\n\nIf you need to change this meeting, reply to this email or contact sales@martpoint.com.ng.`,
        html: `<p>Hello ${escapeHtml(String(business.primary_contact_name || "there"))},</p><p>A meeting with MartPoint has been scheduled.</p><p><strong>${escapeHtml(body.title)}</strong><br>${escapeHtml(when)} (${escapeHtml(body.timezone)})<br>Duration: ${body.durationMinutes} minutes${body.meetingLink ? `<br><a href="${escapeHtml(body.meetingLink)}">Join meeting</a>` : ""}</p>${body.notes ? `<p>${escapeHtml(body.notes).replace(/\n/g, "<br>")}</p>` : ""}<p>If you need to change this meeting, reply to this email or contact sales@martpoint.com.ng.</p>`,
        route: "business_onboarding",
        useRouteRecipients: false,
        replyTo: "sales@martpoint.com.ng",
      })
    } catch (emailError) {
      console.error("[business meetings] contact email failed:", emailError)
    }
    await supabase.from("business_meetings")
      .update({ email_sent: emailSent, email_sent_at: emailSent ? new Date().toISOString() : null, updated_at: new Date().toISOString() })
      .eq("id", meeting.id)
  }

  await recordAudit(auditContextFromSession(session, request), {
    action: "BUSINESS_MEETING_SCHEDULED",
    entityType: "business",
    entityId: businessId,
    metadata: { meetingId: meeting.id, title: body.title, scheduledAt: scheduledAt.toISOString(), emailSent },
  })

  return NextResponse.json({ success: true, meeting: { ...meeting, email_sent: emailSent }, emailSent })
}

const statusSchema = z.object({ status: z.enum(["COMPLETED", "CANCELLED", "NO_SHOW"]) })

export async function PATCH(request: Request, { params }: { params: Promise<{ businessId: string }> }) {
  const { session, denied } = await authorizeAdmin("businesses", "update")
  if (denied) return denied
  if (!isSupabaseConfigured()) return NextResponse.json({ error: "Meeting records are unavailable" }, { status: 503 })
  const { businessId } = await params
  const body = statusSchema.safeParse(await request.json().catch(() => ({})))
  if (!body.success) return NextResponse.json({ error: "Invalid meeting status" }, { status: 400 })
  const meetingId = new URL(request.url).searchParams.get("meetingId")
  if (!meetingId) return NextResponse.json({ error: "Meeting ID is required" }, { status: 400 })

  const { data, error } = await supabase.from("business_meetings")
    .update({ status: body.data.status, updated_at: new Date().toISOString() })
    .eq("id", meetingId)
    .eq("business_id", businessId)
    .select("id, status")
    .maybeSingle()
  if (error || !data) return NextResponse.json({ error: "Could not update meeting status" }, { status: 500 })

  await recordAudit(auditContextFromSession(session, request), {
    action: "BUSINESS_MEETING_STATUS_UPDATED",
    entityType: "business",
    entityId: businessId,
    metadata: { meetingId, status: body.data.status },
  })
  return NextResponse.json({ success: true })
}
