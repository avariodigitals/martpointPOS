import crypto from "crypto"
import { NextResponse } from "next/server"
import { z } from "zod"
import { authorizeAdmin } from "@/lib/admin-auth"
import { auditContextFromSession, recordAudit } from "@/lib/audit"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"
const input = z.object({ destinationUrl: z.string().url().max(2000), utmCampaign: z.string().trim().min(2).max(100), attributionWindowDays: z.number().int().min(1).max(365).default(30), expiresAt: z.string().datetime().nullable().optional() })
export async function GET(_: Request, { params }: { params: Promise<{ engagementId: string }> }) {
  const { denied } = await authorizeAdmin("creator.engagement.manage"); if (denied) return denied
  const { engagementId } = await params
  const { data, error } = await supabase.from("creator_engagement_campaign_links").select("*").eq("engagement_id", engagementId).order("created_at", { ascending: false })
  if (error) return NextResponse.json({ error: "Campaign link service is not available." }, { status: 503 })
  const links = await Promise.all((data || []).map(async (link) => {
    const attributedSince = new Date(Math.max(Date.parse(link.created_at), Date.now() - Number(link.attribution_window_days) * 86_400_000)).toISOString()
    let eventsQuery = supabase.from("creator_referrals").select("event_type").eq("creator_id", link.creator_id).eq("utm_content", link.campaign_key).gte("created_at", attributedSince)
    if (link.expires_at) eventsQuery = eventsQuery.lte("created_at", link.expires_at)
    const { data: events } = await eventsQuery
    const counts = { CLICK: 0, LEAD: 0, DEMO: 0, SIGNUP: 0, CUSTOMER: 0 }
    for (const event of events || []) if (event.event_type in counts) counts[event.event_type as keyof typeof counts]++
    return { ...link, attribution: counts }
  }))
  return NextResponse.json({ links })
}
export async function POST(request: Request, { params }: { params: Promise<{ engagementId: string }> }) {
  const { session, denied } = await authorizeAdmin("creator.engagement.manage"); if (denied) return denied
  const { engagementId } = await params
  const parsed = input.safeParse(await request.json().catch(() => null)); if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid campaign link." }, { status: 400 })
  const { data: engagement } = await supabase.from("creator_engagements").select("id,creator_id,status,creator_engagement_agreements(status)").eq("id", engagementId).maybeSingle()
  if (!engagement || engagement.status === "TERMINATED" || engagement.status === "COMPLETED") return NextResponse.json({ error: "Active engagement not found." }, { status: 404 })
  const agreements = Array.isArray(engagement.creator_engagement_agreements) ? engagement.creator_engagement_agreements : engagement.creator_engagement_agreements ? [engagement.creator_engagement_agreements] : []
  if (!agreements.some((a) => a.status === "EXECUTED")) return NextResponse.json({ error: "Campaign links require an executed agreement." }, { status: 409 })
  const { data: creator } = await supabase.from("creators").select("referral_code").eq("id", engagement.creator_id).maybeSingle()
  if (!creator?.referral_code) return NextResponse.json({ error: "Creator referral code is unavailable." }, { status: 409 })
  const base = process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL
  let target: URL
  try { target = new URL(parsed.data.destinationUrl, base) } catch { return NextResponse.json({ error: "Configure the application URL and use a same-site destination." }, { status: 400 }) }
  if (!base || target.origin !== new URL(base).origin || !["http:","https:"].includes(target.protocol)) return NextResponse.json({ error: "Campaign destinations must stay on the MartPoint website." }, { status: 400 })
  const campaignKey = `cep_${crypto.randomBytes(12).toString("hex")}`
  target.searchParams.set("ref", creator.referral_code); target.searchParams.set("utm_source", "creator"); target.searchParams.set("utm_medium", "engagement"); target.searchParams.set("utm_campaign", parsed.data.utmCampaign); target.searchParams.set("utm_content", campaignKey)
  const { data, error } = await supabase.from("creator_engagement_campaign_links").insert({ engagement_id: engagementId, creator_id: engagement.creator_id, campaign_key: campaignKey, destination_url: target.toString(), utm_campaign: parsed.data.utmCampaign, attribution_window_days: parsed.data.attributionWindowDays, expires_at: parsed.data.expiresAt || null, created_by: session.userId }).select().single()
  if (error || !data) return NextResponse.json({ error: "Could not create campaign link." }, { status: 409 })
  await recordAudit(auditContextFromSession(session, request), { action: "CREATOR_ENGAGEMENT_CAMPAIGN_LINK_CREATED", entityType: "creator_engagement_campaign_link", entityId: data.id, metadata: { engagementId, utmCampaign: data.utm_campaign } })
  return NextResponse.json({ link: data }, { status: 201 })
}
