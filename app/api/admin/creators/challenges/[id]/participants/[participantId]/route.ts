import { NextResponse } from "next/server"
import { z } from "zod"
import { authorizeAdmin } from "@/lib/admin-auth"
import { supabase } from "@/lib/supabase"
import { pushCreatorNotification } from "@/lib/creator-notifications"
import { recordAudit, AUDIT_ACTIONS, auditContextFromSession } from "@/lib/audit"

export const dynamic = "force-dynamic"

type Params = { params: Promise<{ id: string; participantId: string }> }

const reviewSchema = z.object({
  decision: z.enum(["APPROVE", "REJECT"]),
  feedback: z.string().trim().max(2000).nullish(),
})

export async function PATCH(request: Request, { params }: Params) {
  const { session, denied } = await authorizeAdmin("creator.challenge.manage")
  if (denied) return denied
  const { id: challengeId, participantId } = await params

  try {
    const body = reviewSchema.parse(await request.json())
    const { data: participant } = await supabase.from("creator_challenge_participants")
      .select("id, creator_id, status")
      .eq("id", participantId).eq("challenge_id", challengeId).maybeSingle()
    if (!participant) return NextResponse.json({ error: "Entry request not found" }, { status: 404 })
    if (participant.status !== "PENDING_APPROVAL") {
      return NextResponse.json({ error: "This entry request has already been reviewed." }, { status: 409 })
    }

    const now = new Date().toISOString()
    const nextStatus = body.decision === "APPROVE" ? "JOINED" : "REJECTED"
    const { error } = await supabase.from("creator_challenge_participants").update({
      status: nextStatus,
      ...(body.decision === "APPROVE" ? { joined_at: now } : {}),
      reviewed_by: session.userId,
      reviewed_by_name: session.name ?? session.username ?? null,
      reviewed_at: now,
      review_feedback: body.feedback || null,
    }).eq("id", participantId).eq("status", "PENDING_APPROVAL")
    if (error) return NextResponse.json({ error: "Could not save entry decision" }, { status: 500 })

    const { data: challenge } = await supabase.from("creator_challenges").select("name").eq("id", challengeId).maybeSingle()
    const approved = body.decision === "APPROVE"
    void pushCreatorNotification({
      creatorId: String(participant.creator_id),
      type: "CHALLENGE",
      title: approved ? `Challenge entry approved: ${challenge?.name || "Creator challenge"}` : `Challenge entry not approved: ${challenge?.name || "Creator challenge"}`,
      body: approved
        ? "Your profile and sample video passed review. You can now submit challenge content before the deadline."
        : (body.feedback || "Your profile and sample video did not meet this challenge's entry requirements. Contact the team if you need clarification."),
      link: `/creator/challenges/${challengeId}`,
    })

    await recordAudit(auditContextFromSession(session, request), {
      action: AUDIT_ACTIONS.CREATOR_CHALLENGE_UPDATED,
      entityType: "creator_challenge",
      entityId: challengeId,
      metadata: { participantId, decision: nextStatus, feedback: body.feedback || null },
    })
    return NextResponse.json({ success: true, status: nextStatus })
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: "Invalid input", issues: error.issues }, { status: 400 })
    return NextResponse.json({ error: "Could not review entry request" }, { status: 500 })
  }
}
