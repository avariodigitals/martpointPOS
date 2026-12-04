import { NextResponse } from "next/server"
import { authorizeAdmin } from "@/lib/admin-auth"
import { hasFinanceActionForUser } from "@/lib/finance-permissions"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"
function csvCell(value: unknown) { const text = String(value ?? ""); return `"${(/^[=+@\-]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"` }
export async function GET(request: Request) {
  const { session, denied } = await authorizeAdmin("creator.engagement.report.view"); if (denied) return denied
  const resource = new URL(request.url).searchParams.get("resource")
  let headers: string[]; let rows: unknown[][]
  if (resource === "engagements") {
    const { data, error } = await supabase.from("creator_engagements").select("id,status,starts_on,ends_on,creators(creator_id,full_name),creator_engagement_invitations(title)").order("created_at", { ascending: false }).limit(5000)
    if (error) return NextResponse.json({ error: "Could not export engagements." }, { status: 503 })
    headers = ["Engagement ID", "Creator ID", "Creator", "Title", "Status", "Start", "End"]
    rows = (data || []).map((row) => { const creator = Array.isArray(row.creators) ? row.creators[0] : row.creators; const invitation = Array.isArray(row.creator_engagement_invitations) ? row.creator_engagement_invitations[0] : row.creator_engagement_invitations; return [row.id, creator?.creator_id, creator?.full_name, invitation?.title, row.status, row.starts_on, row.ends_on] })
  } else if (resource === "payments") {
    const roles = session.roles?.length ? session.roles : [session.role]
    if (!await hasFinanceActionForUser(session.userId, roles, "finance:payments:view")) return NextResponse.json({ error: "Finance payment access is required." }, { status: 403 })
    const { data, error } = await supabase.from("creator_engagement_payment_schedules").select("id,milestone_key,description,amount_minor,paid_amount_minor,currency,status,due_on,creator_engagements(creators(creator_id,full_name))").order("due_on", { ascending: false }).limit(5000)
    if (error) return NextResponse.json({ error: "Could not export payment schedules." }, { status: 503 })
    headers = ["Schedule ID", "Creator ID", "Creator", "Milestone", "Description", "Contracted minor", "Paid minor", "Currency", "Status", "Due"]
    rows = (data || []).map((row) => { const engagement = Array.isArray(row.creator_engagements) ? row.creator_engagements[0] : row.creator_engagements; const creator = engagement && (Array.isArray(engagement.creators) ? engagement.creators[0] : engagement.creators); return [row.id, creator?.creator_id, creator?.full_name, row.milestone_key, row.description, row.amount_minor, row.paid_amount_minor, row.currency, row.status, row.due_on] })
  } else return NextResponse.json({ error: "Select engagements or payments." }, { status: 400 })
  const csv = [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n")
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="creator-engagement-${resource}-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store" } })
}
