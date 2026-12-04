import { NextResponse } from "next/server"
import { authorizeAdmin } from "@/lib/admin-auth"
import { auditContextFromSession, recordAudit } from "@/lib/audit"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, denied } = await authorizeAdmin("creator.engagement.approve")
  if (denied) return denied
  const { id } = await params
  const { data: invitation, error } = await supabase.from("creator_engagement_invitations")
    .select("id,status,created_by,current_revision").eq("id", id).maybeSingle()
  if (error || !invitation) return NextResponse.json({ error: "Invitation not found" }, { status: 404 })
  if (invitation.status !== "PENDING_INTERNAL_APPROVAL") return NextResponse.json({ error: "Invitation is not awaiting approval" }, { status: 409 })
  if (invitation.created_by === session.userId) return NextResponse.json({ error: "The requester cannot approve their own invitation." }, { status: 403 })
  const now = new Date().toISOString()
  const { data: changed, error: updateError } = await supabase.from("creator_engagement_invitations")
    .update({ approved_by: session.userId, approved_at: now, updated_at: now })
    .eq("id", id).eq("status", "PENDING_INTERNAL_APPROVAL").is("approved_at", null).select("id").maybeSingle()
  if (updateError || !changed) return NextResponse.json({ error: "Invitation changed before approval; refresh and review it again." }, { status: 409 })
  await supabase.from("creator_engagement_state_history").insert({
    entity_type: "INVITATION", entity_id: id, from_status: invitation.status, to_status: invitation.status,
    reason: "Invitation proposal approved for issuance.", actor_type: "ADMIN", actor_id: session.userId,
    metadata: { revision: invitation.current_revision },
  })
  await recordAudit(auditContextFromSession(session, request), { action: "CREATOR_ENGAGEMENT_INVITATION_APPROVED", entityType: "creator_engagement_invitation", entityId: id, metadata: { revision: invitation.current_revision } })
  return NextResponse.json({ success: true })
}
