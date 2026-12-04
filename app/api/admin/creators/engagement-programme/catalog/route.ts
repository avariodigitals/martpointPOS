import { NextResponse } from "next/server"
import { z } from "zod"
import { authorizeAdmin } from "@/lib/admin-auth"
import { auditContextFromSession, recordAudit } from "@/lib/audit"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"
const typeSchema = z.object({ kind: z.literal("type"), key: z.string().regex(/^[A-Z][A-Z0-9_]{1,50}$/), name: z.string().trim().min(2).max(120), description: z.string().max(2000).default(""), industries: z.array(z.string().trim().min(1).max(100)).max(50).default([]), regions: z.array(z.string().trim().min(1).max(100)).max(50).default([]), languages: z.array(z.string().trim().min(1).max(60)).max(30).default([]), audiences: z.array(z.string().trim().min(1).max(100)).max(50).default([]), objectives: z.array(z.string().trim().min(1).max(200)).max(50).default([]) })
const tierSchema = z.object({ kind: z.literal("tier"), key: z.string().regex(/^[A-Z][A-Z0-9_]{1,50}$/), name: z.string().trim().min(2).max(120), description: z.string().max(2000).default(""), monthlyMinMinor: z.number().int().min(0).nullable(), monthlyMaxMinor: z.number().int().min(0).nullable(), defaultDeliverables: z.array(z.record(z.string(), z.unknown())).max(50).default([]) }).refine((v) => v.monthlyMinMinor == null || v.monthlyMaxMinor == null || v.monthlyMaxMinor >= v.monthlyMinMinor, { message: "Tier budget maximum must be at least the minimum." })
export async function POST(request: Request) {
  const { session, denied } = await authorizeAdmin("creator.settings.manage"); if (denied) return denied
  const body = await request.json().catch(() => null)
  const type = typeSchema.safeParse(body)
  const tier = tierSchema.safeParse(body)
  if (!type.success && !tier.success) return NextResponse.json({ error: type.error?.issues[0]?.message || tier.error?.issues[0]?.message || "Invalid catalogue entry." }, { status: 400 })
  const { data: programme } = await supabase.from("creator_engagement_programmes").select("id").eq("programme_key", "MARTPOINT_CEP").maybeSingle()
  if (!programme) return NextResponse.json({ error: "Programme unavailable." }, { status: 503 })
  const result = type.success
    ? await supabase.from("creator_engagement_types").insert({ programme_id: programme.id, type_key: type.data.key, name: type.data.name, description: type.data.description, industries: type.data.industries, regions: type.data.regions, languages: type.data.languages, audiences: type.data.audiences, objectives: type.data.objectives }).select().single()
    : await supabase.from("creator_engagement_tiers").insert({ programme_id: programme.id, tier_key: tier.data!.key, name: tier.data!.name, description: tier.data!.description, monthly_min_minor: tier.data!.monthlyMinMinor, monthly_max_minor: tier.data!.monthlyMaxMinor, default_deliverables: tier.data!.defaultDeliverables }).select().single()
  const { data, error } = result
  if (error || !data) return NextResponse.json({ error: "Could not create catalogue item. Keys must be unique." }, { status: 409 })
  const key = type.success ? type.data.key : tier.data!.key
  await recordAudit(auditContextFromSession(session, request), { action: type.success ? "CREATOR_ENGAGEMENT_TYPE_CREATED" : "CREATOR_ENGAGEMENT_TIER_CREATED", entityType: type.success ? "creator_engagement_type" : "creator_engagement_tier", entityId: data.id, metadata: { key } })
  return NextResponse.json({ item: data }, { status: 201 })
}

export async function PATCH(request: Request) {
  const { session, denied } = await authorizeAdmin("creator.settings.manage"); if (denied) return denied
  const parsed = z.object({ kind: z.enum(["type", "tier"]), id: z.string().uuid(), isActive: z.boolean(), name: z.string().trim().min(2).max(120).optional(), description: z.string().max(2000).optional(), monthlyMinMinor: z.number().int().min(0).nullable().optional(), monthlyMaxMinor: z.number().int().min(0).nullable().optional(), defaultDeliverables: z.array(z.record(z.string(), z.unknown())).max(50).optional() }).safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid catalogue update." }, { status: 400 })
  const table = parsed.data.kind === "type" ? "creator_engagement_types" : "creator_engagement_tiers"
  const patch: Record<string, unknown> = { is_active: parsed.data.isActive, updated_at: new Date().toISOString() }
  if (parsed.data.name) patch.name = parsed.data.name
  if (parsed.data.description != null) patch.description = parsed.data.description
  if (parsed.data.kind === "tier") {
    if (parsed.data.monthlyMinMinor !== undefined) patch.monthly_min_minor = parsed.data.monthlyMinMinor
    if (parsed.data.monthlyMaxMinor !== undefined) patch.monthly_max_minor = parsed.data.monthlyMaxMinor
    if (parsed.data.defaultDeliverables) patch.default_deliverables = parsed.data.defaultDeliverables
    const min = parsed.data.monthlyMinMinor, max = parsed.data.monthlyMaxMinor
    if (min != null && max != null && max < min) return NextResponse.json({ error: "Tier budget maximum must be at least the minimum." }, { status: 400 })
  }
  const { data, error } = await supabase.from(table).update(patch).eq("id", parsed.data.id).eq("programme_id", (await supabase.from("creator_engagement_programmes").select("id").eq("programme_key", "MARTPOINT_CEP").single()).data?.id).select("id").maybeSingle()
  if (error || !data) return NextResponse.json({ error: "Catalogue item not found or could not be updated." }, { status: 409 })
  await recordAudit(auditContextFromSession(session, request), { action: "CREATOR_ENGAGEMENT_CATALOGUE_UPDATED", entityType: table, entityId: parsed.data.id, metadata: { isActive: parsed.data.isActive } })
  return NextResponse.json({ success: true })
}
