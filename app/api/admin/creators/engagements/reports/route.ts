import { NextResponse } from "next/server"
import { authorizeAdmin } from "@/lib/admin-auth"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"
export async function GET() {
  const { denied } = await authorizeAdmin("creator.engagement.report.view"); if (denied) return denied
  const now = new Date()
  const today = now.toISOString().slice(0, 10)
  const soon = new Date(now.getTime() + 30 * 86400000).toISOString().slice(0, 10)
  const [invitations, agreements, engagements, deliverables, payments, rights] = await Promise.all([
    supabase.from("creator_engagement_invitations").select("status", { count: "exact" }).in("status", ["PENDING_INTERNAL_APPROVAL", "ISSUED", "UNDER_NEGOTIATION"]),
    supabase.from("creator_engagement_agreements").select("status", { count: "exact" }).in("status", ["PENDING_APPROVAL", "ISSUED", "PENDING_EXECUTION"]),
    supabase.from("creator_engagements").select("id,status,starts_on,ends_on").in("status", ["ACTIVE", "SCHEDULED", "SUSPENDED", "TERMINATION_PENDING", "COMPLETED", "TERMINATED"]),
    supabase.from("creator_engagement_deliverables").select("id,status,submission_due_at,publication_due_at").not("status", "in", "(COMPLETED,CANCELLED,WAIVED)").limit(3000),
    supabase.from("creator_engagement_payment_schedules").select("amount_minor,paid_amount_minor,status").not("status", "eq", "CANCELLED").limit(3000),
    supabase.from("creator_content_usage_rights").select("id,status,expires_on").in("status", ["ACTIVE", "EXPIRING"]).not("expires_on", "is", null),
  ])
  const failed = [invitations, agreements, engagements, deliverables, payments, rights].find((result) => result.error)
  if (failed) return NextResponse.json({ error: "Engagement report data is unavailable. Apply the lifecycle migration." }, { status: 503 })
  const engagementIds = (engagements.data || []).map((engagement) => engagement.id)
  const { data: campaignLinks, error: linksError } = engagementIds.length
    ? await supabase.from("creator_engagement_campaign_links").select("creator_id,campaign_key,attribution_window_days,created_at,expires_at").in("engagement_id", engagementIds)
    : { data: [], error: null }
  if (linksError) return NextResponse.json({ error: "Campaign attribution data is unavailable." }, { status: 503 })
  const referrals = await Promise.all((campaignLinks || []).map((link) => {
    const since = new Date(Math.max(Date.parse(link.created_at), now.getTime() - Number(link.attribution_window_days) * 86400000)).toISOString()
    let query = supabase.from("creator_referrals").select("event_type").eq("creator_id", link.creator_id).eq("utm_content", link.campaign_key).gte("created_at", since)
    if (link.expires_at) query = query.lte("created_at", link.expires_at)
    return query
  }))
  const active = (engagements.data || []).filter((e) => e.status === "ACTIVE").length
  const upcoming = (deliverables.data || []).filter((d) => d.submission_due_at && d.submission_due_at.slice(0, 10) >= today && d.submission_due_at.slice(0, 10) <= soon).length
  const overdue = (deliverables.data || []).filter((d) => d.submission_due_at && d.submission_due_at.slice(0, 10) < today).length
  const committedMinor = (payments.data || []).reduce((sum, row) => sum + Number(row.amount_minor || 0), 0)
  const paidMinor = (payments.data || []).reduce((sum, row) => sum + Number(row.paid_amount_minor || 0), 0)
  const expiringRights = (rights.data || []).filter((right) => right.expires_on && right.expires_on <= soon).length
  const byType = referrals.flatMap((result) => result.data || []).reduce<Record<string, number>>((sum, row) => { sum[row.event_type] = (sum[row.event_type] || 0) + 1; return sum }, {})
  return NextResponse.json({ generatedAt: now.toISOString(), summary: { pendingInvitations: invitations.count || 0, pendingAgreements: agreements.count || 0, activeEngagements: active, upcomingDeliverables: upcoming, overdueDeliverables: overdue, contractedMinor: committedMinor, paidMinor, outstandingMinor: Math.max(0, committedMinor - paidMinor), expiringRights, attributedEvents: byType } })
}
