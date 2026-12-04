import { NextResponse } from "next/server"
import { z } from "zod"
import { authorizeAdmin } from "@/lib/admin-auth"
import { auditContextFromSession, recordAudit } from "@/lib/audit"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("OPEN_RENEWAL_REVIEW"), report: z.record(z.string(), z.unknown()).default({}) }),
  z.object({ action: z.literal("RECOMMEND_RENEWAL"), renewalId: z.string().uuid(), recommendation: z.string().trim().min(5).max(3000) }),
  z.object({ action: z.literal("DECIDE_RENEWAL"), renewalId: z.string().uuid(), decision: z.enum(["APPROVED", "DECLINED"]), reason: z.string().trim().min(5).max(2000) }),
  z.object({ action: z.literal("NOTICE_TERMINATION"), grounds: z.enum(["CONVENIENCE", "MATERIAL_BREACH", "OTHER"]), reason: z.string().trim().min(10).max(3000), noticeDate: z.string().date(), effectiveDate: z.string().date(), cureUntil: z.string().date().nullable().optional(), completedWorkSettlementMinor: z.number().int().min(0).nullable().optional(), cancellationFeeMinor: z.number().int().min(0).nullable().optional() }).superRefine((v, ctx) => { if (v.effectiveDate < v.noticeDate) ctx.addIssue({ code: "custom", path: ["effectiveDate"], message: "Termination effective date must follow the notice date." }); if (v.cureUntil && (v.cureUntil < v.noticeDate || v.cureUntil > v.effectiveDate)) ctx.addIssue({ code: "custom", path: ["cureUntil"], message: "Cure period must fall between the notice and effective dates." }) }),
  z.object({ action: z.literal("DECIDE_TERMINATION"), terminationId: z.string().uuid(), decision: z.enum(["APPROVED", "DISPUTED"]), reason: z.string().trim().min(5).max(2000) }),
])

export async function GET(_: Request, { params }: { params: Promise<{ engagementId: string }> }) {
  const { denied } = await authorizeAdmin("creator.engagement.manage"); if (denied) return denied
  const { engagementId } = await params
  const [{ data: engagement }, { data: renewals }, { data: terminations }, { data: rights }, { data: deliverables }, { data: scorecards }, { data: schedules }, { data: metricReports }, { data: history }, { data: campaignLinks }] = await Promise.all([
    supabase.from("creator_engagements").select("id,creator_id,status,starts_on,ends_on").eq("id", engagementId).maybeSingle(),
    supabase.from("creator_engagement_renewals").select("*").eq("engagement_id", engagementId).order("created_at", { ascending: false }),
    supabase.from("creator_engagement_terminations").select("*").eq("engagement_id", engagementId).order("created_at", { ascending: false }),
    supabase.from("creator_content_usage_rights").select("id,licence_type,expires_on,status,platforms,organic_allowed,paid_ads_allowed").eq("engagement_id", engagementId).order("expires_on"),
    supabase.from("creator_engagement_deliverables").select("id,title,status,fee_minor,contract_deliverable_index,submission_due_at,publication_due_at,status_reason,status_evidence").eq("engagement_id", engagementId).order("contract_deliverable_index"),
    supabase.from("creator_engagement_scorecards").select("id,period_start,period_end,score,classification,results,agreed_at").eq("engagement_id", engagementId).order("period_start"),
    supabase.from("creator_engagement_payment_schedules").select("id,description,amount_minor,paid_amount_minor,status,due_on").eq("engagement_id", engagementId).neq("status", "CANCELLED"),
    supabase.from("creator_engagement_metric_reports").select("id,period_start,period_end,target_value,actual_value,verification_status,creator_engagement_kpis(metric_key,metric_name)").eq("engagement_id", engagementId).order("period_start"),
    supabase.from("creator_engagement_state_history").select("entity_type,from_status,to_status,reason,created_at").eq("entity_type", "ENGAGEMENT").eq("entity_id", engagementId).order("created_at", { ascending: false }).limit(100),
    supabase.from("creator_engagement_campaign_links").select("campaign_key,attribution_window_days,created_at,expires_at").eq("engagement_id", engagementId),
  ])
  if (!engagement) return NextResponse.json({ error: "Engagement not found." }, { status: 404 })
  const referralEvents = await Promise.all((campaignLinks || []).map((link) => {
    const since = new Date(Math.max(Date.parse(link.created_at), Date.now() - Number(link.attribution_window_days) * 86_400_000)).toISOString()
    let query = supabase.from("creator_referrals").select("event_type").eq("creator_id", engagement.creator_id).eq("utm_content", link.campaign_key).gte("created_at", since)
    if (link.expires_at) query = query.lte("created_at", link.expires_at)
    return query
  }))
  const attribution = { LEAD: 0, DEMO: 0, SIGNUP: 0, CUSTOMER: 0 }
  for (const response of referralEvents) for (const event of response.data || []) if (event.event_type in attribution) attribution[event.event_type as keyof typeof attribution]++
  const money = (rows: { amount_minor: number | string; paid_amount_minor: number | string; status: string }[], field: "amount_minor" | "paid_amount_minor", filter: (row: typeof rows[number]) => boolean = () => true) => rows.filter(filter).reduce((sum, row) => sum + BigInt(row[field] || 0), BigInt(0)).toString()
  const paymentRows = schedules || []
  const report = {
    generatedAt: new Date().toISOString(), engagement: { status: engagement.status, startsOn: engagement.starts_on, endsOn: engagement.ends_on },
    deliverables: { contracted: (deliverables || []).length, accepted: (deliverables || []).filter((d) => ["APPROVED", "SCHEDULED", "PUBLISHED", "DELIVERED", "VERIFIED", "COMPLETED"].includes(d.status)).length, completed: (deliverables || []).filter((d) => d.status === "COMPLETED").length, items: deliverables || [] },
    scorecards: scorecards || [], metrics: metricReports || [],
    finance: { contractedMinor: money(paymentRows, "amount_minor"), earnedMinor: money(paymentRows, "amount_minor", (row) => ["EARNED", "APPROVED", "PARTIALLY_PAID", "PAID", "RECONCILED"].includes(row.status)), paidMinor: money(paymentRows, "paid_amount_minor"), outstandingMinor: paymentRows.reduce((sum, row) => sum + (BigInt(row.amount_minor || 0) - BigInt(row.paid_amount_minor || 0)), BigInt(0)).toString(), schedules: paymentRows },
    attribution, attributedGrossRevenueMinor: null, eligibleNetRevenueMinor: null, customerAcquisitionCostMinor: null,
    rights: rights || [], complianceHistory: history || [], terminationRecords: terminations || [],
  }
  return NextResponse.json({ renewals: renewals || [], terminations: terminations || [], rights: rights || [], report })
}

export async function POST(request: Request, { params }: { params: Promise<{ engagementId: string }> }) {
  const { session, denied } = await authorizeAdmin("creator.engagement.manage"); if (denied) return denied
  const { engagementId } = await params
  const parsed = schema.safeParse(await request.json().catch(() => null)); if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid closeout action." }, { status: 400 })
  const action = parsed.data.action
  let result: Record<string, unknown> | null = null
  if (action === "OPEN_RENEWAL_REVIEW") {
    const { data, error } = await supabase.from("creator_engagement_renewals").insert({ engagement_id: engagementId, status: "REVIEW", report: parsed.data.report }).select().single()
    if (error || !data) return NextResponse.json({ error: error?.code === "23505" ? "An open renewal review already exists." : "Could not open renewal review." }, { status: 409 })
    result = data
  } else if (action === "RECOMMEND_RENEWAL") {
    const { data, error } = await supabase.from("creator_engagement_renewals").update({ status: "RECOMMENDED", recommendation: parsed.data.recommendation, recommended_by: session.userId, recommended_at: new Date().toISOString() }).eq("id", parsed.data.renewalId).eq("engagement_id", engagementId).eq("status", "REVIEW").select().maybeSingle()
    if (error || !data) return NextResponse.json({ error: "Renewal review changed before recommendation." }, { status: 409 }); result = data
  } else if (action === "DECIDE_RENEWAL") {
    const { data: renewal } = await supabase.from("creator_engagement_renewals").select("id,status,recommended_by,report").eq("id", parsed.data.renewalId).eq("engagement_id", engagementId).maybeSingle()
    if (!renewal || renewal.status !== "RECOMMENDED") return NextResponse.json({ error: "Recommended renewal review not found." }, { status: 409 })
    if (renewal.recommended_by === session.userId) return NextResponse.json({ error: "A different administrator must decide the renewal." }, { status: 403 })
    const decidedAt = new Date().toISOString()
    const { data, error } = await supabase.from("creator_engagement_renewals").update({ status: parsed.data.decision, reviewed_by: session.userId, reviewed_at: decidedAt, ...(parsed.data.decision === "APPROVED" ? { approved_by: session.userId, approved_at: decidedAt } : {}), report: { ...((renewal.report || {}) as Record<string, unknown>), decisionReason: parsed.data.reason } }).eq("id", renewal.id).eq("status", "RECOMMENDED").select().maybeSingle()
    if (error || !data) return NextResponse.json({ error: "Renewal changed before decision." }, { status: 409 }); result = data
  } else if (action === "NOTICE_TERMINATION") {
    const { data: engagement } = await supabase.from("creator_engagements").select("id,status").eq("id", engagementId).maybeSingle()
    if (!engagement || !["ACTIVE", "SUSPENDED"].includes(engagement.status)) return NextResponse.json({ error: "Only an active or suspended engagement can receive termination notice." }, { status: 409 })
    const { data, error } = await supabase.from("creator_engagement_terminations").insert({ engagement_id: engagementId, grounds: parsed.data.grounds, reason: parsed.data.reason, notice_date: parsed.data.noticeDate, effective_date: parsed.data.effectiveDate, cure_until: parsed.data.cureUntil || null, status: parsed.data.cureUntil ? "CURE_PERIOD" : "NOTICE", completed_work_settlement_minor: parsed.data.completedWorkSettlementMinor ?? null, cancellation_fee_minor: parsed.data.cancellationFeeMinor ?? null, created_by: session.userId }).select().single()
    if (error || !data) return NextResponse.json({ error: "Could not record termination notice." }, { status: 409 }); result = data
  } else {
    const { data: termination } = await supabase.from("creator_engagement_terminations").select("id,status,created_by,cure_until,reason").eq("id", parsed.data.terminationId).eq("engagement_id", engagementId).maybeSingle()
    if (!termination || !["NOTICE", "CURE_PERIOD"].includes(termination.status)) return NextResponse.json({ error: "Pending termination notice not found." }, { status: 409 })
    if (termination.created_by === session.userId) return NextResponse.json({ error: "A different administrator must review this termination notice." }, { status: 403 })
    if (parsed.data.decision === "APPROVED" && termination.cure_until && termination.cure_until > new Date().toISOString().slice(0, 10)) return NextResponse.json({ error: "The documented cure period has not ended." }, { status: 409 })
    const { data, error } = await supabase.from("creator_engagement_terminations").update({ status: parsed.data.decision, reviewed_by: session.userId, reviewed_at: new Date().toISOString(), reason: `${termination.reason}\nReview: ${parsed.data.reason}` }).eq("id", termination.id).in("status", ["NOTICE", "CURE_PERIOD"]).select().maybeSingle()
    if (error || !data) return NextResponse.json({ error: "Termination changed before review." }, { status: 409 })
    result = data
    if (parsed.data.decision === "APPROVED") await supabase.from("creator_engagements").update({ status: "TERMINATION_PENDING", updated_at: new Date().toISOString() }).eq("id", engagementId).in("status", ["ACTIVE", "SUSPENDED"])
  }
  const id = String(result?.id || engagementId)
  const fromStatus = action === "OPEN_RENEWAL_REVIEW" || action === "NOTICE_TERMINATION" ? null : action === "RECOMMEND_RENEWAL" ? "REVIEW" : action === "DECIDE_RENEWAL" ? "RECOMMENDED" : action === "DECIDE_TERMINATION" ? "NOTICE_OR_CURE_PERIOD" : null
  const toStatus = typeof result?.status === "string" ? result.status : action
  await supabase.from("creator_engagement_state_history").insert({ entity_type: action.includes("RENEWAL") ? "RENEWAL" : action.includes("TERMINATION") ? "TERMINATION" : "ENGAGEMENT", entity_id: id, from_status: fromStatus, to_status: toStatus, reason: `Admin action: ${action}`, actor_type: "ADMIN", actor_id: session.userId, metadata: { engagementId, action } })
  await recordAudit(auditContextFromSession(session, request), { action: `CREATOR_ENGAGEMENT_${action}`, entityType: action.includes("RENEWAL") ? "creator_engagement_renewal" : action.includes("TERMINATION") ? "creator_engagement_termination" : "creator_engagement", entityId: id, metadata: { engagementId, action } })
  return NextResponse.json({ success: true, record: result }, { status: 201 })
}
