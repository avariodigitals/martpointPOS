import { NextResponse } from "next/server"
import { authorizeCreator } from "@/lib/creator-auth"
import { proposalHash, proposalSchema } from "@/lib/creator-engagement"
import { pushCreatorNotification } from "@/lib/creator-notifications"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"

export async function GET() {
  const { creator, denied } = await authorizeCreator()
  if (denied) return denied
  const { data: invitations, error } = await supabase.from("creator_engagement_invitations")
    .select("id,title,status,current_revision,expires_at,issued_at,accepted_at,created_at,creator_engagement_proposal_revisions(revision,source,status,proposal,created_at)")
    .eq("creator_id", creator.id).order("created_at", { ascending: false })
  if (error) return NextResponse.json({ error: "Creator Engagement Programme is not available yet." }, { status: 503 })
  const { data: engagements, error: engagementError } = await supabase.from("creator_engagements")
    .select("id,status,starts_on,ends_on,created_at,invitation_id,creator_engagement_invitations(title),creator_engagement_agreements(id,agreement_reference,status,current_version,starts_on,ends_on,executed_at,creator_engagement_agreement_versions(id,version,preview_sha256,executed_document_sha256)),creator_engagement_payment_schedules(id,milestone_key,description,amount_minor,currency,due_on,status,paid_amount_minor),creator_engagement_scorecards(id,period_start,period_end,score,classification,results,agreed_at),creator_content_usage_rights(id,licence_type,platforms,organic_allowed,paid_ads_allowed,expires_on,status,territory),creator_engagement_terminations(id,grounds,reason,effective_date,status)")
    .eq("creator_id", creator.id).order("created_at", { ascending: false })
  if (engagementError) return NextResponse.json({ error: "Could not load engagement agreements" }, { status: 503 })
  return NextResponse.json({ invitations: invitations || [], engagements: engagements || [] })
}

export async function POST(request: Request) {
  const { creator, denied } = await authorizeCreator()
  if (denied) return denied
  const body = await request.json().catch(() => null) as Record<string, unknown> | null
  if (!body || typeof body.invitationId !== "string" || !["ACCEPT","DECLINE","COUNTER"].includes(String(body.action))) {
    return NextResponse.json({ error: "Invalid invitation response." }, { status: 400 })
  }
  let counterproposal: unknown = null
  let hash: string | null = null
  if (body.action === "COUNTER") {
    const parsed = proposalSchema.safeParse(body.proposal)
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid counterproposal." }, { status: 400 })
    counterproposal = { ...parsed.data, proposer: "CREATOR", submittedAt: new Date().toISOString() }
    hash = proposalHash(counterproposal)
  }
  const { data: revision, error } = await supabase.rpc("respond_creator_engagement_invitation", {
    p_invitation_id: body.invitationId,
    p_creator_id: creator.id,
    p_action: body.action,
    p_counterproposal: counterproposal,
    p_terms_sha256: hash,
  })
  if (error) return NextResponse.json({ error: error.message }, { status: 409 })
  if (revision === -1) return NextResponse.json({ error: "Invitation has expired." }, { status: 410 })
  if (body.action !== "COUNTER") {
    const title = body.action === "ACCEPT" ? "Invitation accepted" : "Invitation declined"
    await pushCreatorNotification({ creatorId: creator.id, type: "ENGAGEMENT_RESPONSE", title, body: "Your response has been recorded.", link: "/creator/engagements" })
  } else {
    const { data: invitation } = await supabase.from("creator_engagement_invitations").select("title").eq("id", body.invitationId).eq("creator_id", creator.id).maybeSingle()
    await pushCreatorNotification({ creatorId: creator.id, type: "ENGAGEMENT_PROPOSAL_COUNTERED", title: "Counterproposal submitted", body: `${invitation?.title || "Creator Engagement"}: revision ${revision} is awaiting internal review.`, link: "/creator/engagements" })
  }
  return NextResponse.json({ success: true, revision })
}
