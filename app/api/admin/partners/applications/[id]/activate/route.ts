import { partnerActivationMessage, type ActivationInvitationResult } from "@/lib/partner-activation-message"
import { NextResponse } from "next/server"
import { authorizeAdmin } from "@/lib/admin-auth"
import { supabase, isSupabaseConfigured } from "@/lib/supabase"
import { generatePartnerId, recordStatusHistory, sendApplicationStatusEmail, type PartnerType, type PartnerStatus, type ApplicationStatus } from "@/lib/partners"
import { seedPartnerCapabilities, createPartnerInvitation, resendPartnerInvitation } from "@/lib/partner-service"
import { issueActivationConfirmation, linkApplicationGeneratedDocs } from "@/lib/partner-generated-docs"
import { recordAudit, AUDIT_ACTIONS, AUDIT_ENTITIES, auditContextFromSession, type AuditContext } from "@/lib/audit"
import { evaluateReferralActivationGates } from "@/lib/referral-agreements"

function activationDatesByType(partnerType: string, activationDate: string, existing: unknown): Record<string, string> {
  const types = partnerType === "CHANNEL_IMPLEMENTATION" ? ["CHANNEL", "IMPLEMENTATION"]
    : ["REFERRAL", "CHANNEL", "IMPLEMENTATION", "TECHNOLOGY", "PAYMENT"].includes(partnerType) ? [partnerType] : []
  const dates = existing && typeof existing === "object" && !Array.isArray(existing)
    ? { ...(existing as Record<string, string>) }
    : {}
  for (const type of types) dates[type] ||= activationDate
  return dates
}

/* ─── POST: activate a partner from an approved application ───
 * Validates required conditions (application must be APPROVED or AGREEMENT_PENDING/TRAINING/CERTIFICATION_PENDING).
 * Creates/confirms Partner record, generates immutable Partner ID, sets ACTIVE + partner_since.
 * Auto-invites the original applicant as PARTNER_OWNER so they can set a password and access the portal.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, denied } = await authorizeAdmin("partners", "activate")
  if (denied) return denied

  const { id } = await params
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Not configured" }, { status: 500 })
  }

  try {
    const body = await request.json().catch(() => ({}))
    const { publicProfileEnabled, publicEmail, publicPhone, website, displayName, logoUrl } = body

    const { data: app, error } = await supabase
      .from("partner_applications")
      .select("*")
      .eq("id", id)
      .single()
    if (error || !app) {
      return NextResponse.json({ error: "Application not found" }, { status: 404 })
    }

    const allowed = ["APPROVED", "AGREEMENT_PENDING", "TRAINING", "CERTIFICATION_PENDING", "ACTIVE"]
    if (!allowed.includes(app.status)) {
      return NextResponse.json({ error: "Application must be approved before activation" }, { status: 400 })
    }

    // Compliance gate: a partner cannot be created until every required compliance document is verified or approved.
    const { data: requiredDocs } = await supabase
      .from("partner_documents")
      .select("id, verification_status")
      .eq("application_id", id)
      .eq("required", true)

    let identityVerified = true
    if (requiredDocs && requiredDocs.length > 0) {
      const allVerified = (requiredDocs as Record<string, unknown>[]).every(
        (d) => d.verification_status === "VERIFIED" || d.verification_status === "APPROVED"
      )
      identityVerified = allVerified
      if (!allVerified) {
        return NextResponse.json(
          { error: "Cannot activate partner until all required compliance documents are verified or approved" },
          { status: 400 }
        )
      }
    }

    // Check if a partner already exists for this application
    const { data: existing } = await supabase
      .from("partners")
      .select("*")
      .eq("application_id", id)
      .maybeSingle()

    const now = new Date().toISOString()
    const ctx = auditContextFromSession(session, request)

    // Referral Partners must clear every activation gate before going active.
    if (app.requested_partner_type === "REFERRAL") {
      const gates = await evaluateReferralActivationGates({
        application: app as Record<string, unknown>,
        partnerId: (existing?.id as string) ?? null,
        identityVerified,
      })
      if (!gates.ready) {
        return NextResponse.json(
          { error: `Cannot activate Referral Partner — missing: ${gates.missing.join(", ")}`, missing: gates.missing },
          { status: 400 }
        )
      }
    }

    if (existing) {
      // Confirm/activate existing partner record
      const { data: activated, error: actErr } = await supabase
        .from("partners")
        .update({
          status: "ACTIVE",
          partner_since: existing.partner_since || now,
          partner_type_activation_dates: activationDatesByType(String(existing.partner_type || app.requested_partner_type), String(existing.partner_since || now), existing.partner_type_activation_dates),
          updated_at: now,
          public_profile_enabled: publicProfileEnabled ?? existing.public_profile_enabled,
          public_email: publicEmail ?? existing.public_email,
          public_phone: publicPhone ?? existing.public_phone,
          website: website ?? existing.website,
          display_name: displayName ?? existing.display_name,
          logo_url: logoUrl ?? existing.logo_url,
        })
        .eq("id", existing.id)
        .select()
        .single()
      if (actErr || !activated) {
        return NextResponse.json({ error: "Activation failed" }, { status: 500 })
      }
      await recordStatusHistory(id, existing.id, existing.status, "ACTIVE", null, session!.userId, {
        changedByName: session!.name || session!.username,
      })
      await recordAudit(ctx, {
        action: AUDIT_ACTIONS.PARTNER_ACTIVATED,
        entityType: AUDIT_ENTITIES.PARTNER,
        entityId: existing.id,
        metadata: { partnerId: existing.partner_id, applicationId: id },
      })
      await seedPartnerCapabilities(existing.id, existing.partner_type as PartnerType, session!.userId)
      await supabase.from("partner_documents").update({ partner_id: existing.id, updated_at: now }).eq("application_id", id)
      await linkApplicationGeneratedDocs(id, existing.id)
      try {
        await issueActivationConfirmation(existing.id, session!.userId)
      } catch (e) {
        console.error("[activate] activation confirmation failed:", e)
      }
      // Also mark application ACTIVE
      await supabase.from("partner_applications").update({ status: "ACTIVE", updated_at: now }).eq("id", id)
      // Resolve portal access first so the activation email describes what happened.
      const inviteResult = await autoInviteApplicant(existing.id, app, session!.userId, ctx)
      await sendApplicationStatusEmail(
      app.email as string,
      (app.full_name as string) || (app.business_name as string),
      app.reference_number as string,
      "ACTIVE" as ApplicationStatus,
      app.status as ApplicationStatus,
      partnerActivationMessage(inviteResult)
    )

      return NextResponse.json({ success: true, partner: activated, alreadyExisted: true, invitation: inviteResult })
    }

    // Create new partner record
    const partnerId = await generatePartnerId(app.country)
    const { data: partner, error: pErr } = await supabase
      .from("partners")
      .insert({
        partner_id: partnerId,
        application_id: id,
        business_name: app.business_name || app.full_name,
        display_name: displayName || app.business_name || app.full_name,
        partner_type: app.requested_partner_type as PartnerType,
        status: "ACTIVE" as PartnerStatus,
        country: app.country,
        state: app.state,
        city: app.city,
        public_email: publicEmail || null,
        public_phone: publicPhone || null,
        website: website || app.website || null,
        logo_url: logoUrl || null,
        public_profile_enabled: publicProfileEnabled ?? false,
        partner_since: now,
        partner_type_activation_dates: activationDatesByType(String(app.requested_partner_type), now, null),
        created_at: now,
        updated_at: now,
      })
      .select()
      .single()
    if (pErr || !partner) {
      return NextResponse.json({ error: "Failed to create partner" }, { status: 500 })
    }

    await recordStatusHistory(id, partner.id, app.status, "ACTIVE", null, session!.userId, {
      changedByName: session!.name || session!.username,
    })
    await recordAudit(ctx, {
      action: AUDIT_ACTIONS.PARTNER_CREATED,
      entityType: AUDIT_ENTITIES.PARTNER,
      entityId: partner.id,
      metadata: { partnerId, applicationId: id, businessName: partner.business_name },
    })
    await recordAudit(ctx, {
      action: AUDIT_ACTIONS.PARTNER_ACTIVATED,
      entityType: AUDIT_ENTITIES.PARTNER,
      entityId: partner.id,
      metadata: { partnerId, applicationId: id },
    })
    await seedPartnerCapabilities(partner.id, partner.partner_type as PartnerType, session!.userId)

    // Link all application documents to the new partner so they appear in the partner portal.
    await supabase.from("partner_documents").update({ partner_id: partner.id, updated_at: now }).eq("application_id", id)
    await linkApplicationGeneratedDocs(id, partner.id)
    try {
      await issueActivationConfirmation(partner.id, session!.userId)
    } catch (e) {
      console.error("[activate] activation confirmation failed:", e)
    }

    // Mark application ACTIVE
    await supabase.from("partner_applications").update({ status: "ACTIVE", updated_at: now }).eq("id", id)

    // Notify the applicant that the application is now ACTIVE
    const inviteResult = await autoInviteApplicant(partner.id, app, session!.userId, ctx)
    await sendApplicationStatusEmail(
      app.email as string,
      (app.full_name as string) || (app.business_name as string),
      app.reference_number as string,
      "ACTIVE" as ApplicationStatus,
      app.status as ApplicationStatus,
      partnerActivationMessage(inviteResult)
    )

    return NextResponse.json({ success: true, partner, invitation: inviteResult })
  } catch {
    return NextResponse.json({ error: "Activation failed" }, { status: 500 })
  }
}

/* ─── Helper: auto-invite the original applicant as PARTNER_OWNER ───
 * Uses the email + name from the application. If a user with that email already
 * is already active, retain their login. Pending invitations are resent.
 */
async function autoInviteApplicant(
  partnerId: string,
  app: Record<string, unknown>,
  adminUserId: string,
  ctx: AuditContext
): Promise<ActivationInvitationResult> {
  const email = (app.email as string) || ""
  const fullName = (app.full_name as string) || ""
  if (!email || !fullName) return { sent: false, reason: "Missing email or name on application" }

  const { data: existingUser } = await supabase.from("partner_users").select("id,partner_id,status")
    .ilike("email", email.trim()).maybeSingle()
  if (existingUser?.partner_id === partnerId && existingUser.status === "ACTIVE") {
    return { sent: false, alreadyHasAccess: true, reason: "This applicant already has an active portal login. They can sign in or use Forgot password." }
  }
  if (existingUser?.partner_id === partnerId && existingUser.status === "INVITED") {
    const { data: invitation } = await supabase.from("partner_invitations").select("id")
      .eq("partner_user_id", existingUser.id).is("accepted_at", null).is("revoked_at", null)
      .order("created_at", { ascending: false }).limit(1).maybeSingle()
    if (invitation) {
      const resent = await resendPartnerInvitation(String(invitation.id), adminUserId, "ADMIN", partnerId)
      return resent.ok ? { sent: resent.emailSent, ...(!resent.emailSent ? { reason: "Portal invitation email failed. Retry from the partner Users tab." } : {}) } : { sent: false, reason: resent.error }
    }
  }
  const result = await createPartnerInvitation({
    partnerId,
    fullName,
    email,
    role: "PARTNER_OWNER",
    invitedBy: adminUserId,
    actorType: ctx.actorType,
  })

  if (result.ok) {
    return { sent: result.emailSent, ...(!result.emailSent ? { reason: "Invitation was created, but its email failed. Resend it from the Partner Users tab." } : {}) }
  }
  // "already exists" is expected on re-activation — not an error
  return { sent: false, reason: result.error }
}
