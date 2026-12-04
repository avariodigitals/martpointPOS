import { NextResponse } from "next/server"
import { isSupabaseConfigured, supabase } from "@/lib/supabase"
import { notifyCreatorEngagement } from "@/lib/creator-engagement-notifications"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60

function authorized(request: Request) {
  const expected = process.env.CRON_SECRET
  return expected ? request.headers.get("authorization") === `Bearer ${expected}` : process.env.NODE_ENV !== "production"
}

export async function GET(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  if (!isSupabaseConfigured()) return NextResponse.json({ ok: true, skipped: "Supabase is not configured" })
  const today = new Date().toISOString().slice(0, 10)
  const diffDays = (date: string) => Math.round((Date.parse(`${date.slice(0, 10)}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000)
  const { data: programme } = await supabase.from("creator_engagement_programmes").select("notification_settings").eq("programme_key", "MARTPOINT_CEP").maybeSingle()
  const settings = (programme?.notification_settings || {}) as { invitationReminderDays?: number[]; deliverableReminderDays?: number[]; engagementExpiryDays?: number[] }
  let reminders = 0

  const { data: invitations } = await supabase.from("creator_engagement_invitations")
    .select("id,title,creator_id,expires_at").in("status", ["ISSUED", "UNDER_NEGOTIATION"]).not("expires_at", "is", null).limit(300)
  for (const invitation of invitations || []) {
    const expiresAt = String(invitation.expires_at)
    const expiresOn = expiresAt.slice(0, 10)
    const days = diffDays(expiresOn)
    if (Date.parse(expiresAt) <= Date.now()) {
      const result = await notifyCreatorEngagement({ eventKey: `cep:invitation:${invitation.id}:expired`, creatorId: invitation.creator_id, template: "creator_engagement_invitation_expired", title: "Creator Engagement invitation expired", body: `The invitation for ${invitation.title} has expired.`, variables: { title: invitation.title } })
      if (result.claimed || result.duplicate) reminders++
    } else if (days === 0 || (settings.invitationReminderDays || [7, 3, 1]).includes(days)) {
      const result = await notifyCreatorEngagement({ eventKey: `cep:invitation:${invitation.id}:reminder:${days}`, creatorId: invitation.creator_id, template: "creator_engagement_invitation_reminder", title: days === 0 ? "Invitation expires today" : `Invitation expires in ${days} day${days === 1 ? "" : "s"}`, body: `Respond to ${invitation.title} before it expires on ${expiresOn}.`, variables: { title: invitation.title, expiresAt: expiresOn } })
      if (result.claimed || result.duplicate) reminders++
    }
  }

  const { data: deliverables } = await supabase.from("creator_engagement_deliverables")
    .select("id,title,status,submission_due_at,engagement_id,creator_engagements(creator_id,creator_engagement_invitations(title))")
    .in("creator_engagements.status", ["ACTIVE", "SCHEDULED"]).not("status", "in", "(COMPLETED,CANCELLED,WAIVED,REJECTED)").not("submission_due_at", "is", null).limit(500)
  for (const deliverable of deliverables || []) {
    const engagement = Array.isArray(deliverable.creator_engagements) ? deliverable.creator_engagements[0] : deliverable.creator_engagements
    if (!engagement?.creator_id || !deliverable.submission_due_at) continue
    const titleRel = Array.isArray(engagement.creator_engagement_invitations) ? engagement.creator_engagement_invitations[0] : engagement.creator_engagement_invitations
    const title = String(titleRel?.title || "Creator Engagement")
    const dueOn = String(deliverable.submission_due_at).slice(0, 10)
    const days = diffDays(dueOn)
    if (days < 0 && days >= -1) {
      const result = await notifyCreatorEngagement({ eventKey: `cep:deliverable:${deliverable.id}:overdue`, creatorId: engagement.creator_id, template: "creator_engagement_deliverable_overdue", title: "A contracted deliverable is overdue", body: `${deliverable.title} for ${title} passed its agreed due date.`, variables: { title, deliverableTitle: deliverable.title, dueDate: dueOn } })
      if (result.claimed || result.duplicate) reminders++
    } else if ((settings.deliverableReminderDays || [3, 1]).includes(days)) {
      const result = await notifyCreatorEngagement({ eventKey: `cep:deliverable:${deliverable.id}:reminder:${days}`, creatorId: engagement.creator_id, template: "creator_engagement_deliverable_reminder", title: `Deliverable due in ${days} day${days === 1 ? "" : "s"}`, body: `${deliverable.title} is due on ${dueOn}.`, variables: { title, deliverableTitle: deliverable.title, dueDate: dueOn } })
      if (result.claimed || result.duplicate) reminders++
    }
  }

  const { data: ending } = await supabase.from("creator_engagements")
    .select("id,creator_id,ends_on,status,creator_engagement_invitations(title)").in("status", ["ACTIVE", "SCHEDULED"]).limit(500)
  for (const engagement of ending || []) {
    const days = diffDays(engagement.ends_on)
    if (!(settings.engagementExpiryDays || [30, 14, 7]).includes(days)) continue
    const titleRel = Array.isArray(engagement.creator_engagement_invitations) ? engagement.creator_engagement_invitations[0] : engagement.creator_engagement_invitations
    const title = String(titleRel?.title || "Creator Engagement")
    const result = await notifyCreatorEngagement({ eventKey: `cep:engagement:${engagement.id}:expiry:${days}`, creatorId: engagement.creator_id, template: "creator_engagement_expiry", title: `Engagement ends in ${days} days`, body: `${title} ends on ${engagement.ends_on}. Any renewal requires a new approved proposal and agreement.`, variables: { title, endsOn: engagement.ends_on, days } })
    if (result.claimed || result.duplicate) reminders++
  }

  const { data: lifecycle, error } = await supabase.rpc("run_creator_engagement_lifecycle")
  if (error) return NextResponse.json({ ok: false, error: "Creator Engagement lifecycle migration is not applied." }, { status: 503 })
  const { data: notices } = await supabase.from("creator_content_rights_notices")
    .select("id,days_before_expiry,creator_content_usage_rights(expires_on,engagement_id,creator_engagements(creator_id))")
    .is("notified_at", null).limit(300)
  let notified = 0
  for (const notice of notices || []) {
    const right = Array.isArray(notice.creator_content_usage_rights) ? notice.creator_content_usage_rights[0] : notice.creator_content_usage_rights
    const engagement = right && (Array.isArray(right.creator_engagements) ? right.creator_engagements[0] : right.creator_engagements)
    if (!engagement?.creator_id) continue
    const days = Number(notice.days_before_expiry)
    const title = days === 0 ? "Content usage rights have expired" : `Content usage rights expiry notice · ${days} days`
    const body = days === 0 ? "A content licence on your engagement has expired. Please contact MartPoint before any further use." : `A content licence is scheduled to expire on ${right.expires_on}. Contact MartPoint if renewal terms are needed.`
    const result = await notifyCreatorEngagement({ eventKey: `cep:rights:${notice.id}:notice`, creatorId: engagement.creator_id, template: "creator_engagement_rights_expiry", title, body, variables: { title: "your engagement", expiresOn: right.expires_on || "now", days } })
    if (result.completed || result.duplicate) {
      await supabase.from("creator_content_rights_notices").update({ notified_at: new Date().toISOString() }).eq("id", notice.id).is("notified_at", null)
      notified++
    }
  }

  const { data: expiredInvitationEvents } = await supabase.from("creator_engagement_state_history").select("entity_id")
    .eq("entity_type", "INVITATION").eq("to_status", "EXPIRED").gte("created_at", `${today}T00:00:00.000Z`).limit(300)
  for (const event of expiredInvitationEvents || []) {
    const { data: invitation } = await supabase.from("creator_engagement_invitations").select("id,title,creator_id").eq("id", event.entity_id).maybeSingle()
    if (!invitation) continue
    const result = await notifyCreatorEngagement({ eventKey: `cep:invitation:${invitation.id}:expired`, creatorId: invitation.creator_id, template: "creator_engagement_invitation_expired", title: "Creator Engagement invitation expired", body: `The invitation for ${invitation.title} has expired.`, variables: { title: invitation.title } })
    if (result.claimed || result.duplicate) reminders++
  }

  const { data: changes } = await supabase.from("creator_engagement_state_history").select("entity_id,to_status,created_at")
    .eq("entity_type", "ENGAGEMENT").in("to_status", ["ACTIVE", "COMPLETED", "TERMINATED"]).gte("created_at", `${today}T00:00:00.000Z`).limit(500)
  for (const change of changes || []) {
    const { data: engagement } = await supabase.from("creator_engagements").select("id,creator_id,starts_on,ends_on,creator_engagement_invitations(title)").eq("id", change.entity_id).maybeSingle()
    if (!engagement) continue
    const titleRel = Array.isArray(engagement.creator_engagement_invitations) ? engagement.creator_engagement_invitations[0] : engagement.creator_engagement_invitations
    const title = String(titleRel?.title || "Creator Engagement")
    const active = change.to_status === "ACTIVE"
    const terminated = change.to_status === "TERMINATED"
    const result = await notifyCreatorEngagement({ eventKey: `cep:engagement:${engagement.id}:${change.to_status.toLowerCase()}`, creatorId: engagement.creator_id, template: terminated ? "creator_engagement_terminated" : active ? "creator_engagement_activated" : "creator_engagement_completed", title: terminated ? "Creator Engagement terminated" : active ? "Creator Engagement is active" : "Creator Engagement completed", body: active ? `${title} is active from ${engagement.starts_on}.` : terminated ? `${title} reached its approved termination date.` : `${title} has reached its term end.`, variables: { title, startsOn: engagement.starts_on, endsOn: engagement.ends_on, effectiveDate: today } })
    if (result.claimed || result.duplicate) reminders++
  }
  return NextResponse.json({ ok: true, lifecycle, reminderEvents: reminders, rightsNoticesSent: notified })
}
