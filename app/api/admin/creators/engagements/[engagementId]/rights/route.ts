import { NextResponse } from "next/server"
import { z } from "zod"
import { authorizeAdmin } from "@/lib/admin-auth"
import { auditContextFromSession, recordAudit } from "@/lib/audit"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"
const schema = z.object({ deliverableId: z.string().uuid().nullable().optional(), rightsOwner: z.string().trim().min(2).max(200), licenceType: z.string().trim().min(2).max(120), platforms: z.array(z.string().trim().min(1).max(80)).max(30), organicAllowed: z.boolean(), paidAdsAllowed: z.boolean(), startsOn: z.string().date(), expiresOn: z.string().date().nullable().optional(), territory: z.string().trim().min(2).max(120), editingAllowed: z.boolean(), rawFootageAllowed: z.boolean(), creatorAdsAuthorised: z.boolean(), feeMinor: z.number().int().min(0).default(0) }).refine((v) => !v.expiresOn || v.expiresOn >= v.startsOn, { message: "Rights end date must follow start date." })
export async function GET(_: Request, { params }: { params: Promise<{ engagementId: string }> }) {
  const { denied } = await authorizeAdmin("creator.engagement.manage"); if (denied) return denied
  const { engagementId } = await params
  const { data, error } = await supabase.from("creator_content_usage_rights").select("*").eq("engagement_id", engagementId).order("created_at", { ascending: false })
  if (error) return NextResponse.json({ error: "Rights register is unavailable." }, { status: 503 })
  return NextResponse.json({ rights: data || [] })
}
export async function POST(request: Request, { params }: { params: Promise<{ engagementId: string }> }) {
  const { session, denied } = await authorizeAdmin("creator.engagement.manage"); if (denied) return denied
  const { engagementId } = await params
  const parsed = schema.safeParse(await request.json().catch(() => null)); if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid rights terms." }, { status: 400 })
  const { data: agreement } = await supabase.from("creator_engagement_agreements").select("id,status,current_version").eq("engagement_id", engagementId).eq("status", "EXECUTED").maybeSingle()
  if (!agreement) return NextResponse.json({ error: "An executed agreement is required." }, { status: 409 })
  const deliverableId = parsed.data.deliverableId || null
  if (deliverableId) { const { data: deliverable } = await supabase.from("creator_engagement_deliverables").select("id").eq("id", deliverableId).eq("engagement_id", engagementId).maybeSingle(); if (!deliverable) return NextResponse.json({ error: "Deliverable does not belong to this engagement." }, { status: 400 }) }
  const { data: version } = await supabase.from("creator_engagement_agreement_versions").select("id").eq("agreement_id", agreement.id).eq("version", agreement.current_version).maybeSingle()
  const { data, error } = await supabase.from("creator_content_usage_rights").insert({ engagement_id: engagementId, deliverable_id: deliverableId, supporting_agreement_version_id: version?.id || null, rights_owner: parsed.data.rightsOwner, licence_type: parsed.data.licenceType, platforms: parsed.data.platforms, organic_allowed: parsed.data.organicAllowed, paid_ads_allowed: parsed.data.paidAdsAllowed, starts_on: parsed.data.startsOn, expires_on: parsed.data.expiresOn || null, territory: parsed.data.territory, editing_allowed: parsed.data.editingAllowed, raw_footage_allowed: parsed.data.rawFootageAllowed, creator_ads_authorised: parsed.data.creatorAdsAuthorised, fee_minor: parsed.data.feeMinor }).select().single()
  if (error || !data) return NextResponse.json({ error: "Could not register content rights." }, { status: 409 })
  await recordAudit(auditContextFromSession(session, request), { action: "CREATOR_CONTENT_RIGHTS_REGISTERED", entityType: "creator_content_usage_rights", entityId: data.id, metadata: { engagementId, expiresOn: data.expires_on, licenceType: data.licence_type } })
  return NextResponse.json({ right: data }, { status: 201 })
}
