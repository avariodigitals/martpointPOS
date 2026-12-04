import { NextResponse } from "next/server"
import { z } from "zod"
import { authorizeAdmin } from "@/lib/admin-auth"
import { auditContextFromSession, recordAudit } from "@/lib/audit"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, denied } = await authorizeAdmin("creator.engagement.review"); if (denied) return denied
  const { id } = await params
  const parsed = z.object({ decision: z.enum(["VERIFIED", "DISPUTED"]), reason: z.string().trim().min(5).max(2000) }).safeParse(await request.json().catch(() => null)); if (!parsed.success) return NextResponse.json({ error: "Decision and rationale are required." }, { status: 400 })
  const { data: report } = await supabase.from("creator_engagement_metric_reports").select("evidence").eq("id", id).eq("verification_status", "SELF_REPORTED").maybeSingle()
  if (!report) return NextResponse.json({ error: "Self-reported metric not found or already reviewed." }, { status: 409 })
  const { data, error } = await supabase.from("creator_engagement_metric_reports").update({ verification_status: parsed.data.decision, reviewed_by: session.userId, reviewed_at: new Date().toISOString(), evidence: { items: Array.isArray(report.evidence) ? report.evidence : [], review_reason: parsed.data.reason } }).eq("id", id).eq("verification_status", "SELF_REPORTED").select("id,engagement_id,verification_status").maybeSingle()
  if (error || !data) return NextResponse.json({ error: "Self-reported metric not found or already reviewed." }, { status: 409 })
  await recordAudit(auditContextFromSession(session, request), { action: `CREATOR_ENGAGEMENT_METRIC_${parsed.data.decision}`, entityType: "creator_engagement_metric_report", entityId: id, metadata: { engagementId: data.engagement_id, reason: parsed.data.reason } })
  return NextResponse.json({ success: true, report: data })
}
