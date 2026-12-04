import { NextResponse } from "next/server"
import { z } from "zod"
import { authorizeAdmin } from "@/lib/admin-auth"
import { auditContextFromSession, recordAudit } from "@/lib/audit"
import { notifyCreatorEngagement } from "@/lib/creator-engagement-notifications"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, denied } = await authorizeAdmin("creator.engagement.review")
  if (denied) return denied
  const { id } = await params
  const parsed = z.object({ decision: z.enum(["APPROVED", "REVISION_REQUIRED", "REJECTED", "DISPUTED"]), reason: z.string().trim().min(5).max(2000), rubric: z.record(z.string(), z.unknown()).default({}) }).safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Review decision and reason are required." }, { status: 400 })
  const { data: deliverable } = await supabase.from("creator_engagement_deliverables")
    .select("id,title,engagement_id,creator_engagements(creator_id,creator_engagement_invitations(title)),creator_engagement_submissions(id,revision)").eq("id", id).maybeSingle()
  if (!deliverable) return NextResponse.json({ error: "Deliverable not found" }, { status: 404 })
  const { data: status, error } = await supabase.rpc("review_creator_engagement_deliverable", {
    p_deliverable_id: id, p_reviewer_id: session.userId, p_decision: parsed.data.decision,
    p_reason: parsed.data.reason, p_rubric: parsed.data.rubric,
  })
  if (error) return NextResponse.json({ error: error.message }, { status: 409 })
  const engagement = Array.isArray(deliverable.creator_engagements) ? deliverable.creator_engagements[0] : deliverable.creator_engagements
  const invitation = engagement && (Array.isArray(engagement.creator_engagement_invitations) ? engagement.creator_engagement_invitations[0] : engagement.creator_engagement_invitations)
  const submission = Array.isArray(deliverable.creator_engagement_submissions) ? deliverable.creator_engagement_submissions[0] : deliverable.creator_engagement_submissions
  if (engagement?.creator_id && submission?.id) await notifyCreatorEngagement({
    eventKey: `cep:submission:${submission.id}:reviewed`, creatorId: engagement.creator_id, template: "creator_engagement_deliverable_reviewed",
    title: parsed.data.decision === "APPROVED" ? "Content approved" : parsed.data.decision === "REVISION_REQUIRED" ? "Revision requested" : "Submission reviewed",
    body: `${deliverable.title}: ${parsed.data.reason}`,
    variables: { title: invitation?.title || "Creator Engagement", deliverableTitle: deliverable.title, decision: parsed.data.decision.replaceAll("_", " ").toLowerCase(), feedback: parsed.data.reason },
  })
  await recordAudit(auditContextFromSession(session, request), { action: "CREATOR_ENGAGEMENT_DELIVERABLE_REVIEWED", entityType: "creator_engagement_deliverable", entityId: id, metadata: { decision: parsed.data.decision, status, reason: parsed.data.reason } })
  return NextResponse.json({ success: true, status })
}
