import crypto from "crypto"
import { NextResponse } from "next/server"
import { authorizeCreator } from "@/lib/creator-auth"
import { parseNairaToMinor } from "@/lib/creator-engagement-money"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"
const BUCKET = "creator-engagement-private"

export async function POST(request: Request, { params }: { params: Promise<{ scheduleId: string }> }) {
  const { creator, denied } = await authorizeCreator()
  if (denied) return denied
  const { scheduleId } = await params
  const form = await request.formData()
  const amountInput = String(form.get("amountNaira") || "")
  const amountMinor = parseNairaToMinor(amountInput)
  const file = form.get("invoice")
  if (amountMinor === null || amountMinor < 1 || !file || !(file instanceof File) || file.type !== "application/pdf" || file.size > 4 * 1024 * 1024) {
    return NextResponse.json({ error: "Provide a positive amount and a PDF invoice no larger than 4 MB." }, { status: 400 })
  }
  const { data: schedule } = await supabase.from("creator_engagement_payment_schedules")
    .select("id,amount_minor,paid_amount_minor,status,engagement_id,creator_engagements!inner(creator_id,status)")
    .eq("id", scheduleId).eq("creator_engagements.creator_id", creator.id).maybeSingle()
  if (!schedule) return NextResponse.json({ error: "Payment schedule not found" }, { status: 404 })
  if (!new Set(["EARNED", "PARTIALLY_PAID"]).has(schedule.status)) return NextResponse.json({ error: "Payment is not currently eligible for a creator payment request." }, { status: 409 })
  let remaining: bigint
  try {
    remaining = BigInt(schedule.amount_minor) - BigInt(schedule.paid_amount_minor || 0)
  } catch {
    return NextResponse.json({ error: "Payment schedule contains an invalid balance." }, { status: 503 })
  }
  if (BigInt(amountMinor) > remaining) return NextResponse.json({ error: "Request amount exceeds the remaining contracted balance." }, { status: 400 })
  const storagePath = `payment-invoices/${schedule.id}/${crypto.randomUUID()}.pdf`
  const { error: uploadError } = await supabase.storage.from(BUCKET).upload(storagePath, Buffer.from(await file.arrayBuffer()), { contentType: "application/pdf", upsert: false })
  if (uploadError) return NextResponse.json({ error: "Could not store invoice securely" }, { status: 503 })
  const idempotencyKey = crypto.randomUUID()
  const { data, error } = await supabase.from("creator_engagement_payment_requests").insert({
    payment_schedule_id: scheduleId, creator_id: creator.id, idempotency_key: idempotencyKey,
    amount_minor: amountMinor, invoice_path: storagePath,
  }).select("id,status").single()
  if (error || !data) {
    await supabase.storage.from(BUCKET).remove([storagePath])
    return NextResponse.json({ error: error?.code === "23505" ? "A payment request is already pending for this milestone." : "Could not submit payment request" }, { status: 409 })
  }
  return NextResponse.json({ success: true, request: data }, { status: 201 })
}
