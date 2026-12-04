import { NextResponse } from "next/server"
import { z } from "zod"
import { authorizeAdmin } from "@/lib/admin-auth"
import { auditContextFromSession, recordAudit } from "@/lib/audit"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"
const schema = z.object({ metricKey: z.string().regex(/^[a-z][a-z0-9_]{1,60}$/), metricName: z.string().trim().min(2).max(160), engagementTypeId: z.string().uuid().nullable().optional(), definition: z.object({ period: z.string().trim().min(1).max(80), dataSource: z.string().trim().min(2).max(300), formula: z.string().max(1000).optional(), verificationRequired: z.boolean().default(true), unit: z.string().max(50).optional() }), paymentAffecting: z.boolean().default(false), renewalAffecting: z.boolean().default(false) })
export async function GET() {
  const { denied } = await authorizeAdmin("creator.engagement.manage"); if (denied) return denied
  const { data: programme } = await supabase.from("creator_engagement_programmes").select("id").eq("programme_key", "MARTPOINT_CEP").maybeSingle()
  if (!programme) return NextResponse.json({ kpis: [] })
  const { data, error } = await supabase.from("creator_engagement_kpis").select("*").eq("programme_id", programme.id).order("metric_name")
  if (error) return NextResponse.json({ error: "Could not load KPI definitions." }, { status: 503 })
  return NextResponse.json({ kpis: data || [] })
}
export async function POST(request: Request) {
  const { session, denied } = await authorizeAdmin("creator.settings.manage"); if (denied) return denied
  const parsed = schema.safeParse(await request.json().catch(() => null)); if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid KPI definition." }, { status: 400 })
  const { data: programme } = await supabase.from("creator_engagement_programmes").select("id").eq("programme_key", "MARTPOINT_CEP").maybeSingle()
  if (!programme) return NextResponse.json({ error: "Programme is unavailable." }, { status: 503 })
  const { data, error } = await supabase.from("creator_engagement_kpis").insert({ programme_id: programme.id, engagement_type_id: parsed.data.engagementTypeId || null, metric_key: parsed.data.metricKey, metric_name: parsed.data.metricName, definition: parsed.data.definition, payment_affecting: parsed.data.paymentAffecting, renewal_affecting: parsed.data.renewalAffecting }).select().single()
  if (error || !data) return NextResponse.json({ error: "Could not add KPI. Metric keys must be unique within type." }, { status: 409 })
  await recordAudit(auditContextFromSession(session, request), { action: "CREATOR_ENGAGEMENT_KPI_CREATED", entityType: "creator_engagement_kpi", entityId: data.id, metadata: { metricKey: data.metric_key, paymentAffecting: data.payment_affecting } })
  return NextResponse.json({ kpi: data }, { status: 201 })
}

export async function PATCH(request: Request) {
  const { session, denied } = await authorizeAdmin("creator.settings.manage"); if (denied) return denied
  const parsed = z.object({ id: z.string().uuid(), isActive: z.boolean() }).safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: "KPI ID and active state are required." }, { status: 400 })
  const { data, error } = await supabase.from("creator_engagement_kpis").update({ is_active: parsed.data.isActive }).eq("id", parsed.data.id).select("id").maybeSingle()
  if (error || !data) return NextResponse.json({ error: "KPI definition not found or could not be updated." }, { status: 409 })
  await recordAudit(auditContextFromSession(session, request), { action: parsed.data.isActive ? "CREATOR_ENGAGEMENT_KPI_ACTIVATED" : "CREATOR_ENGAGEMENT_KPI_RETIRED", entityType: "creator_engagement_kpi", entityId: data.id, metadata: { isActive: parsed.data.isActive } })
  return NextResponse.json({ success: true })
}
