import { NextResponse } from "next/server"
import { z } from "zod"
import { authorizeCreator } from "@/lib/creator-auth"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"
const schema = z.object({ engagementId: z.string().uuid(), kpiId: z.string().uuid(), periodStart: z.string().date(), periodEnd: z.string().date(), actualValue: z.number().finite().nonnegative().nullable(), evidence: z.array(z.object({ label: z.string().trim().min(1).max(120), url: z.string().url().max(2000).refine((value) => new URL(value).protocol === "https:", "Evidence URLs must use HTTPS.") })).max(30) }).refine((v) => v.periodEnd >= v.periodStart, { message: "Reporting period is invalid." })

export async function GET() {
  const { creator, denied } = await authorizeCreator(); if (denied) return denied
  const { data: engagements, error: engagementError } = await supabase.from("creator_engagements").select("id,programme_id,status").eq("creator_id", creator.id)
  if (engagementError) return NextResponse.json({ error: "KPI reporting is unavailable." }, { status: 503 })
  const ids = (engagements || []).map((engagement) => engagement.id)
  const programmeIds = [...new Set((engagements || []).map((engagement) => engagement.programme_id))]
  if (!ids.length) return NextResponse.json({ reports: [], kpis: [] })
  const [{ data: reports, error }, { data: kpis }] = await Promise.all([
    supabase.from("creator_engagement_metric_reports").select("id,engagement_id,kpi_id,period_start,period_end,target_value,actual_value,evidence,verification_status,creator_engagement_kpis(metric_key,metric_name,definition)").in("engagement_id", ids).order("period_start", { ascending: false }),
    supabase.from("creator_engagement_kpis").select("id,programme_id,metric_key,metric_name,definition").in("programme_id", programmeIds).eq("is_active", true).order("metric_name"),
  ])
  if (error) return NextResponse.json({ error: "KPI reports are unavailable." }, { status: 503 })
  return NextResponse.json({ reports: reports || [], kpis: kpis || [] })
}

export async function POST(request: Request) {
  const { creator, denied } = await authorizeCreator(); if (denied) return denied
  const parsed = schema.safeParse(await request.json().catch(() => null)); if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid metric report." }, { status: 400 })
  const { data: engagement } = await supabase.from("creator_engagements").select("id,programme_id,status").eq("id", parsed.data.engagementId).eq("creator_id", creator.id).maybeSingle()
  if (!engagement || !["ACTIVE", "SCHEDULED", "COMPLETED", "TERMINATION_PENDING"].includes(engagement.status)) return NextResponse.json({ error: "Engagement not found." }, { status: 404 })
  const { data: kpi } = await supabase.from("creator_engagement_kpis").select("id,programme_id,is_active,definition").eq("id", parsed.data.kpiId).maybeSingle()
  if (!kpi || !kpi.is_active || kpi.programme_id !== engagement.programme_id) return NextResponse.json({ error: "KPI does not apply to this engagement." }, { status: 400 })
  const definition = (kpi.definition || {}) as { verificationRequired?: boolean }
  if (definition.verificationRequired && parsed.data.evidence.length === 0) return NextResponse.json({ error: "This KPI requires at least one evidence link." }, { status: 400 })
  const { data, error } = await supabase.from("creator_engagement_metric_reports").insert({ engagement_id: engagement.id, kpi_id: kpi.id, period_start: parsed.data.periodStart, period_end: parsed.data.periodEnd, actual_value: parsed.data.actualValue, evidence: parsed.data.evidence, verification_status: "SELF_REPORTED" }).select("id,period_start,period_end,actual_value,verification_status").single()
  if (error || !data) return NextResponse.json({ error: "Could not submit report." }, { status: 409 })
  return NextResponse.json({ report: data }, { status: 201 })
}
