import crypto from "crypto"
import { supabase, isSupabaseConfigured } from "./supabase"
import { hashPassword, hashToken } from "./crypto"
import { sendEmail, REPLY_TO } from "./email"
import { renderEmailTemplate, statusPillHtml, type StatusTone } from "./email-templates"
import { recordAudit, AUDIT_ACTIONS, AUDIT_ENTITIES, type AuditContext } from "./audit"
import {
  createSignedDocUrl,
  createSignedResourceUrl,
  validatePartnerFile,
  PARTNER_DOCUMENTS_BUCKET,
} from "./partner-documents"
import type {
  PartnerUserRecord,
  PartnerRecord,
  PartnerUserRole,
  PartnerOrgCapability,
  AccessLevel,
} from "./partner-auth"
import { PARTNER_TYPE_DEFAULT_CAPABILITIES } from "./partner-auth"
import type { PartnerType } from "./partners"

/* ───────────────────────────  Helpers  ─────────────────────────── */

function generateSecureToken(): { token: string; tokenHash: string } {
  const token = crypto.randomBytes(32).toString("hex")
  const tokenHash = hashToken(token)
  return { token, tokenHash }
}

function baseUrl(): string {
  return process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000"
}

function mapPartnerUser(row: Record<string, unknown>): PartnerUserRecord {
  return {
    id: row.id as string,
    partnerId: row.partner_id as string,
    fullName: row.full_name as string,
    email: row.email as string,
    phone: (row.phone as string | null) ?? null,
    role: row.role as PartnerUserRole,
    status: row.status as PartnerUserRecord["status"],
    passwordHash: (row.password_hash as string | null) ?? null,
    emailVerifiedAt: (row.email_verified_at as string | null) ?? null,
    lastLoginAt: (row.last_login_at as string | null) ?? null,
    invitedAt: (row.invited_at as string | null) ?? null,
    invitedBy: (row.invited_by as string | null) ?? null,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  }
}

function mapPartner(row: Record<string, unknown>): PartnerRecord {
  return {
    id: row.id as string,
    partnerId: row.partner_id as string,
    businessName: row.business_name as string,
    displayName: row.display_name as string,
    partnerType: row.partner_type as PartnerType,
    status: row.status as PartnerRecord["status"],
    country: (row.country as string) || "",
    state: (row.state as string) || "",
    city: (row.city as string) || "",
    publicEmail: (row.public_email as string | null) ?? null,
    publicPhone: (row.public_phone as string | null) ?? null,
    publicAddress: (row.public_address as string | null) ?? null,
    serviceAreas: (row.service_areas as string) || "",
    website: (row.website as string | null) ?? null,
    logoUrl: (row.logo_url as string | null) ?? null,
    publicProfileEnabled: (row.public_profile_enabled as boolean) ?? false,
    partnerSince: (row.partner_since as string | null) ?? null,
    currentGrade: (row.current_grade as PartnerRecord["currentGrade"]) ?? null,
    badgeTier: (row.badge_tier as PartnerRecord["badgeTier"]) ?? null,
    badgeKitIssuedAt: (row.badge_kit_issued_at as string | null) ?? null,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  }
}

function now(): string {
  return new Date().toISOString()
}

function normalizePartnerEmail(value: string): string | null {
  const email = value.trim().toLowerCase()
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null
  return email
}

const PARTNER_USER_STATUS_LABELS: Record<PartnerUserRecord["status"], string> = {
  INVITED: "Invited",
  ACTIVE: "Active",
  SUSPENDED: "Suspended",
  DISABLED: "Disabled",
}

const PARTNER_USER_STATUS_TONES: Record<PartnerUserRecord["status"], StatusTone> = {
  INVITED: "info",
  ACTIVE: "success",
  SUSPENDED: "warning",
  DISABLED: "danger",
}

/* ───────────────────────────  Invitations  ─────────────────────────── */

export interface InvitationInput {
  partnerId: string
  fullName: string
  email: string
  role: PartnerUserRole
  invitedBy: string
  actorType: AuditContext["actorType"]
}

export async function createPartnerInvitation(
  input: InvitationInput
): Promise<{ ok: true; token: string; user: PartnerUserRecord; invitationId: string; emailSent: boolean } | { ok: false; error: string }> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Database not configured" }

  const normalizedEmail = input.email.trim().toLowerCase()
  const partner = await getPartnerById(input.partnerId)
  if (!partner) return { ok: false, error: "Partner not found" }
  if (partner.status !== "ACTIVE") return { ok: false, error: "Partner is not active" }

  // Email is globally unique among partner users in V1.
  const { data: existing } = await supabase
    .from("partner_users")
    .select("id, partner_id")
    .ilike("email", normalizedEmail)
    .maybeSingle()
  if (existing) {
    return { ok: false, error: "A partner user with this email already exists" }
  }

  const { token, tokenHash } = generateSecureToken()
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 7).toISOString() // 7 days

  const { data: user, error: userErr } = await supabase
    .from("partner_users")
    .insert({
      partner_id: input.partnerId,
      full_name: input.fullName.trim(),
      email: normalizedEmail,
      role: input.role,
      status: "INVITED",
      invited_at: now(),
      invited_by: input.invitedBy,
      created_at: now(),
      updated_at: now(),
    })
    .select()
    .single()

  if (userErr || !user) {
    return { ok: false, error: "Failed to create partner user" }
  }

  const { data: invitation, error: inviteErr } = await supabase
    .from("partner_invitations")
    .insert({
      partner_id: input.partnerId,
      partner_user_id: user.id,
      email: normalizedEmail,
      role: input.role,
      token_hash: tokenHash,
      expires_at: expiresAt,
      invited_by: input.invitedBy,
      created_at: now(),
      updated_at: now(),
    })
    .select()
    .single()

  if (inviteErr || !invitation) {
    await supabase.from("partner_users").delete().eq("id", user.id)
    return { ok: false, error: "Failed to create invitation" }
  }

  const link = `${baseUrl()}/partner/invite/${token}`
  const tpl = await renderEmailTemplate("partner_user_invite", {
    fullName: input.fullName.trim(),
    businessName: partner.businessName,
    link,
  })
  const emailSent = await sendEmail({ to: normalizedEmail, subject: tpl.subject, text: tpl.text, html: tpl.html, replyTo: REPLY_TO.partners })

  const ctx: AuditContext = {
    actorType: input.actorType,
    actorId: input.invitedBy,
    actorName: undefined,
  }
  await recordAudit(ctx, {
    action: AUDIT_ACTIONS.PARTNER_USER_INVITED,
    entityType: AUDIT_ENTITIES.PARTNER_INVITATION,
    entityId: invitation.id,
    metadata: {
      partnerId: input.partnerId,
      partnerUserId: user.id,
      email: normalizedEmail,
      role: input.role,
    },
  })

  return { ok: true, token, user: mapPartnerUser(user), invitationId: invitation.id, emailSent }
}

export async function getPartnerInvitationByToken(
  token: string
): Promise<Record<string, unknown> | null> {
  if (!isSupabaseConfigured()) return null
  const tokenHash = hashToken(token)
  const { data, error } = await supabase
    .from("partner_invitations")
    .select("*, partner_users(*), partners(*)")
    .eq("token_hash", tokenHash)
    .is("accepted_at", null)
    .is("revoked_at", null)
    .gt("expires_at", now())
    .maybeSingle()
  if (error || !data) return null
  return data
}

export async function acceptPartnerInvitation(
  token: string,
  password: string
): Promise<PartnerUserRecord | null> {
  if (!isSupabaseConfigured()) return null
  const tokenHash = hashToken(token)

  const { data: invitation, error } = await supabase
    .from("partner_invitations")
    .select("*, partner_users(*)")
    .eq("token_hash", tokenHash)
    .is("accepted_at", null)
    .is("revoked_at", null)
    .gt("expires_at", now())
    .single()

  if (error || !invitation) return null

  const user = (invitation as Record<string, unknown>).partner_users as Record<string, unknown>
  if (!user || (user.status as string) !== "INVITED") return null

  const passwordHash = hashPassword(password)
  const acceptedAt = now()

  await supabase
    .from("partner_users")
    .update({
      status: "ACTIVE",
      password_hash: passwordHash,
      email_verified_at: acceptedAt,
      updated_at: acceptedAt,
    })
    .eq("id", user.id as string)

  await supabase
    .from("partner_invitations")
    .update({ accepted_at: acceptedAt, updated_at: acceptedAt })
    .eq("id", invitation.id as string)

  const ctx: AuditContext = { actorType: "SYSTEM" }
  await recordAudit(ctx, {
    action: AUDIT_ACTIONS.PARTNER_USER_ACTIVATED,
    entityType: AUDIT_ENTITIES.PARTNER_USER,
    entityId: user.id as string,
    metadata: {
      partnerId: user.partner_id,
      invitationId: invitation.id,
    },
  })

  const updated = await supabase.from("partner_users").select("*").eq("id", user.id as string).single()
  return updated.data ? mapPartnerUser(updated.data) : null
}

export async function resendPartnerInvitation(
  invitationId: string,
  invitedBy: string,
  actorType: AuditContext["actorType"],
  expectedPartnerId?: string,
): Promise<{ ok: true; token: string; emailSent: boolean } | { ok: false; error: string }> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Database not configured" }

  const { data: invitation, error } = await supabase
    .from("partner_invitations")
    .select("*, partner_users(*), partners(*)")
    .eq("id", invitationId)
    .is("accepted_at", null)
    .is("revoked_at", null)
    .single()

  if (error || !invitation) return { ok: false, error: "Invitation not found" }

  if (expectedPartnerId && invitation.partner_id !== expectedPartnerId) return { ok: false, error: "Invitation not found" }

  const targetPartner = invitation.partners as Record<string, unknown> | null
  const targetUser = invitation.partner_users as Record<string, unknown> | null
  if (targetPartner?.status !== "ACTIVE" || targetUser?.status !== "INVITED") {
    return { ok: false, error: "Only an invited user of an active partner can receive this invitation. Active users should sign in or reset their password." }
  }

  const { token, tokenHash } = generateSecureToken()
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 7).toISOString()

  const { data: refreshed, error: refreshError } = await supabase
    .from("partner_invitations")
    .update({ token_hash: tokenHash, expires_at: expiresAt, updated_at: now() })
    .eq("id", invitationId)
    .eq("token_hash", invitation.token_hash)
    .is("accepted_at", null)
    .is("revoked_at", null)
    .select("id").maybeSingle()
  if (refreshError || !refreshed) return { ok: false, error: "Could not refresh this invitation. Reload and retry." }

  const partner = (invitation as Record<string, unknown>).partners as Record<string, unknown>
  const user = (invitation as Record<string, unknown>).partner_users as Record<string, unknown>

  const link = `${baseUrl()}/partner/invite/${token}`
  const tpl = await renderEmailTemplate("partner_user_invite_resent", {
    fullName: user.full_name as string,
    businessName: partner.business_name as string,
    link,
  })
  const emailSent = await sendEmail({ to: user.email as string, subject: tpl.subject, text: tpl.text, html: tpl.html, replyTo: REPLY_TO.partners })

  const ctx: AuditContext = { actorType, actorId: invitedBy }
  await recordAudit(ctx, {
    action: AUDIT_ACTIONS.PARTNER_USER_INVITATION_RESENT,
    entityType: AUDIT_ENTITIES.PARTNER_INVITATION,
    entityId: invitationId,
    metadata: { partnerId: partner.id, partnerUserId: user.id },
  })

  return { ok: true, token, emailSent }
}

export async function revokePartnerInvitation(
  invitationId: string,
  revokedBy: string,
  actorType: AuditContext["actorType"]
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Database not configured" }

  const { data: invitation, error } = await supabase
    .from("partner_invitations")
    .select("*, partner_users(*)")
    .eq("id", invitationId)
    .is("accepted_at", null)
    .is("revoked_at", null)
    .single()

  if (error || !invitation) return { ok: false, error: "Invitation not found" }

  const user = (invitation as Record<string, unknown>).partner_users as Record<string, unknown>

  await supabase
    .from("partner_invitations")
    .update({ revoked_at: now(), updated_at: now() })
    .eq("id", invitationId)

  await supabase
    .from("partner_users")
    .update({ status: "DISABLED", updated_at: now() })
    .eq("id", user.id as string)

  const ctx: AuditContext = { actorType, actorId: revokedBy }
  await recordAudit(ctx, {
    action: AUDIT_ACTIONS.PARTNER_USER_INVITATION_REVOKED,
    entityType: AUDIT_ENTITIES.PARTNER_INVITATION,
    entityId: invitationId,
    metadata: { partnerId: user.partner_id, partnerUserId: user.id },
  })

  return { ok: true }
}

/* ───────────────────────────  Password reset  ─────────────────────────── */

export async function createPartnerPasswordReset(
  email: string
): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Database not configured" }

  const normalizedEmail = email.trim().toLowerCase()
  const { data: user } = await supabase
    .from("partner_users")
    .select("*")
    .ilike("email", normalizedEmail)
    .single()

  // Always return success, even if the email does not exist, to prevent enumeration.
  if (!user) {
    return { ok: true, token: "" }
  }

  const { token, tokenHash } = generateSecureToken()
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60).toISOString() // 1 hour

  await supabase.from("partner_password_resets").insert({
    partner_user_id: user.id,
    token_hash: tokenHash,
    expires_at: expiresAt,
    created_at: now(),
  })

  const link = `${baseUrl()}/partner/reset-password/${token}`
  const tpl = await renderEmailTemplate("partner_password_reset", {
    fullName: user.full_name,
    link,
  })
  await sendEmail({ to: normalizedEmail, subject: tpl.subject, text: tpl.text, html: tpl.html, replyTo: REPLY_TO.partners })

  return { ok: true, token }
}

export async function resetPartnerPassword(
  token: string,
  password: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Database not configured" }
  const tokenHash = hashToken(token)

  const { data: row, error } = await supabase
    .from("partner_password_resets")
    .select("*, partner_users(*)")
    .eq("token_hash", tokenHash)
    .is("used_at", null)
    .gt("expires_at", now())
    .single()

  if (error || !row) return { ok: false, error: "Invalid or expired token" }

  const user = (row as Record<string, unknown>).partner_users as Record<string, unknown>
  const passwordHash = hashPassword(password)

  await supabase
    .from("partner_users")
    .update({ password_hash: passwordHash, updated_at: now() })
    .eq("id", user.id as string)

  await supabase
    .from("partner_password_resets")
    .update({ used_at: now() })
    .eq("id", row.id as string)

  return { ok: true }
}

/* ───────────────────────────  Partner users (scoped)  ─────────────────────────── */

export async function listPartnerInvitations(partnerId: string): Promise<Record<string, unknown>[]> {
  if (!isSupabaseConfigured()) return []
  const { data, error } = await supabase
    .from("partner_invitations")
    .select("*, partner_users(*)")
    .eq("partner_id", partnerId)
    .order("created_at", { ascending: false })
  if (error || !data) return []
  return (data as Record<string, unknown>[]).map((row) => {
    const user = (row.partner_users as Record<string, unknown> | undefined) || {}
    return {
      ...row,
      full_name: user.full_name,
      fullName: user.full_name,
    }
  })
}

export async function listPartnerUsers(partnerId: string): Promise<PartnerUserRecord[]> {
  if (!isSupabaseConfigured()) return []
  const { data, error } = await supabase
    .from("partner_users")
    .select("*")
    .eq("partner_id", partnerId)
    .order("created_at", { ascending: true })
  if (error || !data) return []
  return (data as Record<string, unknown>[]).map(mapPartnerUser)
}

export async function updatePartnerUserStatus(
  partnerUserId: string,
  status: PartnerUserRecord["status"],
  actor: { id: string; type: AuditContext["actorType"] }
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Database not configured" }

  const { data: current } = await supabase
    .from("partner_users")
    .select("*")
    .eq("id", partnerUserId)
    .single()

  if (!current) return { ok: false, error: "User not found" }

  await supabase
    .from("partner_users")
    .update({ status, updated_at: now() })
    .eq("id", partnerUserId)

  const action =
    status === "SUSPENDED"
      ? AUDIT_ACTIONS.PARTNER_USER_SUSPENDED
      : status === "DISABLED"
        ? AUDIT_ACTIONS.PARTNER_USER_DISABLED
        : AUDIT_ACTIONS.PARTNER_USER_ACTIVATED

  const ctx: AuditContext = { actorType: actor.type, actorId: actor.id }
  await recordAudit(ctx, {
    action,
    entityType: AUDIT_ENTITIES.PARTNER_USER,
    entityId: partnerUserId,
    metadata: { partnerId: current.partner_id, newStatus: status },
  })

  // Notify the user automatically when their portal access status changes.
  if (current.status !== status) {
    try {
      const { data: partner } = await supabase
        .from("partners")
        .select("business_name, display_name")
        .eq("id", current.partner_id as string)
        .single()

      const statusLabel = PARTNER_USER_STATUS_LABELS[status] || status
      const tpl = await renderEmailTemplate("partner_user_status_change", {
        fullName: current.full_name as string,
        businessName: (partner?.display_name as string) || (partner?.business_name as string) || "",
        statusLabel,
        statusPill: statusPillHtml(statusLabel, PARTNER_USER_STATUS_TONES[status] || "info"),
        portalUrl: `${baseUrl()}/partner/login`,
      })
      await sendEmail({
        to: current.email as string,
        subject: tpl.subject,
        text: tpl.text,
        html: tpl.html,
        replyTo: REPLY_TO.partners,
      })
    } catch (err) {
      console.error("[partner] failed to send user status email:", err)
    }
  }

  return { ok: true }
}

/** Update the login email for a partner user, scoped to the owning partner. */
export async function updatePartnerUserEmail(
  partnerUserId: string,
  partnerId: string,
  nextEmail: string,
  actor: { id: string; type: AuditContext["actorType"] },
): Promise<{ ok: boolean; error?: string; email?: string }> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Database not configured" }

  const normalizedEmail = normalizePartnerEmail(nextEmail)
  if (!normalizedEmail) return { ok: false, error: "Enter a valid email address" }

  const { data: current, error: currentError } = await supabase
    .from("partner_users")
    .select("*")
    .eq("id", partnerUserId)
    .eq("partner_id", partnerId)
    .maybeSingle()
  if (currentError || !current) return { ok: false, error: "Partner user not found" }

  const currentEmail = String(current.email || "").trim().toLowerCase()
  if (currentEmail === normalizedEmail) return { ok: true, email: normalizedEmail }

  const { data: existing } = await supabase
    .from("partner_users")
    .select("id")
    .ilike("email", normalizedEmail)
    .neq("id", partnerUserId)
    .maybeSingle()
  if (existing) return { ok: false, error: "A partner user with this email already exists" }

  const updatedAt = now()
  const { error: updateError } = await supabase
    .from("partner_users")
    .update({ email: normalizedEmail, updated_at: updatedAt })
    .eq("id", partnerUserId)
    .eq("partner_id", partnerId)
  if (updateError) return { ok: false, error: "Failed to update login email" }

  // Keep an unaccepted invitation aligned so a resend goes to the new address.
  await supabase
    .from("partner_invitations")
    .update({ email: normalizedEmail, updated_at: updatedAt })
    .eq("partner_user_id", partnerUserId)
    .is("accepted_at", null)
    .is("revoked_at", null)

  await recordAudit(
    { actorType: actor.type, actorId: actor.id },
    {
      action: AUDIT_ACTIONS.PARTNER_USER_EMAIL_UPDATED,
      entityType: AUDIT_ENTITIES.PARTNER_USER,
      entityId: partnerUserId,
      metadata: { partnerId, previousEmail: currentEmail, newEmail: normalizedEmail },
    },
  )

  return { ok: true, email: normalizedEmail }
}

/* ───────────────────────────  Partner data  ─────────────────────────── */

export async function getPartnerById(id: string): Promise<PartnerRecord | null> {
  if (!isSupabaseConfigured()) return null
  const { data, error } = await supabase.from("partners").select("*").eq("id", id).single()
  if (error || !data) return null
  return mapPartner(data)
}

export async function updatePartnerProfile(
  partnerId: string,
  updates: Partial<{
    businessName: string
    displayName: string
    publicEmail: string
    publicPhone: string
    publicAddress: string
    serviceAreas: string
    website: string
    logoUrl: string
    city: string
    state: string
    country: string
  }>,
  actor: { id: string; type: AuditContext["actorType"] }
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Database not configured" }

  const updateData: Record<string, unknown> = { updated_at: now() }
  if (updates.businessName !== undefined) updateData.business_name = updates.businessName
  if (updates.displayName !== undefined) updateData.display_name = updates.displayName
  if (updates.publicEmail !== undefined) updateData.public_email = updates.publicEmail
  if (updates.publicPhone !== undefined) updateData.public_phone = updates.publicPhone
  if (updates.publicAddress !== undefined) updateData.public_address = updates.publicAddress
  if (updates.serviceAreas !== undefined) updateData.service_areas = updates.serviceAreas
  if (updates.website !== undefined) updateData.website = updates.website
  if (updates.logoUrl !== undefined) updateData.logo_url = updates.logoUrl
  if (updates.city !== undefined) updateData.city = updates.city
  if (updates.state !== undefined) updateData.state = updates.state
  if (updates.country !== undefined) updateData.country = updates.country

  const { error } = await supabase.from("partners").update(updateData).eq("id", partnerId)
  if (error) return { ok: false, error: "Update failed" }

  const ctx: AuditContext = { actorType: actor.type, actorId: actor.id }
  await recordAudit(ctx, {
    action: AUDIT_ACTIONS.PARTNER_PROFILE_UPDATED,
    entityType: AUDIT_ENTITIES.PARTNER,
    entityId: partnerId,
    metadata: { updatedFields: Object.keys(updates) },
  })

  return { ok: true }
}

/* ───────────────────────────  Capabilities  ─────────────────────────── */

export async function seedPartnerCapabilities(
  partnerId: string,
  partnerType: PartnerType,
  grantedBy?: string
): Promise<void> {
  if (!isSupabaseConfigured()) return
  const caps = PARTNER_TYPE_DEFAULT_CAPABILITIES[partnerType] || []
  const rows = caps.map((cap) => ({
    partner_id: partnerId,
    capability: cap,
    enabled: true,
    granted_at: now(),
    granted_by: grantedBy ?? null,
    created_at: now(),
    updated_at: now(),
  }))
  if (rows.length > 0) {
    await supabase.from("partner_capabilities").upsert(rows, { onConflict: "partner_id,capability" })
  }
}

export async function listPartnerCapabilities(
  partnerId: string
): Promise<PartnerOrgCapability[]> {
  if (!isSupabaseConfigured()) return []
  const t = now()
  const { data, error } = await supabase
    .from("partner_capabilities")
    .select("capability")
    .eq("partner_id", partnerId)
    .eq("enabled", true)
    .or(`expires_at.is.null,expires_at.gt.${t}`)
  if (error || !data) return []
  return (data as { capability: PartnerOrgCapability }[]).map((d) => d.capability)
}

export async function grantPartnerCapability(
  partnerId: string,
  capability: PartnerOrgCapability,
  grantedBy: string,
  expiresAt?: string | null
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Database not configured" }

  const { error } = await supabase.from("partner_capabilities").upsert(
    {
      partner_id: partnerId,
      capability,
      enabled: true,
      granted_at: now(),
      granted_by: grantedBy,
      expires_at: expiresAt ?? null,
      created_at: now(),
      updated_at: now(),
    },
    { onConflict: "partner_id,capability" }
  )

  if (error) return { ok: false, error: "Failed to grant capability" }

  const ctx: AuditContext = { actorType: "ADMIN", actorId: grantedBy }
  await recordAudit(ctx, {
    action: AUDIT_ACTIONS.PARTNER_CAPABILITY_GRANTED,
    entityType: AUDIT_ENTITIES.PARTNER_CAPABILITY,
    entityId: partnerId,
    metadata: { capability, expiresAt },
  })

  return { ok: true }
}

export async function revokePartnerCapability(
  partnerId: string,
  capability: PartnerOrgCapability,
  revokedBy: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Database not configured" }

  const { error } = await supabase
    .from("partner_capabilities")
    .update({ enabled: false, updated_at: now() })
    .eq("partner_id", partnerId)
    .eq("capability", capability)

  if (error) return { ok: false, error: "Failed to revoke capability" }

  const ctx: AuditContext = { actorType: "ADMIN", actorId: revokedBy }
  await recordAudit(ctx, {
    action: AUDIT_ACTIONS.PARTNER_CAPABILITY_REVOKED,
    entityType: AUDIT_ENTITIES.PARTNER_CAPABILITY,
    entityId: partnerId,
    metadata: { capability },
  })

  return { ok: true }
}

/* ───────────────────────────  Profile update requests  ─────────────────────────── */

export async function submitPartnerProfileUpdateRequest(
  partnerId: string,
  requestedBy: string,
  changes: Record<string, unknown>
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Database not configured" }

  const { error } = await supabase.from("partner_profile_update_requests").insert({
    partner_id: partnerId,
    requested_by: requestedBy,
    changes,
    status: "PENDING",
    created_at: now(),
    updated_at: now(),
  })

  if (error) return { ok: false, error: "Failed to submit request" }
  return { ok: true }
}

export async function listPartnerProfileUpdateRequests(
  partnerId: string,
  status?: "PENDING" | "APPROVED" | "REJECTED"
): Promise<Record<string, unknown>[]> {
  if (!isSupabaseConfigured()) return []
  let q = supabase.from("partner_profile_update_requests").select("*").eq("partner_id", partnerId)
  if (status) q = q.eq("status", status)
  const { data, error } = await q.order("created_at", { ascending: false })
  if (error || !data) return []
  return data as Record<string, unknown>[]
}

export async function approvePartnerProfileUpdateRequest(
  requestId: string,
  approvedBy: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Database not configured" }

  const { data: req, error } = await supabase
    .from("partner_profile_update_requests")
    .select("*")
    .eq("id", requestId)
    .single()

  if (error || !req) return { ok: false, error: "Request not found" }
  if ((req.status as string) !== "PENDING") return { ok: false, error: "Request already processed" }

  const changes = (req.changes as Record<string, unknown>) || {}
  const updateData: Record<string, unknown> = { updated_at: now() }
  const fieldMap: Record<string, string> = {
    publicEmail: "public_email",
    publicPhone: "public_phone",
    publicAddress: "public_address",
    serviceAreas: "service_areas",
    website: "website",
    logoUrl: "logo_url",
    city: "city",
    state: "state",
    country: "country",
    displayName: "display_name",
  }
  for (const [k, dbKey] of Object.entries(fieldMap)) {
    if (changes[k] !== undefined) updateData[dbKey] = changes[k]
  }

  await supabase.from("partners").update(updateData).eq("id", req.partner_id as string)
  await supabase
    .from("partner_profile_update_requests")
    .update({ status: "APPROVED", reviewed_by: approvedBy, reviewed_at: now(), updated_at: now() })
    .eq("id", requestId)

  const ctx: AuditContext = { actorType: "ADMIN", actorId: approvedBy }
  await recordAudit(ctx, {
    action: AUDIT_ACTIONS.PARTNER_PROFILE_UPDATED,
    entityType: AUDIT_ENTITIES.PARTNER_PROFILE_UPDATE_REQUEST,
    entityId: requestId,
    metadata: { partnerId: req.partner_id, changes },
  })

  return { ok: true }
}

export async function rejectPartnerProfileUpdateRequest(
  requestId: string,
  rejectedBy: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Database not configured" }

  const { error } = await supabase
    .from("partner_profile_update_requests")
    .update({ status: "REJECTED", reviewed_by: rejectedBy, reviewed_at: now(), updated_at: now() })
    .eq("id", requestId)

  if (error) return { ok: false, error: "Failed to reject request" }
  return { ok: true }
}

/* ───────────────────────────  Compliance documents  ─────────────────────────── */

export async function listPartnerComplianceDocuments(
  partnerId: string
): Promise<Record<string, unknown>[]> {
  if (!isSupabaseConfigured()) return []
  const { data, error } = await supabase
    .from("partner_documents")
    .select("id, document_type, verification_status, uploaded_at, storage_path, original_filename, mime_type, file_size, notes, required")
    .eq("partner_id", partnerId)
    .order("uploaded_at", { ascending: false })
  if (error || !data) return []
  return data as Record<string, unknown>[]
}

export async function requestComplianceDocument(
  partnerId: string,
  documentType: string,
  requestedBy: string
): Promise<{ ok: boolean; error?: string; doc?: Record<string, unknown> }> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Database not configured" }

  const { data, error } = await supabase
    .from("partner_documents")
    .insert({
      partner_id: partnerId,
      document_type: documentType,
      verification_status: "REQUESTED",
      storage_path: "",
      original_filename: "",
      mime_type: "",
      file_size: 0,
      requested_by: requestedBy,
      uploaded_at: now(),
    })
    .select()
    .single()

  if (error || !data) return { ok: false, error: "Failed to request document" }
  return { ok: true, doc: data }
}

export async function submitComplianceDocument(
  docId: string,
  partnerUserId: string,
  file: { name: string; type: string; size: number; arrayBuffer: () => Promise<ArrayBuffer> }
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Database not configured" }

  const { data: doc, error } = await supabase
    .from("partner_documents")
    .select("*, partners(id)")
    .eq("id", docId)
    .single()

  if (error || !doc) return { ok: false, error: "Document not found" }
  if ((doc.verification_status as string) === "VERIFIED" || (doc.verification_status as string) === "REJECTED") {
    return { ok: false, error: "Document already reviewed" }
  }

  const partnerId = doc.partner_id as string
  const fileBytes = await file.arrayBuffer()

  const validation = validatePartnerFile({ type: file.type, size: fileBytes.byteLength })
  if (validation) return { ok: false, error: validation }

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || "document"
  const storagePath = `${partnerId}/compliance/${docId}/${Date.now()}-${safeName}`

  const { error: uploadError } = await supabase
    .storage
    .from(PARTNER_DOCUMENTS_BUCKET)
    .upload(storagePath, fileBytes, { contentType: file.type, upsert: true })

  if (uploadError) {
    console.error("[partner-compliance] upload failed:", uploadError.message)
    return { ok: false, error: "Failed to upload document" }
  }

  await supabase
    .from("partner_documents")
    .update({
      storage_path: storagePath,
      original_filename: file.name,
      mime_type: file.type,
      file_size: fileBytes.byteLength,
      verification_status: "SUBMITTED",
      uploaded_at: now(),
      requested_by: doc.requested_by || partnerUserId,
    })
    .eq("id", docId)

  const ctx: AuditContext = { actorType: "PARTNER", actorId: partnerUserId }
  await recordAudit(ctx, {
    action: AUDIT_ACTIONS.PARTNER_COMPLIANCE_DOCUMENT_SUBMITTED,
    entityType: AUDIT_ENTITIES.PARTNER_DOCUMENT,
    entityId: docId,
    metadata: { partnerId, storagePath },
  })

  return { ok: true }
}

export async function submitPartnerBankDetails(input: {
  docId: string
  partnerId: string
  partnerUserId: string
  bankName: string
  accountName: string
  accountNumber: string
}): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Database not configured" }
  const accountNumber = input.accountNumber.replace(/\s/g, "")
  if (input.bankName.trim().length < 2 || input.bankName.trim().length > 120) return { ok: false, error: "Enter the bank name" }
  if (input.accountName.trim().length < 2 || input.accountName.trim().length > 160) return { ok: false, error: "Enter the account holder name" }
  if (!/^\d{9,17}$/.test(accountNumber)) return { ok: false, error: "Enter a valid account number" }

  const { data: doc, error: lookupError } = await supabase
    .from("partner_documents")
    .select("id, partner_id, document_type, verification_status")
    .eq("id", input.docId)
    .eq("partner_id", input.partnerId)
    .single()
  if (lookupError || !doc) return { ok: false, error: "Compliance request not found" }
  if (!/bank/i.test(String(doc.document_type))) return { ok: false, error: "This request does not accept bank details" }
  if (["VERIFIED", "APPROVED"].includes(String(doc.verification_status))) return { ok: false, error: "This request has already been approved" }

  const { error } = await supabase.from("partner_documents").update({
    submitted_fields: {
      bankName: input.bankName.trim(),
      accountName: input.accountName.trim(),
      accountNumber,
    },
    original_filename: "Bank details submitted securely",
    mime_type: "application/json",
    file_size: 0,
    storage_path: "",
    verification_status: "SUBMITTED",
    uploaded_at: now(),
    requested_by: input.partnerUserId,
  }).eq("id", input.docId).eq("partner_id", input.partnerId)
  if (error) return { ok: false, error: "Could not submit bank details" }

  await recordAudit({ actorType: "PARTNER", actorId: input.partnerUserId }, {
    action: AUDIT_ACTIONS.PARTNER_COMPLIANCE_DOCUMENT_SUBMITTED,
    entityType: AUDIT_ENTITIES.PARTNER_DOCUMENT,
    entityId: input.docId,
    metadata: { partnerId: input.partnerId, submissionType: "typed_bank_details" },
  })
  return { ok: true }
}

export async function createSignedComplianceDocUrl(
  storagePath: string
): Promise<string | null> {
  return createSignedDocUrl(storagePath, 300) // 5 minutes
}

/* ───────────────────────────  Resources  ─────────────────────────── */

export interface ResourceInput {
  title: string
  description?: string
  category: string
  fileUrl?: string
  storagePath?: string
  externalUrl?: string
  visibility: "ALL" | "TYPES" | "CAPABILITIES" | "PARTNER"
  allowedPartnerTypes?: PartnerType[]
  allowedCapabilities?: PartnerOrgCapability[]
  active?: boolean
  publishedAt?: string | null
  partnerId?: string | null
}

export async function listAllPartnerResources(): Promise<Record<string, unknown>[]> {
  if (!isSupabaseConfigured()) return []
  const { data, error } = await supabase
    .from("partner_resources")
    .select("*")
    .order("created_at", { ascending: false })
  if (error || !data) return []
  return data as Record<string, unknown>[]
}

export async function listPartnerResourcesForPartner(
  partnerId: string,
  partnerType: PartnerType,
  capabilities: PartnerOrgCapability[]
): Promise<Record<string, unknown>[]> {
  if (!isSupabaseConfigured()) return []
  const { data, error } = await supabase
    .from("partner_resources")
    .select("*")
    .eq("active", true)
    // A null publication date means "available immediately". Keep the
    // null-or-past condition inside one OR expression; chaining `.lte()` and
    // `.or("published_at.is.null")` creates an impossible AND in PostgREST.
    .or(`published_at.is.null,published_at.lte.${now()}`)
    .order("created_at", { ascending: false })

  if (error || !data) return []

  return (data as Record<string, unknown>[]).filter((r) => {
    const resourcePartnerId = r.partner_id as string | null
    if (resourcePartnerId) return resourcePartnerId === partnerId

    const visibility = r.visibility as string
    if (visibility === "ALL") return true
    if (visibility === "TYPES") {
      const allowed = (r.allowed_partner_types as string[]) || []
      return allowed.includes(partnerType)
    }
    if (visibility === "CAPABILITIES") {
      const allowed = (r.allowed_capabilities as string[]) || []
      return capabilities.some((c) => allowed.includes(c))
    }
    return false
  })
}

export async function createPartnerResource(
  input: ResourceInput,
  createdBy: string
): Promise<{ ok: boolean; error?: string; resource?: Record<string, unknown> }> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Database not configured" }

  const { data, error } = await supabase
    .from("partner_resources")
    .insert({
      title: input.title,
      description: input.description ?? "",
      category: input.category,
      file_url: input.fileUrl ?? null,
      storage_path: input.storagePath ?? null,
      external_url: input.externalUrl ?? null,
      visibility: input.visibility,
      allowed_partner_types: input.allowedPartnerTypes ?? [],
      allowed_capabilities: input.allowedCapabilities ?? [],
      active: input.active ?? true,
      published_at: input.publishedAt ?? null,
      partner_id: input.partnerId ?? null,
      created_by: createdBy,
      created_at: now(),
      updated_at: now(),
    })
    .select()
    .single()

  if (error || !data) return { ok: false, error: `Failed to create resource${error?.message ? `: ${error.message}` : ""}` }

  const ctx: AuditContext = { actorType: "ADMIN", actorId: createdBy }
  await recordAudit(ctx, {
    action: AUDIT_ACTIONS.PARTNER_RESOURCE_CREATED,
    entityType: AUDIT_ENTITIES.PARTNER_RESOURCE,
    entityId: data.id as string,
    metadata: { title: input.title, category: input.category },
  })

  return { ok: true, resource: data }
}

export async function updatePartnerResource(
  id: string,
  input: Partial<ResourceInput>,
  updatedBy: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Database not configured" }

  const updateData: Record<string, unknown> = { updated_at: now() }
  if (input.title !== undefined) updateData.title = input.title
  if (input.description !== undefined) updateData.description = input.description
  if (input.category !== undefined) updateData.category = input.category
  if (input.fileUrl !== undefined) updateData.file_url = input.fileUrl
  if (input.storagePath !== undefined) updateData.storage_path = input.storagePath
  if (input.externalUrl !== undefined) updateData.external_url = input.externalUrl
  if (input.visibility !== undefined) updateData.visibility = input.visibility
  if (input.allowedPartnerTypes !== undefined) updateData.allowed_partner_types = input.allowedPartnerTypes
  if (input.allowedCapabilities !== undefined) updateData.allowed_capabilities = input.allowedCapabilities
  if (input.active !== undefined) updateData.active = input.active
  if (input.publishedAt !== undefined) updateData.published_at = input.publishedAt
  if (input.partnerId !== undefined) updateData.partner_id = input.partnerId ?? null

  const { error } = await supabase.from("partner_resources").update(updateData).eq("id", id)
  if (error) return { ok: false, error: `Failed to update resource: ${error.message}` }

  const ctx: AuditContext = { actorType: "ADMIN", actorId: updatedBy }
  await recordAudit(ctx, {
    action: AUDIT_ACTIONS.PARTNER_RESOURCE_UPDATED,
    entityType: AUDIT_ENTITIES.PARTNER_RESOURCE,
    entityId: id,
    metadata: { updatedFields: Object.keys(updateData).filter((k) => k !== "updated_at") },
  })

  return { ok: true }
}

export async function deletePartnerResource(
  id: string,
  deletedBy: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Database not configured" }
  const { error } = await supabase.from("partner_resources").delete().eq("id", id)
  if (error) return { ok: false, error: "Failed to delete resource" }

  const ctx: AuditContext = { actorType: "ADMIN", actorId: deletedBy }
  await recordAudit(ctx, {
    action: AUDIT_ACTIONS.PARTNER_RESOURCE_DELETED,
    entityType: AUDIT_ENTITIES.PARTNER_RESOURCE,
    entityId: id,
    metadata: {},
  })

  return { ok: true }
}

export async function getSignedResourceUrl(
  resource: Record<string, unknown>
): Promise<string | null> {
  if (resource.storage_path && typeof resource.storage_path === "string") {
    return createSignedResourceUrl(resource.storage_path, 300)
  }
  if (resource.file_url && typeof resource.file_url === "string") return resource.file_url
  if (resource.external_url && typeof resource.external_url === "string") return resource.external_url
  return null
}

/* ───────────────────────────  Branding / asset requests  ─────────────────────────── */

export async function listPartnerBrandingRequests(partnerId: string): Promise<Record<string, unknown>[]> {
  if (!isSupabaseConfigured()) return []
  const { data, error } = await supabase
    .from("partner_branding_requests")
    .select("*")
    .eq("partner_id", partnerId)
    .order("created_at", { ascending: false })
  if (error || !data) return []
  return data as Record<string, unknown>[]
}

export async function createPartnerBrandingRequest(
  partnerId: string,
  title: string,
  description: string,
  createdBy: string
): Promise<{ ok: boolean; error?: string; request?: Record<string, unknown> }> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Database not configured" }

  const { data, error } = await supabase
    .from("partner_branding_requests")
    .insert({
      partner_id: partnerId,
      title,
      description,
      status: "PENDING",
      created_by: createdBy,
      created_at: now(),
      updated_at: now(),
    })
    .select()
    .single()

  if (error || !data) return { ok: false, error: "Failed to create request" }
  return { ok: true, request: data }
}

export async function fulfillPartnerBrandingRequest(
  requestId: string,
  resourceId: string,
  adminId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Database not configured" }

  const { error } = await supabase
    .from("partner_branding_requests")
    .update({
      status: "FULFILLED",
      resource_id: resourceId,
      updated_at: now(),
    })
    .eq("id", requestId)

  if (error) return { ok: false, error: "Failed to fulfill request" }

  const ctx: AuditContext = { actorType: "ADMIN", actorId: adminId }
  await recordAudit(ctx, {
    action: AUDIT_ACTIONS.PARTNER_BRANDING_REQUEST_FULFILLED,
    entityType: AUDIT_ENTITIES.PARTNER_BRANDING_REQUEST,
    entityId: requestId,
    metadata: { resourceId },
  })

  return { ok: true }
}

export async function listAllBrandingRequests(): Promise<Record<string, unknown>[]> {
  if (!isSupabaseConfigured()) return []
  const { data, error } = await supabase
    .from("partner_branding_requests")
    .select("*, partners ( id, business_name, display_name )")
    .order("created_at", { ascending: false })
  if (error || !data) return []
  return data as Record<string, unknown>[]
}

/* ───────────────────────────  Customer assignments  ─────────────────────────── */

export interface AssignmentInput {
  partnerId: string
  businessId: string
  relationshipType: "REFERRED" | "SOLD" | "IMPLEMENTATION" | "SUPPORT" | "ACCOUNT_MANAGER"
  accessLevel: AccessLevel
  assignedBy: string
  startsAt?: string | null
  expiresAt?: string | null
  notes?: string
}

export async function createPartnerCustomerAssignment(
  input: AssignmentInput
): Promise<{ ok: boolean; error?: string; assignment?: Record<string, unknown> }> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Database not configured" }

  const { data, error } = await supabase
    .from("partner_customer_assignments")
    .insert({
      partner_id: input.partnerId,
      business_id: input.businessId,
      relationship_type: input.relationshipType,
      access_level: input.accessLevel,
      assigned_by: input.assignedBy,
      starts_at: input.startsAt ?? null,
      expires_at: input.expiresAt ?? null,
      notes: input.notes ?? null,
      created_at: now(),
      updated_at: now(),
    })
    .select()
    .single()

  if (error || !data) return { ok: false, error: "Failed to create assignment" }

  const ctx: AuditContext = { actorType: "ADMIN", actorId: input.assignedBy }
  await recordAudit(ctx, {
    action: AUDIT_ACTIONS.PARTNER_CUSTOMER_ASSIGNED,
    entityType: AUDIT_ENTITIES.PARTNER_CUSTOMER_ASSIGNMENT,
    entityId: data.id as string,
    metadata: {
      partnerId: input.partnerId,
      businessId: input.businessId,
      relationshipType: input.relationshipType,
      accessLevel: input.accessLevel,
    },
  })

  return { ok: true, assignment: data }
}

export async function revokePartnerCustomerAssignment(
  assignmentId: string,
  revokedBy: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Database not configured" }

  const { data: current, error } = await supabase
    .from("partner_customer_assignments")
    .select("*")
    .eq("id", assignmentId)
    .single()

  if (error || !current) return { ok: false, error: "Assignment not found" }

  await supabase
    .from("partner_customer_assignments")
    .update({ status: "REVOKED", revoked_at: now(), revoked_by: revokedBy, updated_at: now() })
    .eq("id", assignmentId)

  const ctx: AuditContext = { actorType: "ADMIN", actorId: revokedBy }
  await recordAudit(ctx, {
    action: AUDIT_ACTIONS.PARTNER_CUSTOMER_ASSIGNMENT_REVOKED,
    entityType: AUDIT_ENTITIES.PARTNER_CUSTOMER_ASSIGNMENT,
    entityId: assignmentId,
    metadata: {
      partnerId: current.partner_id,
      businessId: current.business_id,
      relationshipType: current.relationship_type,
    },
  })

  return { ok: true }
}

export async function setPartnerCustomerAssignmentStatus(
  assignmentId: string,
  status: "ACTIVE" | "SUSPENDED",
  changedBy: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Database not configured" }

  const { data: current, error } = await supabase
    .from("partner_customer_assignments")
    .select("*")
    .eq("id", assignmentId)
    .single()
  if (error || !current) return { ok: false, error: "Assignment not found" }

  const { error: updateError } = await supabase
    .from("partner_customer_assignments")
    .update({
      status,
      revoked_at: status === "SUSPENDED" ? null : current.revoked_at ?? null,
      revoked_by: status === "SUSPENDED" ? null : current.revoked_by ?? null,
      updated_at: now(),
    })
    .eq("id", assignmentId)
  if (updateError) return { ok: false, error: "Failed to update assignment status" }

  await recordAudit({ actorType: "ADMIN", actorId: changedBy }, {
    action: AUDIT_ACTIONS.PARTNER_CUSTOMER_ASSIGNMENT_UPDATED,
    entityType: AUDIT_ENTITIES.PARTNER_CUSTOMER_ASSIGNMENT,
    entityId: assignmentId,
    metadata: { partnerId: current.partner_id, businessId: current.business_id, status },
  })
  return { ok: true }
}

export async function movePartnerCustomerAssignment(
  assignmentId: string,
  targetPartnerId: string | null,
  movedBy: string,
  notes?: string
): Promise<{ ok: boolean; error?: string; assignment?: Record<string, unknown> | null }> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Database not configured" }

  const { data: current, error } = await supabase
    .from("partner_customer_assignments")
    .select("*")
    .eq("id", assignmentId)
    .single()
  if (error || !current) return { ok: false, error: "Assignment not found" }
  if (current.status !== "ACTIVE") return { ok: false, error: "Only an active assignment can be moved" }
  if (targetPartnerId && targetPartnerId === current.partner_id) return { ok: false, error: "Choose a different partner" }

  if (targetPartnerId) {
    const { data: partner } = await supabase.from("partners").select("id, status").eq("id", targetPartnerId).maybeSingle()
    if (!partner || partner.status !== "ACTIVE") return { ok: false, error: "The target partner is not active" }
  }

  const { error: revokeError } = await supabase
    .from("partner_customer_assignments")
    .update({ status: "REVOKED", revoked_at: now(), revoked_by: movedBy, updated_at: now() })
    .eq("id", assignmentId)
  if (revokeError) return { ok: false, error: "The current assignment could not be closed" }

  let replacement: Record<string, unknown> | null = null
  if (targetPartnerId) {
    const { data, error: insertError } = await supabase
      .from("partner_customer_assignments")
      .insert({
        partner_id: targetPartnerId,
        business_id: current.business_id,
        relationship_type: current.relationship_type,
        access_level: current.access_level,
        status: "ACTIVE",
        assigned_by: movedBy,
        assigned_at: now(),
        starts_at: null,
        expires_at: null,
        notes: notes || `Moved from partner assignment ${assignmentId}`,
        created_at: now(),
        updated_at: now(),
      })
      .select()
      .single()
    if (insertError || !data) return { ok: false, error: "The replacement assignment could not be created" }
    replacement = data as Record<string, unknown>
  }

  await recordAudit({ actorType: "ADMIN", actorId: movedBy }, {
    action: AUDIT_ACTIONS.PARTNER_CUSTOMER_ASSIGNMENT_MOVED,
    entityType: AUDIT_ENTITIES.PARTNER_CUSTOMER_ASSIGNMENT,
    entityId: assignmentId,
    metadata: { fromPartnerId: current.partner_id, toPartnerId: targetPartnerId, businessId: current.business_id, notes: notes || null },
  })
  return { ok: true, assignment: replacement }
}

export async function listPartnerCustomerAssignments(
  partnerId: string
): Promise<Record<string, unknown>[]> {
  if (!isSupabaseConfigured()) return []
  const { data, error } = await supabase
    .from("partner_customer_assignments")
    .select("*, businesses(*)")
    .eq("partner_id", partnerId)
    .order("created_at", { ascending: false })
  if (error || !data) return []
  return data as Record<string, unknown>[]
}

/* ───────────────────────────  Activity feed  ─────────────────────────── */

export async function getPartnerActivity(partnerId: string, limit = 50): Promise<Record<string, unknown>[]> {
  if (!isSupabaseConfigured()) return []
  const { data, error } = await supabase
    .from("audit_logs")
    .select("*")
    .or(`entity_id.eq.${partnerId},metadata->>partnerId.eq.${partnerId}`)
    .order("created_at", { ascending: false })
    .limit(limit)
  if (error || !data) return []
  return data as Record<string, unknown>[]
}
