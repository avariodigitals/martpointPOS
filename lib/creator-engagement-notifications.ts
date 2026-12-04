import { sendCreatorNotification, pushCreatorNotification } from "@/lib/creator-notifications"
import { supabase } from "@/lib/supabase"

export type CreatorEngagementNoticeTemplate =
  | "creator_engagement_invitation"
  | "creator_engagement_invitation_reminder"
  | "creator_engagement_invitation_expired"
  | "creator_engagement_proposal_updated"
  | "creator_engagement_agreement_issued"
  | "creator_engagement_agreement_accepted"
  | "creator_engagement_activated"
  | "creator_engagement_deliverable_assigned"
  | "creator_engagement_deliverable_reminder"
  | "creator_engagement_deliverable_overdue"
  | "creator_engagement_deliverable_reviewed"
  | "creator_engagement_performance_report"
  | "creator_engagement_payment_approved"
  | "creator_engagement_payment_completed"
  | "creator_engagement_rights_expiry"
  | "creator_engagement_expiry"
  | "creator_engagement_completed"
  | "creator_engagement_suspended"
  | "creator_engagement_resumed"
  | "creator_engagement_terminated"

/**
 * Send a single, idempotent programme notice through the shared email and
 * creator-portal notification services. The unique event key is the retry and
 * duplicate-send boundary for scheduled lifecycle reminders.
 */
export async function notifyCreatorEngagement(input: {
  eventKey: string
  creatorId: string
  template: CreatorEngagementNoticeTemplate
  title: string
  body: string
  variables: Record<string, string | number | null | undefined>
}): Promise<{ sent: boolean; duplicate?: boolean; claimed?: boolean; completed?: boolean }> {
  const eventKey = input.eventKey.slice(0, 240)
  const { error: claimError } = await supabase.from("creator_engagement_notification_events").insert({
    event_key: eventKey,
    creator_id: input.creatorId,
    template_key: input.template,
    status: "CLAIMED",
  })
  if (claimError) {
    if (claimError.code !== "23505") {
      console.error("[creator-engagement notification] claim failed", claimError)
      return { sent: false }
    }
    const { data: previous } = await supabase.from("creator_engagement_notification_events").select("status,attempts").eq("event_key", eventKey).maybeSingle()
    if (previous?.status !== "FAILED" || Number(previous.attempts) >= 3) return { sent: false, duplicate: true }
    const { data: retry } = await supabase.from("creator_engagement_notification_events").update({ status: "CLAIMED", attempts: Number(previous.attempts) + 1, error_message: null, completed_at: null }).eq("event_key", eventKey).eq("status", "FAILED").lt("attempts", 3).select("event_key").maybeSingle()
    if (!retry) return { sent: false, duplicate: true }
  }

  const { data: creator } = await supabase.from("creators").select("full_name,email").eq("id", input.creatorId).maybeSingle()
  const fullName = String(creator?.full_name || "Creator")
  const portalUrl = `${process.env.NEXT_PUBLIC_BASE_URL || "https://martpoint.com.ng"}/creator/engagements`
  const { data: event } = await supabase.from("creator_engagement_notification_events").select("in_app_sent").eq("event_key", eventKey).maybeSingle()
  if (!event?.in_app_sent) {
    await pushCreatorNotification({ creatorId: input.creatorId, type: input.template.toUpperCase(), title: input.title, body: input.body, link: "/creator/engagements" })
    await supabase.from("creator_engagement_notification_events").update({ in_app_sent: true }).eq("event_key", eventKey).eq("in_app_sent", false)
  }
  const { data: programme } = await supabase.from("creator_engagement_programmes").select("notification_settings").eq("programme_key", "MARTPOINT_CEP").maybeSingle()
  const settings = (programme?.notification_settings || {}) as { emailEnabled?: boolean }
  const emailEnabled = settings.emailEnabled !== false
  const sent = emailEnabled && creator?.email
    ? await sendCreatorNotification({ template: input.template, to: String(creator.email), creatorId: input.creatorId, vars: { fullName, portalUrl, ...input.variables } })
    : false
  await supabase.from("creator_engagement_notification_events").update({ status: sent || !emailEnabled ? "SENT" : "FAILED", error_message: sent || !emailEnabled ? null : creator?.email ? "email provider rejected send" : "creator email unavailable", completed_at: new Date().toISOString() }).eq("event_key", eventKey).eq("status", "CLAIMED")
  return { sent, claimed: true, completed: sent || !emailEnabled }
}
