import { NextResponse } from "next/server"
import { authorizeAdmin } from "@/lib/admin-auth"
import { auditContextFromSession, recordAudit } from "@/lib/audit"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, denied } = await authorizeAdmin("creator.engagement.approve")
  if (denied) return denied
  const { id } = await params
  const { data: template } = await supabase.from("creator_engagement_scorecard_templates").select("id,status,created_by,metrics").eq("id", id).maybeSingle()
  if (!template || template.status !== "DRAFT") return NextResponse.json({ error: "Draft scorecard template not found." }, { status: 404 })
  if (template.created_by === session.userId) return NextResponse.json({ error: "A different administrator must approve this template." }, { status: 403 })
  if (!Array.isArray(template.metrics) || template.metrics.reduce((s: number, m: { weight?: number }) => s + Number(m.weight || 0), 0) !== 100) return NextResponse.json({ error: "Template weights must total 100." }, { status: 409 })
  const { data, error } = await supabase.from("creator_engagement_scorecard_templates").update({ status: "APPROVED", approved_by: session.userId, approved_at: new Date().toISOString() }).eq("id", id).eq("status", "DRAFT").select("id").maybeSingle()
  if (error || !data) return NextResponse.json({ error: "Template changed before approval." }, { status: 409 })
  await recordAudit(auditContextFromSession(session, request), { action: "CREATOR_ENGAGEMENT_SCORECARD_TEMPLATE_APPROVED", entityType: "creator_engagement_scorecard_template", entityId: id, metadata: {} })
  return NextResponse.json({ success: true })
}
