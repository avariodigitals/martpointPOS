import { NextResponse } from "next/server"
import { z } from "zod"
import { authorizeAdmin } from "@/lib/admin-auth"
import { auditContextFromSession, recordAudit } from "@/lib/audit"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"
const schema = z.object({ kpiId: z.string().uuid(), periodStart: z.string().date(), periodEnd: z.string().date(), targetValue: z.number().finite().nullable(), actualValue: z.number().finite().nullable(), evidence: z.array(z.object({ label: z.string().trim().min(1).max(120), url: z.string().url().max(2000).refine((value) => new URL(value).protocol === "https:", "Evidence URLs must use HTTPS.") })).max(30) }).refine((v) => v.periodEnd >= v.periodStart, { message: "Reporting period is invalid." })
export async function GET(_: Request, { params }: { params: Promise<{ engagementId: string }> }) {
  const { denied } = await authorizeAdmin("creator.engagement.manage"); if (denied) return denied
  const { engagementId } = await params
  const [{ data: reports, error }, { data: kpis }] = await Promise.all([
    supabase.from("creator_engagement_metric_reports").select("*,creator_engagement_kpis(metric_key,metric_name,definition,payment_affecting,renewal_affecting)").eq("engagement_id", engagementId).order("period_start", { ascending: false }),
    supabase.from("creator_engagement_kpis").select("*").eq("is_active", true).order("metric_name"),
  ])
  if (error) return NextResponse.json({ error: "Metric reports unavailable." }, { status: 503 })
  return NextResponse.json({ reports: reports || [], kpis: kpis || [] })
}
export async function POST(request: Request, { params }: { params: Promise<{ engagementId: string }> }) {
  const { session, denied } = await authorizeAdmin("creator.engagement.review"); if (denied) return denied
  const { engagementId } = await params
  const parsed = schema.safeParse(await request.json().catch(() => null)); if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid metric report." }, { status: 400 })
  const { data: engagement } = await supabase.from("creator_engagements").select("id,programme_id").eq("id", engagementId).maybeSingle()
  const { data: kpi } = await supabase.from("creator_engagement_kpis").select("id,programme_id,is_active,definition").eq("id", parsed.data.kpiId).maybeSingle()
  if (!engagement || !kpi || !kpi.is_active || kpi.programme_id !== engagement.programme_id) return NextResponse.json({ error: "KPI does not apply to this engagement." }, { status: 400 })
  const definition = (kpi.definition || {}) as { verificationRequired?: boolean }
  if (definition.verificationRequired && parsed.data.evidence.length === 0) return NextResponse.json({ error: "This KPI requires at least one evidence link." }, { status: 400 })
  const { data, error } = await supabase.from("creator_engagement_metric_reports").insert({ engagement_id: engagementId, kpi_id: kpi.id, period_start: parsed.data.periodStart, period_end: parsed.data.periodEnd, target_value: parsed.data.targetValue, actual_value: parsed.data.actualValue, evidence: parsed.data.evidence, verification_status: "SELF_REPORTED" }).select().single()
  if (error || !data) return NextResponse.json({ error: "Could not save metric report for this period." }, { status: 409 })
  await recordAudit(auditContextFromSession(session, request), { action: "CREATOR_ENGAGEMENT_METRIC_REPORTED", entityType: "creator_engagement_metric_report", entityId: data.id, metadata: { engagementId, kpiId: kpi.id, verificationStatus: data.verification_status } })
  return NextResponse.json({ report: data }, { status: 201 })
}
