import { NextResponse } from "next/server"
import { z } from "zod"
import { authorizeAdmin } from "@/lib/admin-auth"
import { auditContextFromSession, recordAudit } from "@/lib/audit"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { denied } = await authorizeAdmin("creator.engagement.approve")
  if (denied) return denied
  const { id } = await params
  const { data, error } = await supabase.from("creators")
    .select("id,status,legal_contracting_name,creator_classification,engagement_eligibility_status,identity_verification_status,engagement_eligibility_reviewed_by,engagement_eligibility_reviewed_at")
    .eq("id", id).maybeSingle()
  if (error || !data) return NextResponse.json({ error: "Creator not found" }, { status: 404 })
  return NextResponse.json({ profile: data })
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, denied } = await authorizeAdmin("creator.engagement.approve")
  if (denied) return denied
  const { id } = await params
  const parsed = z.object({
    legalContractingName: z.string().trim().min(2).max(200),
    classification: z.enum(["INDIVIDUAL", "AGENCY"]),
    identityStatus: z.enum(["PENDING", "VERIFIED", "REJECTED"]),
    eligibilityStatus: z.enum(["ELIGIBLE", "INELIGIBLE", "SUSPENDED"]),
    reviewReason: z.string().trim().min(5).max(1000),
  }).safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid eligibility review" }, { status: 400 })
  const { data: existing, error: readError } = await supabase.from("creators").select("id,status").eq("id", id).maybeSingle()
  if (readError || !existing) return NextResponse.json({ error: "Creator not found" }, { status: 404 })
  if (parsed.data.eligibilityStatus === "ELIGIBLE" && (existing.status !== "ACTIVE" || parsed.data.identityStatus !== "VERIFIED")) {
    return NextResponse.json({ error: "Eligibility requires an active creator and verified identity." }, { status: 409 })
  }
  const now = new Date().toISOString()
  const { error } = await supabase.from("creators").update({
    legal_contracting_name: parsed.data.legalContractingName,
    creator_classification: parsed.data.classification,
    identity_verification_status: parsed.data.identityStatus,
    engagement_eligibility_status: parsed.data.eligibilityStatus,
    engagement_eligibility_reviewed_by: session.userId,
    engagement_eligibility_reviewed_at: now,
    updated_at: now,
  }).eq("id", id)
  if (error) return NextResponse.json({ error: "Could not save eligibility review" }, { status: 500 })
  await recordAudit(auditContextFromSession(session, request), {
    action: "CREATOR_ENGAGEMENT_ELIGIBILITY_REVIEWED",
    entityType: "creator",
    entityId: id,
    metadata: { identityStatus: parsed.data.identityStatus, eligibilityStatus: parsed.data.eligibilityStatus, classification: parsed.data.classification, reason: parsed.data.reviewReason },
  })
  return NextResponse.json({ success: true })
}
