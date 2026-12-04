import { NextResponse } from "next/server"
import { z } from "zod"
import { authorizeCreator } from "@/lib/creator-auth"
import { sha256Document } from "@/lib/creator-engagement-agreement"
import { notifyCreatorEngagement } from "@/lib/creator-engagement-notifications"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"
const BUCKET = "creator-engagement-private"

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { creator, denied } = await authorizeCreator()
  if (denied) return denied
  const { id } = await params
  const parsed = z.object({ authority: z.literal(true), reviewed: z.literal(true), terms: z.literal(true) }).safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: "Confirm authority, review of the exact agreement, and acceptance of all terms." }, { status: 400 })
  const { data: agreement } = await supabase.from("creator_engagement_agreements")
    .select("id,agreement_reference,status,current_version,engagement_id,creator_engagements!inner(creator_id,creator_engagement_invitations(title))")
    .eq("id", id).eq("creator_engagements.creator_id", creator.id).maybeSingle()
  if (!agreement || agreement.status !== "PENDING_EXECUTION") return NextResponse.json({ error: "Agreement is not available for acceptance." }, { status: 409 })
  const { data: version } = await supabase.from("creator_engagement_agreement_versions")
    .select("id,document_path,preview_sha256").eq("agreement_id", id).eq("version", agreement.current_version).maybeSingle()
  if (!version?.document_path || !version.preview_sha256) return NextResponse.json({ error: "Issued agreement document is missing." }, { status: 409 })
  const { data: file, error: downloadError } = await supabase.storage.from(BUCKET).download(version.document_path)
  if (downloadError || !file) return NextResponse.json({ error: "Could not verify the issued agreement file." }, { status: 503 })
  const exactHash = sha256Document(Buffer.from(await file.arrayBuffer()))
  if (exactHash !== version.preview_sha256) return NextResponse.json({ error: "Agreement integrity check failed. Contact MartPoint before accepting." }, { status: 409 })
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null
  const ip = forwarded && /^[0-9a-fA-F:.]+$/.test(forwarded) ? forwarded : null
  const { data: acceptanceId, error } = await supabase.rpc("execute_creator_engagement_agreement", {
    p_agreement_id: id,
    p_creator_id: creator.id,
    p_document_sha256: exactHash,
    p_acknowledgement: { authority: true, reviewed: true, terms: true },
    p_ip: ip,
    p_user_agent: request.headers.get("user-agent") || "",
  })
  if (error || !acceptanceId) return NextResponse.json({ error: error?.message || "Agreement acceptance could not be recorded." }, { status: 409 })
  const engagement = Array.isArray(agreement.creator_engagements) ? agreement.creator_engagements[0] : agreement.creator_engagements
  const invitation = engagement && (Array.isArray(engagement.creator_engagement_invitations) ? engagement.creator_engagement_invitations[0] : engagement.creator_engagement_invitations)
  await notifyCreatorEngagement({ eventKey: `cep:agreement-accepted:${acceptanceId}`, creatorId: creator.id, template: "creator_engagement_agreement_accepted", title: "Agreement acceptance recorded", body: "Your acceptance has been recorded against the exact agreement document.", variables: { title: invitation?.title || "Creator Engagement", agreementReference: agreement.agreement_reference } })
  return NextResponse.json({ success: true, acceptanceId, documentSha256: exactHash })
}
