import { NextResponse } from "next/server"
import { authorizeAdmin } from "@/lib/admin-auth"
import { auditContextFromSession, recordAudit } from "@/lib/audit"
import { proposalHash } from "@/lib/creator-engagement"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, denied } = await authorizeAdmin("creator.engagement.manage")
  if (denied) return denied
  const { id } = await params
  const { data: invitation } = await supabase.from("creator_engagement_invitations").select("id,title,creator_id,status,current_revision").eq("id", id).maybeSingle()
  if (!invitation || invitation.status !== "UNDER_NEGOTIATION") return NextResponse.json({ error: "Invitation is not under negotiation." }, { status: 409 })
  const { data: current } = await supabase.from("creator_engagement_proposal_revisions").select("proposal").eq("invitation_id", id).eq("revision", invitation.current_revision).eq("source", "CREATOR").eq("status", "CURRENT").maybeSingle()
  if (!current?.proposal) return NextResponse.json({ error: "Creator counterproposal is missing." }, { status: 409 })
  const { data: revision, error } = await supabase.rpc("reissue_creator_engagement_counterproposal", { p_invitation_id: id, p_actor_id: session.userId, p_terms_sha256: proposalHash(current.proposal) })
  if (error || !revision) return NextResponse.json({ error: error?.message || "Could not submit counterproposal for approval" }, { status: 409 })
  await recordAudit(auditContextFromSession(session, request), { action: "CREATOR_ENGAGEMENT_COUNTERPROPOSAL_ADOPTED", entityType: "creator_engagement_invitation", entityId: id, metadata: { revision } })
  return NextResponse.json({ success: true, revision })
}
