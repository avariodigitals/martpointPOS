import { NextResponse } from "next/server"
import { authorizeAdmin } from "@/lib/admin-auth"
import { auditContextFromSession, recordAudit } from "@/lib/audit"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, denied } = await authorizeAdmin("creator.engagement.template.approve")
  if (denied) return denied
  const { id } = await params
  const { data: template, error } = await supabase.from("creator_engagement_templates").select("id,status,created_by,content,required_variables").eq("id", id).maybeSingle()
  if (error || !template) return NextResponse.json({ error: "Template not found" }, { status: 404 })
  if (template.status !== "DRAFT" && template.status !== "PENDING_APPROVAL") return NextResponse.json({ error: "Only a draft template may be approved." }, { status: 409 })
  if (template.created_by === session.userId) return NextResponse.json({ error: "Template author cannot approve their own template." }, { status: 403 })
  const variables = new Set(Array.isArray(template.required_variables) ? template.required_variables : [])
  const missing = ["martpoint_legal_entity", "creator_legal_name", "creator_email", "engagement_title", "start_date", "end_date", "schedule_a", "schedule_b", "schedule_c", "schedule_d", "schedule_e", "schedule_f"].filter((value) => !variables.has(value))
  if (missing.length) return NextResponse.json({ error: `Template variables are incomplete: ${missing.join(", ")}` }, { status: 409 })
  const now = new Date().toISOString()
  const { data: updated, error: updateError } = await supabase.from("creator_engagement_templates").update({ status: "APPROVED", approved_by: session.userId, approved_at: now }).eq("id", id).eq("status", template.status).select("id").maybeSingle()
  if (updateError || !updated) return NextResponse.json({ error: "Template changed before approval." }, { status: 409 })
  await recordAudit(auditContextFromSession(session, request), { action: "CREATOR_ENGAGEMENT_TEMPLATE_APPROVED", entityType: "creator_engagement_template", entityId: id, metadata: { createdBy: template.created_by } })
  return NextResponse.json({ success: true })
}
