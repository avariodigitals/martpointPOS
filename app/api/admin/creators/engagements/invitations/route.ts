import { NextResponse } from "next/server"
import { z } from "zod"
import { authorizeAdmin } from "@/lib/admin-auth"
import { auditContextFromSession, recordAudit } from "@/lib/audit"
import { proposalHash, proposalMaximumExposureMinor, proposalSchema } from "@/lib/creator-engagement"
import { isSupabaseConfigured, supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"

const createSchema = z.object({
  creatorId: z.string().uuid(),
  title: z.string().trim().min(3).max(180),
  typeId: z.string().uuid().nullable(),
  tierId: z.string().uuid().nullable(),
  proposal: proposalSchema,
})

export async function GET() {
  const { denied } = await authorizeAdmin("creator.engagement.manage")
  if (denied) return denied
  const { data, error } = await supabase.from("creator_engagement_invitations")
    .select("id,title,status,current_revision,expires_at,approved_by,created_at,creator_id,creators(full_name,creator_id,email),creator_engagement_proposal_revisions(revision,source,status,proposal)")
    .order("created_at", { ascending: false }).limit(300)
  if (error) return NextResponse.json({ error: "Apply the Creator Engagement Programme migrations before using invitations." }, { status: 503 })
  return NextResponse.json({ invitations: data || [] })
}

export async function POST(request: Request) {
  const { session, denied } = await authorizeAdmin("creator.engagement.manage")
  if (denied) return denied
  if (!isSupabaseConfigured()) return NextResponse.json({ error: "Supabase is not configured" }, { status: 503 })
  const parsed = createSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid invitation" }, { status: 400 })
  const body = parsed.data

  const { data: creator, error: creatorError } = await supabase.from("creators")
    .select("id,status,engagement_eligibility_status,identity_verification_status,compliance_status")
    .eq("id", body.creatorId).maybeSingle()
  if (creatorError) return NextResponse.json({ error: "Could not verify creator eligibility" }, { status: 503 })
  if (!creator || creator.status !== "ACTIVE" || creator.engagement_eligibility_status !== "ELIGIBLE" || creator.identity_verification_status !== "VERIFIED" || creator.compliance_status !== "CLEAR") {
    return NextResponse.json({ error: "Only active creators with approved eligibility and identity verification can receive an engagement." }, { status: 409 })
  }

  const { data: programme, error: programmeError } = await supabase.from("creator_engagement_programmes")
    .select("id,status,budget_limit_minor").eq("programme_key", "MARTPOINT_CEP").single()
  if (programmeError || !programme) return NextResponse.json({ error: "Programme configuration unavailable" }, { status: 503 })
  if (programme.status !== "ACTIVE") return NextResponse.json({ error: "Activate the programme after an agreement template has been compliance-approved." }, { status: 409 })
  if (programme.budget_limit_minor != null) {
    const [{ data: obligations, error: obligationError }, { data: invitations, error: invitationError }] = await Promise.all([
      supabase.from("creator_engagement_payment_schedules").select("amount_minor").not("status", "eq", "CANCELLED"),
      supabase.from("creator_engagement_invitations").select("creator_engagement_proposal_revisions(proposal,status)").in("status", ["PENDING_INTERNAL_APPROVAL", "ISSUED", "UNDER_NEGOTIATION", "ACCEPTED"]),
    ])
    if (obligationError || invitationError) return NextResponse.json({ error: "Could not verify programme budget." }, { status: 503 })
    const committed = (obligations || []).reduce((sum, row) => sum + BigInt(row.amount_minor || 0), BigInt(0))
    const proposed = (invitations || []).reduce((sum, invitation) => {
      const revisions = invitation.creator_engagement_proposal_revisions
      const current = Array.isArray(revisions) ? revisions.find((r) => r.status === "CURRENT") : null
      const parsedCurrent = current ? proposalSchema.safeParse(current.proposal) : null
      return sum + (parsedCurrent?.success ? proposalMaximumExposureMinor(parsedCurrent.data) : BigInt(0))
    }, BigInt(0))
    if (committed + proposed + proposalMaximumExposureMinor(body.proposal) > BigInt(programme.budget_limit_minor)) return NextResponse.json({ error: "This proposal would exceed the configured programme budget limit." }, { status: 409 })
  }

  for (const [id, table] of [[body.typeId, "creator_engagement_types"], [body.tierId, "creator_engagement_tiers"]] as const) {
    if (!id) continue
    const { data: selected, error } = await supabase.from(table).select("id").eq("id", id).eq("programme_id", programme.id).eq("is_active", true).maybeSingle()
    if (error || !selected) return NextResponse.json({ error: "Selected engagement type or tier is unavailable." }, { status: 400 })
  }

  const proposal = body.proposal
  const proposalPayload = {
    ...proposal,
    // Internal notes and creator profile data never belong in a proposal snapshot.
    proposer: "MARTPOINT",
    submittedAt: new Date().toISOString(),
  }
  const { data: invitationId, error } = await supabase.rpc("create_creator_engagement_invitation", {
    p_programme_id: programme.id,
    p_creator_id: body.creatorId,
    p_title: body.title,
    p_type_id: body.typeId,
    p_tier_id: body.tierId,
    p_proposal: proposalPayload,
    p_terms_sha256: proposalHash(proposalPayload),
    p_actor_id: session.userId,
  })
  if (error || !invitationId) return NextResponse.json({ error: error?.message || "Could not create invitation" }, { status: 409 })
  await recordAudit(auditContextFromSession(session, request), {
    action: "CREATOR_ENGAGEMENT_INVITATION_DRAFTED",
    entityType: "creator_engagement_invitation",
    entityId: String(invitationId),
    metadata: { creatorId: body.creatorId, title: body.title },
  })
  return NextResponse.json({ success: true, invitationId }, { status: 201 })
}
