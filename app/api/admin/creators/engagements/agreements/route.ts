import crypto from "crypto"
import { NextResponse } from "next/server"
import { z } from "zod"
import { authorizeAdmin } from "@/lib/admin-auth"
import { auditContextFromSession, recordAudit } from "@/lib/audit"
import { getMartPointEntity } from "@/lib/martpoint-entity"
import { renderCreatorEngagementAgreementPdf, sha256Document } from "@/lib/creator-engagement-agreement"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"
const BUCKET = "creator-engagement-private"
type AgreementVersion = { id: string; version: number; payload: Record<string, unknown>; document_path: string | null; preview_sha256: string | null }

export async function GET() {
  const { denied } = await authorizeAdmin("creator.engagement.manage")
  if (denied) return denied
  const { data, error } = await supabase.from("creator_engagement_agreements")
    .select("id,agreement_reference,status,current_version,starts_on,ends_on,approved_by,approved_at,issued_at,executed_at,created_at,engagement_id,creator_engagements(id,creator_id,invitation_id,creators(full_name,creator_id))")
    .order("created_at", { ascending: false }).limit(300)
  if (error) return NextResponse.json({ error: "Could not load engagement agreements" }, { status: 503 })
  return NextResponse.json({ agreements: data || [] })
}

export async function POST(request: Request) {
  const { session, denied } = await authorizeAdmin("creator.engagement.manage")
  if (denied) return denied
  const body = z.object({ invitationId: z.string().uuid() }).safeParse(await request.json().catch(() => null))
  if (!body.success) return NextResponse.json({ error: "Invitation is required." }, { status: 400 })
  const { data: invitation, error: invitationError } = await supabase.from("creator_engagement_invitations")
    .select("id,title,status,current_revision,programme_id,creator_id,creators(id,full_name,email,legal_contracting_name,status)")
    .eq("id", body.data.invitationId).maybeSingle()
  if (invitationError || !invitation || invitation.status !== "ACCEPTED") return NextResponse.json({ error: "Only an accepted proposal can produce an agreement." }, { status: 409 })
  const creator = Array.isArray(invitation.creators) ? invitation.creators[0] : invitation.creators
  if (!creator || creator.status !== "ACTIVE" || !creator.legal_contracting_name) return NextResponse.json({ error: "Creator must be active and have an approved legal contracting name." }, { status: 409 })
  const { data: programme } = await supabase.from("creator_engagement_programmes").select("default_agreement_template_key").eq("id", invitation.programme_id).maybeSingle()
  if (!programme?.default_agreement_template_key) return NextResponse.json({ error: "Set a default approved agreement template first." }, { status: 409 })
  const { data: template } = await supabase.from("creator_engagement_templates").select("id,name,version,content,required_variables")
    .eq("programme_id", invitation.programme_id).eq("template_key", programme.default_agreement_template_key).eq("status", "APPROVED")
    .order("version", { ascending: false }).limit(1).maybeSingle()
  if (!template) return NextResponse.json({ error: "No approved template version is available." }, { status: 409 })
  const { data: revisions } = await supabase.from("creator_engagement_proposal_revisions").select("proposal,revision,status")
    .eq("invitation_id", invitation.id).eq("revision", invitation.current_revision).eq("status", "ACCEPTED").maybeSingle()
  if (!revisions?.proposal) return NextResponse.json({ error: "Accepted proposal snapshot is missing." }, { status: 409 })
  const entity = await getMartPointEntity()
  if (!entity.legalName || !entity.registrationNo || !entity.registeredAddress || !entity.signatoryName || !entity.signatoryTitle || !entity.signatoryEmail) {
    return NextResponse.json({ error: "Complete MartPoint legal entity and authorised signatory details in Settings before generating agreements." }, { status: 409 })
  }
  const contractContext = {
    creatorName: creator.full_name,
    creatorLegalName: creator.legal_contracting_name,
    creatorEmail: creator.email,
    martpointLegalEntity: entity.legalName,
    martpointRegistrationNumber: entity.registrationNo,
    martpointAddress: entity.registeredAddress,
    signatoryName: entity.signatoryName,
    signatoryTitle: entity.signatoryTitle,
    signatoryEmail: entity.signatoryEmail,
  }
  const proposalValueMap: Record<string, string> = {
    martpoint_legal_entity: contractContext.martpointLegalEntity,
    martpoint_registration_number: contractContext.martpointRegistrationNumber,
    martpoint_address: contractContext.martpointAddress,
    martpoint_signatory_name: contractContext.signatoryName,
    martpoint_signatory_title: contractContext.signatoryTitle,
    martpoint_signatory_email: contractContext.signatoryEmail,
    creator_legal_name: contractContext.creatorLegalName,
    creator_email: contractContext.creatorEmail,
    engagement_title: invitation.title,
    start_date: String((revisions.proposal as Record<string, unknown>).startsOn || ""),
    end_date: String((revisions.proposal as Record<string, unknown>).endsOn || ""),
    proposal_revision: String(invitation.current_revision),
    schedule_a: Array.isArray((revisions.proposal as Record<string, unknown>).deliverables) ? "Scope and deliverables" : "",
    schedule_b: "Performance indicators",
    schedule_c: "Compensation and payment terms",
    schedule_d: "Content usage rights",
    schedule_e: "Campaign calendar and reporting",
    schedule_f: "Brand and creator compliance",
  }
  const missingVariables = ((template.required_variables || []) as string[]).filter((key) => !proposalValueMap[key]?.trim())
  if (missingVariables.length) return NextResponse.json({ error: `Agreement template requires missing values: ${missingVariables.join(", ")}` }, { status: 409 })

  let existingEngagement: { id: string } | null = null
  const existing = await supabase.from("creator_engagements").select("id").eq("invitation_id", invitation.id).maybeSingle()
  if (existing.error) return NextResponse.json({ error: "Could not inspect existing engagement" }, { status: 503 })
  existingEngagement = existing.data
  let agreement: { id: string; agreement_reference: string } | null = null
  let version: AgreementVersion | null = null
  if (existingEngagement) {
    const current = await supabase.from("creator_engagement_agreements").select("id,agreement_reference,current_version").eq("engagement_id", existingEngagement.id).maybeSingle()
    if (current.error || !current.data) return NextResponse.json({ error: "Existing agreement could not be loaded" }, { status: 503 })
    agreement = current.data
    const fetched = await supabase.from("creator_engagement_agreement_versions").select("id,version,payload,document_path,preview_sha256").eq("agreement_id", agreement.id).eq("version", current.data.current_version).maybeSingle()
    if (fetched.error || !fetched.data) return NextResponse.json({ error: "Existing agreement version is missing" }, { status: 503 })
    version = fetched.data as AgreementVersion
  } else {
    const { data: allocated, error } = await supabase.rpc("create_creator_engagement_agreement", {
      p_invitation_id: invitation.id, p_template_id: template.id, p_actor_id: session.userId, p_contract_context: contractContext,
    })
    const row = Array.isArray(allocated) ? allocated[0] : allocated
    if (error || !row) return NextResponse.json({ error: error?.message || "Could not create agreement" }, { status: 409 })
    agreement = { id: row.agreement_id, agreement_reference: row.agreement_reference }
    const fetched = await supabase.from("creator_engagement_agreement_versions").select("id,version,payload,document_path,preview_sha256").eq("agreement_id", agreement.id).eq("version", 1).single()
    if (fetched.error || !fetched.data) return NextResponse.json({ error: "Agreement version could not be loaded" }, { status: 503 })
    version = fetched.data as AgreementVersion
  }

  if (!version || !agreement) return NextResponse.json({ error: "Agreement version could not be prepared." }, { status: 503 })

  if (!version.document_path || !version.preview_sha256) {
    const payload = version.payload
    const context = payload.contractContext as typeof contractContext
    const proposal = payload.proposal as Parameters<typeof renderCreatorEngagementAgreementPdf>[0]["proposal"]
    const templateContent = payload.template as Parameters<typeof renderCreatorEngagementAgreementPdf>[0]["templateContent"]
    const bytes = renderCreatorEngagementAgreementPdf({
      reference: agreement.agreement_reference, version: version.version, title: invitation.title,
      proposalRevision: Number(payload.proposalRevision), ...context, proposal, templateContent,
    })
    const digest = sha256Document(bytes)
    const storagePath = `agreements/${agreement.id}/v${version.version}-preview-${crypto.randomUUID()}.pdf`
    const { error: uploadError } = await supabase.storage.from(BUCKET).upload(storagePath, bytes, { contentType: "application/pdf", upsert: false })
    if (uploadError) return NextResponse.json({ error: "Agreement preview storage is unavailable; apply the private storage migration." }, { status: 503 })
    const { error: updateError } = await supabase.from("creator_engagement_agreement_versions").update({ document_path: storagePath, preview_sha256: digest }).eq("id", version.id).is("document_path", null)
    if (updateError) {
      await supabase.storage.from(BUCKET).remove([storagePath])
      return NextResponse.json({ error: "Could not attach immutable agreement preview" }, { status: 500 })
    }
    version = { ...version, document_path: storagePath, preview_sha256: digest }
  }
  await recordAudit(auditContextFromSession(session, request), { action: "CREATOR_ENGAGEMENT_AGREEMENT_PREVIEW_GENERATED", entityType: "creator_engagement_agreement", entityId: agreement.id, metadata: { reference: agreement.agreement_reference, version: version.version, sha256: version.preview_sha256 } })
  return NextResponse.json({ success: true, agreementId: agreement.id, reference: agreement.agreement_reference, version: version.version, sha256: version.preview_sha256, previewUrl: `/api/admin/creators/engagements/agreements/${agreement.id}/document` }, { status: 201 })
}
