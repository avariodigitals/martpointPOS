import { NextResponse } from "next/server"
import { z } from "zod"
import { authorizeAdmin } from "@/lib/admin-auth"
import { auditContextFromSession, recordAudit } from "@/lib/audit"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"
export async function POST(request: Request, { params }: { params: Promise<{ scheduleId: string }> }) {
  const { session, denied } = await authorizeAdmin("creator.engagement.review"); if (denied) return denied
  const { scheduleId } = await params
  const parsed = z.object({ reason: z.string().trim().min(8).max(1500) }).safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: "Record the contractual milestone acceptance reason." }, { status: 400 })
  const { data: schedule } = await supabase.from("creator_engagement_payment_schedules").select("id,status,eligibility_rule,due_on,engagement_id,amount_minor,creator_engagements!inner(status,ends_on)").eq("id", scheduleId).maybeSingle()
  if (!schedule || schedule.status !== "CONTRACTED") return NextResponse.json({ error: "Contracted payment milestone not found." }, { status: 409 })
  const rule = (schedule.eligibility_rule || {}) as Record<string, unknown>
  if (rule.type === "DELIVERABLE_ACCEPTANCE") return NextResponse.json({ error: "Deliverable acceptance already determines this payment eligibility." }, { status: 409 })
  const engagement = Array.isArray(schedule.creator_engagements) ? schedule.creator_engagements[0] : schedule.creator_engagements
  if (schedule.due_on && schedule.due_on > new Date().toISOString().slice(0, 10)) return NextResponse.json({ error: "Milestone period has not ended." }, { status: 409 })
  if (rule.type === "CONTRACTUAL_TERMS" && engagement?.ends_on > new Date().toISOString().slice(0, 10)) return NextResponse.json({ error: "Fixed contractual fee is not yet due under the agreement." }, { status: 409 })
  if (rule.type === "CONTRACTUAL_TERMS") {
    const { data: deliverables } = await supabase.from("creator_engagement_deliverables").select("status").eq("engagement_id", schedule.engagement_id)
    if (!deliverables?.length || deliverables.some((item) => !["APPROVED", "SCHEDULED", "PUBLISHED", "DELIVERED", "VERIFIED", "COMPLETED", "WAIVED"].includes(item.status))) return NextResponse.json({ error: "Complete or waive all contracted deliverables before earning the fixed fee." }, { status: 409 })
  }
  if (rule.type === "MONTHLY_FIXED" && rule.period_end && String(rule.period_end) > new Date().toISOString().slice(0, 10)) return NextResponse.json({ error: "Monthly period has not ended." }, { status: 409 })
  const { data, error } = await supabase.from("creator_engagement_payment_schedules").update({ status: "EARNED", earned_at: new Date().toISOString() }).eq("id", scheduleId).eq("status", "CONTRACTED").select("id,status").maybeSingle()
  if (error || !data) return NextResponse.json({ error: "Payment milestone changed before eligibility was recorded." }, { status: 409 })
  await supabase.from("creator_engagement_state_history").insert({ entity_type: "PAYMENT", entity_id: scheduleId, from_status: "CONTRACTED", to_status: "EARNED", reason: parsed.data.reason, actor_type: "ADMIN", actor_id: session.userId, metadata: { engagementId: schedule.engagement_id, amountMinor: schedule.amount_minor } })
  await recordAudit(auditContextFromSession(session, request), { action: "CREATOR_ENGAGEMENT_PAYMENT_EARNED", entityType: "creator_engagement_payment_schedule", entityId: scheduleId, metadata: { engagementId: schedule.engagement_id, amountMinor: schedule.amount_minor, reason: parsed.data.reason } })
  return NextResponse.json({ success: true, schedule: data })
}
