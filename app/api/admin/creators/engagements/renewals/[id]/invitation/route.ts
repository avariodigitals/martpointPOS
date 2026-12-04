import { NextResponse } from "next/server"
import { authorizeAdmin } from "@/lib/admin-auth"
import { auditContextFromSession, recordAudit } from "@/lib/audit"
import { proposalHash } from "@/lib/creator-engagement"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"
function addCalendarMonths(dateText: string, months: number) {
  const [year, month, day] = dateText.split("-").map(Number)
  const next = new Date(Date.UTC(year, month - 1 + months, 1))
  const lastDay = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate()
  return new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth(), Math.min(day, lastDay))).toISOString().slice(0, 10)
}
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, denied } = await authorizeAdmin("creator.engagement.manage"); if (denied) return denied
  const { id } = await params
  const { data: renewal } = await supabase.from("creator_engagement_renewals").select("id,status,engagement_id,creator_engagements(id,programme_id,creator_id,ends_on,creator_engagement_invitations(id,title,engagement_type_id,tier_id,creator_engagement_proposal_revisions(revision,proposal,status)))").eq("id", id).maybeSingle()
  if (!renewal || renewal.status !== "APPROVED") return NextResponse.json({ error: "An approved renewal review is required." }, { status: 409 })
  const engagement = Array.isArray(renewal.creator_engagements) ? renewal.creator_engagements[0] : renewal.creator_engagements
  const invitation = engagement && (Array.isArray(engagement.creator_engagement_invitations) ? engagement.creator_engagement_invitations[0] : engagement.creator_engagement_invitations)
  const revisions = invitation?.creator_engagement_proposal_revisions
  const accepted = Array.isArray(revisions) ? revisions.find((r) => r.status === "ACCEPTED") : null
  if (!engagement || !invitation || !accepted) return NextResponse.json({ error: "Previous accepted proposal could not be loaded." }, { status: 409 })
  const startsOn = new Date(Date.parse(`${engagement.ends_on}T00:00:00Z`) + 86400000).toISOString().slice(0, 10)
  const end = addCalendarMonths(startsOn, 3)
  const endsOn = end > startsOn ? new Date(Date.parse(`${end}T00:00:00Z`) - 86400000).toISOString().slice(0, 10) : end
  const proposal = { ...(accepted.proposal as Record<string, unknown>), startsOn, endsOn, proposer: "MARTPOINT", submittedAt: new Date().toISOString(), renewalOfEngagementId: engagement.id }
  const { data: invitationId, error } = await supabase.rpc("create_creator_engagement_invitation", { p_programme_id: engagement.programme_id, p_creator_id: engagement.creator_id, p_title: `${invitation.title} — renewal`, p_type_id: invitation.engagement_type_id, p_tier_id: invitation.tier_id, p_proposal: proposal, p_terms_sha256: proposalHash(proposal), p_actor_id: session.userId, p_renewal_of_engagement_id: engagement.id })
  if (error || !invitationId) return NextResponse.json({ error: error?.message || "Could not create renewal proposal." }, { status: 409 })
  await recordAudit(auditContextFromSession(session, request), { action: "CREATOR_ENGAGEMENT_RENEWAL_PROPOSAL_CREATED", entityType: "creator_engagement_renewal", entityId: id, metadata: { newInvitationId: invitationId, previousEngagementId: engagement.id } })
  return NextResponse.json({ success: true, invitationId }, { status: 201 })
}
