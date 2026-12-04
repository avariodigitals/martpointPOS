import crypto from "crypto"
import { NextResponse } from "next/server"
import { getSession } from "@/lib/admin-auth"
import { hasFinanceActionForUser } from "@/lib/finance-permissions"
import { auditContextFromSession, recordAudit } from "@/lib/audit"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"
const BUCKET = "creator-engagement-private"

export async function POST(request: Request) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const roles = session.roles?.length ? session.roles : [session.role]
  if (!await hasFinanceActionForUser(session.userId, roles, "finance:payments:record")) return NextResponse.json({ error: "Finance payment recording access is required." }, { status: 403 })
  const form = await request.formData()
  const requestId = String(form.get("requestId") || "")
  const reference = String(form.get("paymentReference") || "").trim()
  const accountId = String(form.get("paymentAccountId") || "")
  const file = form.get("evidence")
  if (!requestId || reference.length < 3 || reference.length > 120 || !accountId || !(file instanceof File) || file.type !== "application/pdf" || file.size > 5 * 1024 * 1024) return NextResponse.json({ error: "Select an approved request, payment account, reference, and PDF evidence up to 5 MB." }, { status: 400 })
  const [{ data: paymentRequest }, { data: account }] = await Promise.all([
    supabase.from("creator_engagement_payment_requests").select("id,status,amount_minor,payment_schedule_id").eq("id", requestId).maybeSingle(),
    supabase.from("payment_accounts").select("id,active").eq("id", accountId).maybeSingle(),
  ])
  if (!paymentRequest || paymentRequest.status !== "APPROVED") return NextResponse.json({ error: "Only approved payment requests can be recorded." }, { status: 409 })
  if (!account?.active) return NextResponse.json({ error: "Select an active payment account." }, { status: 400 })
  const path = `payment-evidence/${paymentRequest.payment_schedule_id}/${crypto.randomUUID()}.pdf`
  const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, Buffer.from(await file.arrayBuffer()), { contentType: "application/pdf", upsert: false })
  if (uploadError) return NextResponse.json({ error: "Could not securely store payment evidence." }, { status: 503 })
  const { error } = await supabase.from("creator_engagement_payment_evidence").insert({
    payment_schedule_id: paymentRequest.payment_schedule_id, payment_request_id: paymentRequest.id, payment_account_id: accountId,
    idempotency_key: crypto.randomUUID(), payment_reference: reference, amount_minor: paymentRequest.amount_minor,
    evidence_path: path, created_by: session.userId,
  })
  if (error) {
    await supabase.storage.from(BUCKET).remove([path])
    return NextResponse.json({ error: error.code === "23505" ? "This request or payment reference already has evidence." : "Could not record payment evidence." }, { status: 409 })
  }
  await recordAudit(auditContextFromSession(session, request), { action: "CREATOR_ENGAGEMENT_PAYMENT_RECORDED", entityType: "creator_engagement_payment_request", entityId: requestId, metadata: { paymentReference: reference } })
  return NextResponse.json({ success: true }, { status: 201 })
}
