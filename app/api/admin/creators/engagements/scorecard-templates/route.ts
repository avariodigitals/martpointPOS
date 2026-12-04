import { NextResponse } from "next/server"
import { z } from "zod"
import { authorizeAdmin } from "@/lib/admin-auth"
import { auditContextFromSession, recordAudit } from "@/lib/audit"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"
const metric = z.object({ key: z.string().regex(/^[a-z][a-z0-9_]{1,50}$/), label: z.string().trim().min(2).max(100), weight: z.number().int().min(1).max(100), requires_reach: z.boolean().default(false) })
export async function GET() {
  const { denied } = await authorizeAdmin("creator.engagement.manage")
  if (denied) return denied
  const { data, error } = await supabase.from("creator_engagement_scorecard_templates").select("*").order("created_at", { ascending: false })
  if (error) return NextResponse.json({ error: "Could not load scorecard templates." }, { status: 503 })
  return NextResponse.json({ templates: data || [] })
}
export async function POST(request: Request) {
  const { session, denied } = await authorizeAdmin("creator.settings.manage")
  if (denied) return denied
  const parsed = z.object({ templateKey: z.string().regex(/^[A-Z][A-Z0-9_]{1,40}$/), name: z.string().trim().min(2).max(120), engagementTypeId: z.string().uuid().nullable().optional(), metrics: z.array(metric).min(2).max(20) }).safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid scorecard template." }, { status: 400 })
  if (parsed.data.metrics.reduce((sum, item) => sum + item.weight, 0) !== 100 || new Set(parsed.data.metrics.map((m) => m.key)).size !== parsed.data.metrics.length) return NextResponse.json({ error: "Metric weights must total 100 and metric keys must be unique." }, { status: 400 })
  const { data: programme } = await supabase.from("creator_engagement_programmes").select("id").eq("programme_key", "MARTPOINT_CEP").single()
  if (!programme) return NextResponse.json({ error: "Programme not found." }, { status: 503 })
  const { data: last } = await supabase.from("creator_engagement_scorecard_templates").select("version").eq("programme_id", programme.id).eq("template_key", parsed.data.templateKey).order("version", { ascending: false }).limit(1).maybeSingle()
  const { data, error } = await supabase.from("creator_engagement_scorecard_templates").insert({ programme_id: programme.id, engagement_type_id: parsed.data.engagementTypeId || null, template_key: parsed.data.templateKey, name: parsed.data.name, version: Number(last?.version || 0) + 1, metrics: parsed.data.metrics, status: "DRAFT", created_by: session.userId }).select().single()
  if (error || !data) return NextResponse.json({ error: "Could not create immutable scorecard template version." }, { status: 409 })
  await recordAudit(auditContextFromSession(session, request), { action: "CREATOR_ENGAGEMENT_SCORECARD_TEMPLATE_CREATED", entityType: "creator_engagement_scorecard_template", entityId: data.id, metadata: { key: data.template_key, version: data.version } })
  return NextResponse.json({ template: data }, { status: 201 })
}
