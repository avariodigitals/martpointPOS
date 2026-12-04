import { NextResponse } from "next/server"
import { getSession } from "@/lib/admin-auth"
import { hasFinanceActionForUser } from "@/lib/finance-permissions"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"

export async function GET() {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const roles = session.roles?.length ? session.roles : [session.role]
  if (!await hasFinanceActionForUser(session.userId, roles, "finance:payments:view")) return NextResponse.json({ error: "Finance payment access is required." }, { status: 403 })
  const [schedules, requests, accounts, evidence] = await Promise.all([
    supabase.from("creator_engagement_payment_schedules").select("*,creator_engagements(id,creator_id,starts_on,ends_on,creators(full_name,creator_id))").order("due_on", { ascending: true }).limit(500),
    supabase.from("creator_engagement_payment_requests").select("*,creators(full_name,creator_id),creator_engagement_payment_schedules(milestone_key,description,engagement_id)").order("submitted_at", { ascending: false }).limit(300),
    supabase.from("payment_accounts").select("id,name,currency,active").eq("active", true).order("name"),
    supabase.from("creator_engagement_payment_evidence").select("*,creator_engagement_payment_schedules(description,engagement_id,creator_engagements(creators(full_name,creator_id)))").order("created_at", { ascending: false }).limit(300),
  ])
  if (schedules.error || requests.error || evidence.error) return NextResponse.json({ error: "Apply Creator Engagement and finance migrations first." }, { status: 503 })
  return NextResponse.json({ schedules: schedules.data || [], requests: requests.data || [], paymentAccounts: accounts.data || [], evidence: evidence.data || [] })
}
