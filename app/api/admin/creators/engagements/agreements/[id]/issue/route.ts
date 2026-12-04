import { NextResponse } from "next/server"
import { authorizeAdmin } from "@/lib/admin-auth"
import { auditContextFromSession, recordAudit } from "@/lib/audit"
import { sendCreatorNotification } from "@/lib/creator-notifications"
import { pushCreatorNotification } from "@/lib/creator-notifications"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, denied } = await authorizeAdmin("creator.engagement.manage")
  if (denied) return denied
  const { id } = await params
  const { data: agreement, error } = await supabase.from("creator_engagement_agreements")
    .select("id,agreement_reference,status,approved_by,engagement_id,creator_engagements(creator_id,creator_engagement_invitations(title),creators(full_name,email,status))")
    .eq("id", id).maybeSingle()
  if (error || !agreement || agreement.status !== "ISSUED" || !agreement.approved_by) return NextResponse.json({ error: "Only an internally approved agreement can be issued for creator acceptance." }, { status: 409 })
  const engagement = Array.isArray(agreement.creator_engagements) ? agreement.creator_engagements[0] : agreement.creator_engagements
  const creator = engagement && (Array.isArray(engagement.creators) ? engagement.creators[0] : engagement.creators)
  const invitation = engagement && (Array.isArray(engagement.creator_engagement_invitations) ? engagement.creator_engagement_invitations[0] : engagement.creator_engagement_invitations)
  if (!creator || creator.status !== "ACTIVE") return NextResponse.json({ error: "Creator is inactive; agreement cannot be issued." }, { status: 409 })
  const { data: version } = await supabase.from("creator_engagement_agreement_versions").select("document_path,preview_sha256").eq("agreement_id", id).eq("version", 1).maybeSingle()
  if (!version?.document_path || !version.preview_sha256) return NextResponse.json({ error: "Approved agreement PDF is unavailable." }, { status: 409 })
  const changed = await supabase.from("creator_engagement_agreements").update({ status: "PENDING_EXECUTION", issued_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", id).eq("status", "ISSUED").select("id").maybeSingle()
  if (changed.error || !changed.data) return NextResponse.json({ error: "Agreement changed before issuance." }, { status: 409 })
  const url = `${process.env.NEXT_PUBLIC_BASE_URL || "https://martpoint.com.ng"}/creator/engagements`
  const creatorName = String(creator.full_name || "Creator")
  const { data: programme } = await supabase.from("creator_engagement_programmes").select("notification_settings").eq("programme_key", "MARTPOINT_CEP").maybeSingle()
  const notificationSettings = (programme?.notification_settings || {}) as { emailEnabled?: boolean }
  const sent = notificationSettings.emailEnabled === false || await sendCreatorNotification({ template: "creator_engagement_agreement_issued", to: String(creator.email), creatorId: engagement.creator_id, vars: { fullName: creatorName, title: String(invitation?.title || "Creator Engagement"), agreementReference: agreement.agreement_reference, portalUrl: url } })
  if (!sent) {
    await supabase.from("creator_engagement_agreements").update({ status: "ISSUED", issued_at: null, updated_at: new Date().toISOString() }).eq("id", id).eq("status", "PENDING_EXECUTION")
    return NextResponse.json({ error: "Agreement email was not accepted by the configured sender; agreement remains unissued." }, { status: 502 })
  }
  await pushCreatorNotification({ creatorId: engagement.creator_id, type: "ENGAGEMENT_AGREEMENT", title: `Agreement ${agreement.agreement_reference} ready`, body: `Review ${invitation?.title || "your engagement agreement"}.`, link: "/creator/engagements" })
  await recordAudit(auditContextFromSession(session, request), { action: "CREATOR_ENGAGEMENT_AGREEMENT_ISSUED", entityType: "creator_engagement_agreement", entityId: id, metadata: { reference: agreement.agreement_reference, hash: version.preview_sha256 } })
  return NextResponse.json({ success: true })
}
