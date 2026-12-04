import { NextResponse } from "next/server"
import { z } from "zod"
import { getSession } from "@/lib/admin-auth"
import { hasFinanceActionForUser } from "@/lib/finance-permissions"
import { auditContextFromSession, recordAudit } from "@/lib/audit"
import { notifyCreatorEngagement } from "@/lib/creator-engagement-notifications"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const roles = session.roles?.length ? session.roles : [session.role]
  if (!await hasFinanceActionForUser(session.userId, roles, "finance:payments:confirm")) return NextResponse.json({ error: "Finance payment approval access is required." }, { status: 403 })
  const { id } = await params
  const parsed = z.object({ decision: z.enum(["APPROVED", "REJECTED"]), reason: z.string().trim().min(5).max(1000) }).safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Decision and reason are required" }, { status: 400 })
  const { data: paymentRequest } = await supabase.from("creator_engagement_payment_requests").select("id,status,amount_minor,payment_schedule_id,creator_id").eq("id", id).maybeSingle()
  if (!paymentRequest || paymentRequest.status !== "PENDING") return NextResponse.json({ error: "Pending payment request not found" }, { status: 409 })
  const now = new Date().toISOString()
  const { data: changed, error } = await supabase.from("creator_engagement_payment_requests").update({ status: parsed.data.decision, reason: parsed.data.reason, reviewed_by: session.userId, reviewed_at: now }).eq("id", id).eq("status", "PENDING").select("id").maybeSingle()
  if (error || !changed) return NextResponse.json({ error: "Request changed before decision." }, { status: 409 })
  if (parsed.data.decision === "APPROVED") {
    const { data: schedule } = await supabase.from("creator_engagement_payment_schedules").select("id,status,amount_minor,paid_amount_minor,creator_engagements(creator_engagement_invitations(title))").eq("id", paymentRequest.payment_schedule_id).maybeSingle()
    let exceedsBalance = true
    if (schedule) {
      try {
        exceedsBalance = BigInt(paymentRequest.amount_minor) > BigInt(schedule.amount_minor) - BigInt(schedule.paid_amount_minor || 0)
      } catch {
        exceedsBalance = true
      }
    }
    if (!schedule || !["EARNED", "PARTIALLY_PAID"].includes(schedule.status) || exceedsBalance) {
      await supabase.from("creator_engagement_payment_requests").update({ status: "REJECTED", reason: "Contracted balance changed before approval.", reviewed_by: session.userId, reviewed_at: now }).eq("id", id).eq("status", "APPROVED")
      return NextResponse.json({ error: "Contracted balance changed; review a fresh request." }, { status: 409 })
    }
    await supabase.from("creator_engagement_payment_schedules").update({ status: "APPROVED", approved_by: session.userId, approved_at: now }).eq("id", schedule.id).in("status", ["EARNED", "PARTIALLY_PAID"])
    const engagement = Array.isArray(schedule.creator_engagements) ? schedule.creator_engagements[0] : schedule.creator_engagements
    const invitation = engagement && (Array.isArray(engagement.creator_engagement_invitations) ? engagement.creator_engagement_invitations[0] : engagement.creator_engagement_invitations)
    const amount = `₦${(Number(paymentRequest.amount_minor) / 100).toLocaleString("en-NG")}`
    await notifyCreatorEngagement({ eventKey: `cep:payment-request:${paymentRequest.id}:approved`, creatorId: paymentRequest.creator_id, template: "creator_engagement_payment_approved", title: "Payment request approved", body: `A payment request for ${amount} has been approved for processing.`, variables: { title: invitation?.title || "Creator Engagement", amount, paymentReference: paymentRequest.id } })
  }
  await recordAudit(auditContextFromSession(session, request), { action: `CREATOR_ENGAGEMENT_PAYMENT_REQUEST_${parsed.data.decision}`, entityType: "creator_engagement_payment_request", entityId: id, metadata: { amountMinor: paymentRequest.amount_minor, reason: parsed.data.reason } })
  return NextResponse.json({ success: true })
}
