import crypto from "crypto"
import { NextResponse } from "next/server"
import { authorizeAdmin } from "@/lib/admin-auth"
import { auditContextFromSession, recordAudit } from "@/lib/audit"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, denied } = await authorizeAdmin("creator.engagement.approve")
  if (denied) return denied
  const { id } = await params
  const { data: agreement } = await supabase.from("creator_engagement_agreements").select("id,status,created_by,current_version").eq("id", id).maybeSingle()
  if (!agreement || agreement.status !== "PENDING_APPROVAL") return NextResponse.json({ error: "Agreement is not awaiting approval." }, { status: 409 })
  if (agreement.created_by === session.userId) return NextResponse.json({ error: "Agreement author cannot approve their own agreement." }, { status: 403 })
  const { data: version } = await supabase.from("creator_engagement_agreement_versions").select("document_path,preview_sha256,payload").eq("agreement_id", id).eq("version", agreement.current_version).maybeSingle()
  if (!version?.document_path || !version.preview_sha256 || !version.payload) return NextResponse.json({ error: "Agreement preview or snapshot is missing." }, { status: 409 })
  const context = version.payload.contractContext as Record<string, string>
  if (!context?.signatoryName || !context?.signatoryTitle || !context?.signatoryEmail) return NextResponse.json({ error: "Authorised MartPoint signatory details are missing." }, { status: 409 })
  const now = new Date().toISOString()
  const { data: updated, error } = await supabase.from("creator_engagement_agreements").update({ status: "ISSUED", approved_by: session.userId, approved_at: now, martpoint_signatory_name: context.signatoryName, martpoint_signatory_title: context.signatoryTitle, martpoint_signatory_email: context.signatoryEmail, martpoint_signed_at: now, martpoint_signature_event_id: `MPS-${crypto.randomUUID()}`, updated_at: now }).eq("id", id).eq("status", "PENDING_APPROVAL").select("id").maybeSingle()
  if (error || !updated) return NextResponse.json({ error: "Agreement changed before approval." }, { status: 409 })
  await recordAudit(auditContextFromSession(session, request), { action: "CREATOR_ENGAGEMENT_AGREEMENT_APPROVED", entityType: "creator_engagement_agreement", entityId: id, metadata: { documentSha256: version.preview_sha256, version: agreement.current_version } })
  return NextResponse.json({ success: true })
}
