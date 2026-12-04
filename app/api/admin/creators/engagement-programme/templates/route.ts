import { NextResponse } from "next/server"
import { z } from "zod"
import { authorizeAdmin } from "@/lib/admin-auth"
import { auditContextFromSession, recordAudit } from "@/lib/audit"
import { isSupabaseConfigured, supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"

const REQUIRED_CLAUSES = ["independent_relationship", "confidentiality", "intellectual_property", "advertising_compliance", "data_protection", "termination_dispute"]
const SCHEDULE_KEYS = ["A", "B", "C", "D", "E", "F"]
const templateContentSchema = z.object({
  clauses: z.array(z.object({ key: z.string().trim().min(2).max(80), title: z.string().trim().min(3).max(150), body: z.string().trim().min(80).max(12000) })).min(6).max(30),
  schedules: z.record(z.string(), z.string().trim().min(3).max(300)),
})

export async function GET() {
  const { denied } = await authorizeAdmin("creator.engagement.manage")
  if (denied) return denied
  if (!isSupabaseConfigured()) return NextResponse.json({ error: "Supabase is not configured" }, { status: 503 })
  const { data: programme } = await supabase.from("creator_engagement_programmes").select("id,default_agreement_template_key").eq("programme_key", "MARTPOINT_CEP").maybeSingle()
  if (!programme) return NextResponse.json({ error: "Programme not found" }, { status: 503 })
  const { data, error } = await supabase.from("creator_engagement_templates").select("id,template_key,name,version,status,content,required_variables,approved_by,approved_at,created_by,created_at").eq("programme_id", programme.id).order("version", { ascending: false })
  if (error) return NextResponse.json({ error: "Could not load agreement templates" }, { status: 503 })
  return NextResponse.json({ defaultTemplateKey: programme.default_agreement_template_key, templates: data || [] })
}

export async function POST(request: Request) {
  const { session, denied } = await authorizeAdmin("creator.engagement.manage")
  if (denied) return denied
  const parsed = z.object({ name: z.string().trim().min(5).max(150), content: templateContentSchema }).safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid template" }, { status: 400 })
  const clauseKeys = new Set(parsed.data.content.clauses.map((item) => item.key))
  const missingClause = REQUIRED_CLAUSES.find((key) => !clauseKeys.has(key))
  const missingSchedule = SCHEDULE_KEYS.find((key) => !parsed.data.content.schedules[key])
  if (missingClause || missingSchedule) return NextResponse.json({ error: missingClause ? `Agreement is missing required clause: ${missingClause}` : `Agreement is missing Schedule ${missingSchedule}.` }, { status: 400 })
  const { data: programme } = await supabase.from("creator_engagement_programmes").select("id,default_agreement_template_key").eq("programme_key", "MARTPOINT_CEP").maybeSingle()
  if (!programme) return NextResponse.json({ error: "Programme not found" }, { status: 503 })
  const { data: latest } = await supabase.from("creator_engagement_templates").select("version").eq("programme_id", programme.id).eq("template_key", "CEP_STANDARD").order("version", { ascending: false }).limit(1).maybeSingle()
  const version = Number(latest?.version || 0) + 1
  const requiredVariables = ["martpoint_legal_entity", "creator_legal_name", "creator_email", "engagement_title", "start_date", "end_date", "proposal_revision", "schedule_a", "schedule_b", "schedule_c", "schedule_d", "schedule_e", "schedule_f"]
  const { data: created, error } = await supabase.from("creator_engagement_templates").insert({
    programme_id: programme.id, template_key: "CEP_STANDARD", name: parsed.data.name, version,
    status: "DRAFT", content: parsed.data.content, required_variables: requiredVariables, created_by: session.userId,
  }).select("id,template_key,name,version,status,created_at").single()
  if (error || !created) return NextResponse.json({ error: "Could not create template version" }, { status: 500 })
  await recordAudit(auditContextFromSession(session, request), { action: "CREATOR_ENGAGEMENT_TEMPLATE_VERSION_CREATED", entityType: "creator_engagement_template", entityId: created.id, metadata: { version } })
  return NextResponse.json({ success: true, template: created }, { status: 201 })
}
