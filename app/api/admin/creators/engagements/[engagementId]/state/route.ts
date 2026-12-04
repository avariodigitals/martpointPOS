import { NextResponse } from "next/server"
import { z } from "zod"
import { authorizeAdmin } from "@/lib/admin-auth"
import { auditContextFromSession, recordAudit } from "@/lib/audit"
import { notifyCreatorEngagement } from "@/lib/creator-engagement-notifications"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"

export async function POST(request: Request, { params }: { params: Promise<{ engagementId: string }> }) {
  const { session, denied } = await authorizeAdmin("creator.engagement.manage")
  if (denied) return denied
  const { engagementId } = await params
  const parsed = z.object({ action: z.enum(["SUSPEND", "RESUME"]), reason: z.string().trim().min(10).max(2000) }).safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "A reason is required." }, { status: 400 })
  const { data: engagement } = await supabase.from("creator_engagements").select("id,status,creator_id,starts_on,ends_on,creator_engagement_invitations(title)").eq("id", engagementId).maybeSingle()
  if (!engagement) return NextResponse.json({ error: "Engagement not found." }, { status: 404 })
  const fromStatus = parsed.data.action === "SUSPEND" ? "ACTIVE" : "SUSPENDED"
  const toStatus = parsed.data.action === "SUSPEND" ? "SUSPENDED" : "ACTIVE"
  if (engagement.status !== fromStatus) return NextResponse.json({ error: `Only a ${fromStatus.toLowerCase()} engagement can be ${parsed.data.action === "SUSPEND" ? "suspended" : "resumed"}.` }, { status: 409 })
  if (parsed.data.action === "RESUME") {
    if (engagement.ends_on < new Date().toISOString().slice(0, 10)) return NextResponse.json({ error: "The contracted term has ended; create a new agreement instead of resuming it." }, { status: 409 })
    const { data: approvedTermination } = await supabase.from("creator_engagement_terminations").select("id").eq("engagement_id", engagementId).in("status", ["APPROVED", "COMPLETED"]).maybeSingle()
    if (approvedTermination) return NextResponse.json({ error: "An approved termination prevents resumption." }, { status: 409 })
  }
  const { data: changed, error } = await supabase.from("creator_engagements").update({ status: toStatus, updated_at: new Date().toISOString() }).eq("id", engagementId).eq("status", fromStatus).select("id").maybeSingle()
  if (error || !changed) return NextResponse.json({ error: "Engagement status changed before this action." }, { status: 409 })
  await supabase.from("creator_engagement_state_history").insert({ entity_type: "ENGAGEMENT", entity_id: engagementId, from_status: fromStatus, to_status: toStatus, reason: parsed.data.reason, actor_type: "ADMIN", actor_id: session.userId })
  const invitation = Array.isArray(engagement.creator_engagement_invitations) ? engagement.creator_engagement_invitations[0] : engagement.creator_engagement_invitations
  const title = String(invitation?.title || "Creator Engagement")
  await notifyCreatorEngagement({ eventKey: `cep:engagement:${engagementId}:${toStatus.toLowerCase()}:${Date.now()}`, creatorId: engagement.creator_id, template: parsed.data.action === "SUSPEND" ? "creator_engagement_suspended" : "creator_engagement_resumed", title: parsed.data.action === "SUSPEND" ? "Creator Engagement suspended" : "Creator Engagement resumed", body: `${title}: ${parsed.data.reason}`, variables: { title, reason: parsed.data.reason } })
  await recordAudit(auditContextFromSession(session, request), { action: parsed.data.action === "SUSPEND" ? "CREATOR_ENGAGEMENT_SUSPENDED" : "CREATOR_ENGAGEMENT_RESUMED", entityType: "creator_engagement", entityId: engagementId, metadata: { fromStatus, toStatus, reason: parsed.data.reason } })
  return NextResponse.json({ success: true, status: toStatus })
}
