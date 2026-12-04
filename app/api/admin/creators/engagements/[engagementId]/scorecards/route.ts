import { NextResponse } from "next/server"
import { z } from "zod"
import { authorizeAdmin } from "@/lib/admin-auth"
import { auditContextFromSession, recordAudit } from "@/lib/audit"
import { supabase } from "@/lib/supabase"
import { calculateCreatorEngagementScore, selectCreatorEngagementScorecardTemplate } from "@/lib/creator-engagement-scorecard"
import { notifyCreatorEngagement } from "@/lib/creator-engagement-notifications"

export const dynamic = "force-dynamic"
const schema = z.object({ periodStart: z.string().date(), periodEnd: z.string().date(), scores: z.record(z.string(), z.number().min(0).max(100)), notes: z.string().max(4000).optional() }).refine((v) => v.periodEnd >= v.periodStart, { message: "Scorecard period is invalid." })

export async function GET(_: Request, { params }: { params: Promise<{ engagementId: string }> }) {
  const { denied } = await authorizeAdmin("creator.engagement.manage")
  if (denied) return denied
  const { engagementId } = await params
  const [{ data: scorecards, error }, { data: engagement }] = await Promise.all([
    supabase.from("creator_engagement_scorecards").select("*").eq("engagement_id", engagementId).order("period_start", { ascending: false }),
    supabase.from("creator_engagements").select("id,programme_id,invitation_id,creator_id,creator_engagement_invitations(title,engagement_type_id,creator_engagement_types(type_key))").eq("id", engagementId).maybeSingle(),
  ])
  if (error || !engagement) return NextResponse.json({ error: "Engagement or scorecards unavailable." }, { status: 404 })
  const invitation = Array.isArray(engagement.creator_engagement_invitations) ? engagement.creator_engagement_invitations[0] : engagement.creator_engagement_invitations
  const engagementTypeId = invitation?.engagement_type_id || null
  const engagementType = invitation?.creator_engagement_types && (Array.isArray(invitation.creator_engagement_types) ? invitation.creator_engagement_types[0] : invitation.creator_engagement_types)
  const { data: templates } = await supabase.from("creator_engagement_scorecard_templates").select("id,template_key,name,version,metrics,engagement_type_id,status").eq("programme_id", engagement.programme_id).eq("status", "APPROVED").order("version", { ascending: false })
  const applicable = selectCreatorEngagementScorecardTemplate(templates || [], engagementTypeId, engagementType?.type_key)
  return NextResponse.json({ scorecards: scorecards || [], templates: applicable ? [applicable] : [] })
}

export async function POST(request: Request, { params }: { params: Promise<{ engagementId: string }> }) {
  const { session, denied } = await authorizeAdmin("creator.engagement.review")
  if (denied) return denied
  const { engagementId } = await params
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid scorecard." }, { status: 400 })
  const [{ data: engagement }, { data: latest }] = await Promise.all([
    supabase.from("creator_engagements").select("id,programme_id,invitation_id,creator_id,creator_engagement_invitations(title,engagement_type_id,creator_engagement_types(type_key))").eq("id", engagementId).maybeSingle(),
    supabase.from("creator_engagement_scorecards").select("version").eq("engagement_id", engagementId).order("version", { ascending: false }).limit(1).maybeSingle(),
  ])
  if (!engagement) return NextResponse.json({ error: "Engagement not found." }, { status: 404 })
  const invitation = Array.isArray(engagement.creator_engagement_invitations) ? engagement.creator_engagement_invitations[0] : engagement.creator_engagement_invitations
  const engagementTypeId = invitation?.engagement_type_id || null
  const engagementType = invitation?.creator_engagement_types && (Array.isArray(invitation.creator_engagement_types) ? invitation.creator_engagement_types[0] : invitation.creator_engagement_types)
  const { data: templates } = await supabase.from("creator_engagement_scorecard_templates").select("id,template_key,name,version,metrics,engagement_type_id").eq("programme_id", engagement.programme_id).eq("status", "APPROVED").order("version", { ascending: false })
  const template = selectCreatorEngagementScorecardTemplate(templates || [], engagementTypeId, engagementType?.type_key)
  if (!template || !Array.isArray(template.metrics) || !template.metrics.length) return NextResponse.json({ error: "Approve a scorecard template that applies to this engagement first." }, { status: 409 })
  const metrics = template.metrics as { key: string; weight: number; requires_reach?: boolean }[]
  if (metrics.reduce((sum, metric) => sum + Number(metric.weight), 0) !== 100) return NextResponse.json({ error: "Approved scorecard weights must total 100." }, { status: 409 })
  const missing = metrics.filter((m) => parsed.data.scores[m.key] == null)
  if (missing.length) return NextResponse.json({ error: `Missing score: ${missing.map((m) => m.key).join(", ")}` }, { status: 400 })
  const calculated = calculateCreatorEngagementScore(metrics, parsed.data.scores)
  if (!calculated) return NextResponse.json({ error: "Scorecard metrics require explicit values between 0 and 100 and weights totaling 100." }, { status: 400 })
  const { score, classification } = calculated
  const version = Number(latest?.version || 0) + 1
  const { data, error } = await supabase.from("creator_engagement_scorecards").insert({ engagement_id: engagementId, version, period_start: parsed.data.periodStart, period_end: parsed.data.periodEnd, template: { templateId: template.id, key: template.template_key, version: template.version, metrics }, results: { scores: parsed.data.scores, notes: parsed.data.notes || "" }, score, classification, reviewed_by: session.userId, reviewed_at: new Date().toISOString() }).select().single()
  if (error || !data) return NextResponse.json({ error: "Could not save scorecard." }, { status: 409 })
  await recordAudit(auditContextFromSession(session, request), { action: "CREATOR_ENGAGEMENT_SCORECARD_RECORDED", entityType: "creator_engagement_scorecard", entityId: data.id, metadata: { engagementId, version, score, classification } })
  const title = invitation?.title || "Creator Engagement"
  await notifyCreatorEngagement({ eventKey: `cep:scorecard:${data.id}:available`, creatorId: engagement.creator_id, template: "creator_engagement_performance_report", title: "Performance report available", body: `A reviewed scorecard for ${title} is available for ${parsed.data.periodStart}–${parsed.data.periodEnd}.`, variables: { title, period: `${parsed.data.periodStart} to ${parsed.data.periodEnd}` } })
  return NextResponse.json({ scorecard: data }, { status: 201 })
}
