import { NextResponse } from "next/server"
import { z } from "zod"
import { authorizeAdmin } from "@/lib/admin-auth"
import { auditContextFromSession, recordAudit } from "@/lib/audit"
import { sendCreatorNotification } from "@/lib/creator-notifications"
import { pushCreatorNotification } from "@/lib/creator-notifications"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, denied } = await authorizeAdmin("creator.engagement.manage")
  if (denied) return denied
  const { id } = await params
  const body = z.object({ confirmIssue: z.literal(true), expiresInDays: z.number().int().min(1).max(30).default(14) }).safeParse(await request.json().catch(() => null))
  if (!body.success) return NextResponse.json({ error: "Confirm issuance and provide a valid expiry period." }, { status: 400 })
  const { data: invitation, error } = await supabase.from("creator_engagement_invitations")
    .select("id,title,status,current_revision,approved_by,created_by,creator_id,creators(full_name,email,status,engagement_eligibility_status,identity_verification_status,compliance_status),creator_engagement_proposal_revisions(revision,status,proposal)")
    .eq("id", id).maybeSingle()
  if (error || !invitation) return NextResponse.json({ error: "Invitation not found" }, { status: 404 })
  if (invitation.status !== "PENDING_INTERNAL_APPROVAL" || !invitation.approved_by) return NextResponse.json({ error: "An approved proposal is required before issuance." }, { status: 409 })
  const creatorRel = Array.isArray(invitation.creators) ? invitation.creators[0] : invitation.creators
  if (!creatorRel || creatorRel.status !== "ACTIVE" || creatorRel.engagement_eligibility_status !== "ELIGIBLE" || creatorRel.identity_verification_status !== "VERIFIED" || creatorRel.compliance_status !== "CLEAR") {
    return NextResponse.json({ error: "Creator eligibility changed; this invitation cannot be issued." }, { status: 409 })
  }
  const revision = Array.isArray(invitation.creator_engagement_proposal_revisions)
    ? invitation.creator_engagement_proposal_revisions.find((value) => value.revision === invitation.current_revision && value.status === "CURRENT")
    : null
  if (!revision) return NextResponse.json({ error: "Current proposal revision is missing." }, { status: 409 })

  const now = new Date()
  const expiresAt = new Date(now.getTime() + body.data.expiresInDays * 24 * 60 * 60 * 1000).toISOString()
  const { data: claimed, error: claimError } = await supabase.from("creator_engagement_invitations").update({
    status: "ISSUED", issued_at: now.toISOString(), expires_at: expiresAt, updated_at: now.toISOString(),
  }).eq("id", id).eq("status", "PENDING_INTERNAL_APPROVAL").not("approved_by", "is", null).select("id").maybeSingle()
  if (claimError || !claimed) return NextResponse.json({ error: "Invitation changed before issuance." }, { status: 409 })

  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://martpoint.com.ng"
  const url = `${baseUrl}/creator/engagements`
  const creatorName = String(creatorRel.full_name || "Creator")
  const { data: programme } = await supabase.from("creator_engagement_programmes").select("notification_settings").eq("programme_key", "MARTPOINT_CEP").maybeSingle()
  const notificationSettings = (programme?.notification_settings || {}) as { emailEnabled?: boolean }
  const template = invitation.current_revision > 1 ? "creator_engagement_proposal_updated" : "creator_engagement_invitation"
  const sent = notificationSettings.emailEnabled === false || await sendCreatorNotification({ template, to: String(creatorRel.email), creatorId: invitation.creator_id, vars: { fullName: creatorName, title: invitation.title, expiresAt: new Date(expiresAt).toLocaleDateString("en-GB"), revision: invitation.current_revision, portalUrl: url } })
  if (!sent) {
    await supabase.from("creator_engagement_invitations").update({ status: "PENDING_INTERNAL_APPROVAL", issued_at: null, expires_at: null, updated_at: new Date().toISOString() }).eq("id", id).eq("status", "ISSUED")
    return NextResponse.json({ error: "Invitation email was not accepted by the configured sender. The invitation remains unissued." }, { status: 502 })
  }
  await supabase.from("creator_engagement_state_history").insert({ entity_type: "INVITATION", entity_id: id, from_status: "PENDING_INTERNAL_APPROVAL", to_status: "ISSUED", reason: "Approved proposal issued to creator through authenticated portal.", actor_type: "ADMIN", actor_id: session.userId, metadata: { revision: invitation.current_revision, expiresAt } })
  await pushCreatorNotification({ creatorId: invitation.creator_id, type: "ENGAGEMENT_INVITATION", title: "A private creator engagement invitation is ready", body: `Review: ${invitation.title}`, link: "/creator/engagements" })
  await recordAudit(auditContextFromSession(session, request), { action: "CREATOR_ENGAGEMENT_INVITATION_ISSUED", entityType: "creator_engagement_invitation", entityId: id, metadata: { revision: invitation.current_revision, expiresAt } })
  return NextResponse.json({ success: true, expiresAt })
}
