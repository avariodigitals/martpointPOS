import { NextResponse } from "next/server"
import { z } from "zod"
import { authorizeAdmin } from "@/lib/admin-auth"
import { auditContextFromSession, recordAudit } from "@/lib/audit"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"
const allowed: Record<string, string[]> = { APPROVED: ["SCHEDULED", "DELIVERED"], SCHEDULED: ["PUBLISHED", "DELIVERED"], PUBLISHED: ["VERIFIED"], DELIVERED: ["VERIFIED"], VERIFIED: ["COMPLETED"] }
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, denied } = await authorizeAdmin("creator.engagement.review"); if (denied) return denied
  const { id } = await params
  const parsed = z.object({ status: z.enum(["SCHEDULED", "PUBLISHED", "DELIVERED", "VERIFIED", "COMPLETED", "WAIVED", "CANCELLED"]), reason: z.string().trim().min(5).max(1500), evidence: z.array(z.string().url().max(2000).refine((value) => { try { return new URL(value).protocol === "https:" } catch { return false } }, "Evidence links must use HTTPS.")).max(30).default([]) }).safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid workflow transition." }, { status: 400 })
  const { data: deliverable } = await supabase.from("creator_engagement_deliverables").select("id,engagement_id,status").eq("id", id).maybeSingle()
  if (!deliverable) return NextResponse.json({ error: "Deliverable not found." }, { status: 404 })
  const canClose = ["WAIVED", "CANCELLED"].includes(parsed.data.status) && ["ASSIGNED", "APPROVED", "SCHEDULED", "PUBLISHED", "DELIVERED", "VERIFIED"].includes(deliverable.status)
  if (!canClose && !allowed[deliverable.status]?.includes(parsed.data.status)) return NextResponse.json({ error: `Cannot transition ${deliverable.status} to ${parsed.data.status}.` }, { status: 409 })
  if (parsed.data.status === "VERIFIED" && parsed.data.evidence.length === 0) return NextResponse.json({ error: "Verification requires at least one evidence link." }, { status: 400 })
  const { data, error } = await supabase.from("creator_engagement_deliverables").update({ status: parsed.data.status, status_reason: parsed.data.reason, status_evidence: parsed.data.evidence, updated_at: new Date().toISOString() }).eq("id", id).eq("status", deliverable.status).select("id,status").maybeSingle()
  if (error || !data) return NextResponse.json({ error: "Deliverable changed before transition." }, { status: 409 })
  await supabase.from("creator_engagement_state_history").insert({ entity_type: "DELIVERABLE", entity_id: id, from_status: deliverable.status, to_status: parsed.data.status, reason: parsed.data.reason, actor_type: "ADMIN", actor_id: session.userId, metadata: { evidence: parsed.data.evidence } })
  await recordAudit(auditContextFromSession(session, request), { action: "CREATOR_ENGAGEMENT_DELIVERABLE_TRANSITIONED", entityType: "creator_engagement_deliverable", entityId: id, metadata: { fromStatus: deliverable.status, toStatus: parsed.data.status, reason: parsed.data.reason } })
  return NextResponse.json({ success: true, deliverable: data })
}
