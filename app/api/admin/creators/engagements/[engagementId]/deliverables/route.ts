import { NextResponse } from "next/server"
import { z } from "zod"
import { authorizeAdmin } from "@/lib/admin-auth"
import { auditContextFromSession, recordAudit } from "@/lib/audit"
import { notifyCreatorEngagement } from "@/lib/creator-engagement-notifications"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"

export async function GET(_request: Request, { params }: { params: Promise<{ engagementId: string }> }) {
  const { denied } = await authorizeAdmin("creator.engagement.manage")
  if (denied) return denied
  const { engagementId } = await params
  const { data, error } = await supabase.from("creator_engagement_deliverables")
    .select("*,creator_engagement_submissions(*,creator_engagement_reviews(*))")
    .eq("engagement_id", engagementId).order("created_at", { ascending: true })
  if (error) return NextResponse.json({ error: "Could not load deliverables" }, { status: 503 })
  return NextResponse.json({ deliverables: data || [] })
}

export async function POST(request: Request, { params }: { params: Promise<{ engagementId: string }> }) {
  const { session, denied } = await authorizeAdmin("creator.engagement.manage")
  if (denied) return denied
  const { engagementId } = await params
  const parsed = z.object({
    contractIndex: z.number().int().min(1).max(100),
    brief: z.string().trim().min(10).max(8000),
    submissionDueAt: z.string().datetime().nullable(),
    publicationDueAt: z.string().datetime().nullable(),
    durationSeconds: z.number().int().positive().nullable(),
    cta: z.string().trim().max(1000).nullable(),
    trackingLink: z.string().url().nullable(),
    reviewerUserId: z.string().uuid().nullable(),
  }).safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid deliverable" }, { status: 400 })
  const { data: engagement } = await supabase.from("creator_engagements").select("id,status,invitation_id,creator_id").eq("id", engagementId).maybeSingle()
  if (!engagement) return NextResponse.json({ error: "Engagement not found" }, { status: 404 })
  if (!["ACTIVE", "SCHEDULED"].includes(engagement.status)) return NextResponse.json({ error: "Deliverables can only be assigned to scheduled or active engagements." }, { status: 409 })
  const { data: agreement } = await supabase.from("creator_engagement_agreements").select("id,status").eq("engagement_id", engagementId).eq("status", "EXECUTED").maybeSingle()
  if (!agreement) return NextResponse.json({ error: "An executed agreement is required before assigning deliverables." }, { status: 409 })
  const { data: invitation } = await supabase.from("creator_engagement_invitations").select("id,title,current_revision").eq("id", engagement.invitation_id).maybeSingle()
  if (!invitation) return NextResponse.json({ error: "Accepted proposal is missing" }, { status: 409 })
  const { data: revision } = await supabase.from("creator_engagement_proposal_revisions").select("proposal").eq("invitation_id", invitation.id).eq("revision", invitation.current_revision).eq("status", "ACCEPTED").maybeSingle()
  const proposal = revision?.proposal as { deliverables?: Record<string, unknown>[] } | undefined
  const contracted = proposal?.deliverables?.[parsed.data.contractIndex - 1]
  if (!contracted) return NextResponse.json({ error: "Contracted deliverable index does not exist." }, { status: 400 })
  const existing = await supabase.from("creator_engagement_deliverables").select("id").eq("engagement_id", engagementId).eq("contract_deliverable_index", parsed.data.contractIndex).maybeSingle()
  if (existing.data) return NextResponse.json({ error: "This contracted deliverable has already been assigned." }, { status: 409 })
  const { data: deliverable, error } = await supabase.from("creator_engagement_deliverables").insert({
    engagement_id: engagementId,
    contract_deliverable_index: parsed.data.contractIndex,
    title: String(contracted.title),
    brief: parsed.data.brief,
    deliverable_type: String(contracted.type),
    required_format: contracted.requiredFormat && typeof contracted.requiredFormat === "object" ? contracted.requiredFormat : {},
    platforms: Array.isArray(contracted.platform) ? contracted.platform : [],
    original_asset_quantity: Number(contracted.originalAssetQuantity),
    publication_quantity: Number(contracted.publicationQuantity),
    acceptance_criteria: Array.isArray(contracted.acceptanceCriteria) ? contracted.acceptanceCriteria : [],
    revision_limit: Number(contracted.revisionLimit ?? 1),
    duration_seconds: parsed.data.durationSeconds,
    submission_due_at: parsed.data.submissionDueAt,
    publication_due_at: parsed.data.publicationDueAt,
    cta: parsed.data.cta,
    tracking_link: parsed.data.trackingLink,
    fee_minor: contracted.feeMinor == null ? null : Number(contracted.feeMinor),
    rights: contracted.rights && typeof contracted.rights === "object" ? contracted.rights : {},
    reviewer_user_id: parsed.data.reviewerUserId,
    status: "ASSIGNED",
  }).select("id,title,status").single()
  if (error || !deliverable) return NextResponse.json({ error: error?.code === "23505" ? "This contracted deliverable has already been assigned." : "Could not assign deliverable" }, { status: 500 })
  await supabase.from("creator_engagement_state_history").insert({ entity_type: "DELIVERABLE", entity_id: deliverable.id, from_status: "DRAFT", to_status: "ASSIGNED", reason: "Contracted deliverable assigned to creator.", actor_type: "ADMIN", actor_id: session.userId, metadata: { contractIndex: parsed.data.contractIndex } })
  await notifyCreatorEngagement({ eventKey: `cep:deliverable:${deliverable.id}:assigned`, creatorId: engagement.creator_id, template: "creator_engagement_deliverable_assigned", title: "A contracted deliverable is assigned", body: `${deliverable.title} is ready under ${invitation.title}.`, variables: { title: invitation.title, deliverableTitle: deliverable.title, dueDate: parsed.data.submissionDueAt || "see portal brief" } })
  await recordAudit(auditContextFromSession(session, request), { action: "CREATOR_ENGAGEMENT_DELIVERABLE_ASSIGNED", entityType: "creator_engagement_deliverable", entityId: deliverable.id, metadata: { engagementId, contractIndex: parsed.data.contractIndex } })
  return NextResponse.json({ success: true, deliverable }, { status: 201 })
}
