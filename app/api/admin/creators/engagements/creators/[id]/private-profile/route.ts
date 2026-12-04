import { NextResponse } from "next/server"
import { getSession } from "@/lib/admin-auth"
import { hasFinanceActionForUser } from "@/lib/finance-permissions"
import { auditContextFromSession, recordAudit } from "@/lib/audit"
import { decryptCreatorEngagementPrivate } from "@/lib/creator-engagement-private"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const roles = session.roles?.length ? session.roles : [session.role]
  if (!await hasFinanceActionForUser(session.userId, roles, "finance:payments:view")) return NextResponse.json({ error: "Finance payment access is required." }, { status: 403 })
  const { id } = await params
  const { data, error } = await supabase.from("creator_engagement_private_profiles").select("tax_country_code,tax_details_ciphertext,payment_details_ciphertext,updated_at").eq("creator_id", id).maybeSingle()
  if (error) return NextResponse.json({ error: "Could not load creator payment details" }, { status: 503 })
  if (!data) return NextResponse.json({ error: "Private details have not been provided by this creator." }, { status: 404 })
  await recordAudit(auditContextFromSession(session, request), { action: "CREATOR_ENGAGEMENT_PRIVATE_PROFILE_ACCESSED", entityType: "creator_engagement_private_profile", entityId: id, metadata: { fields: ["tax", "payment"], updatedAt: data.updated_at } })
  try {
    return NextResponse.json({ taxCountryCode: data.tax_country_code, tax: data.tax_details_ciphertext ? decryptCreatorEngagementPrivate(data.tax_details_ciphertext) : {}, payment: data.payment_details_ciphertext ? decryptCreatorEngagementPrivate(data.payment_details_ciphertext) : {}, updatedAt: data.updated_at })
  } catch {
    return NextResponse.json({ error: "Private profile could not be decrypted. Check server encryption configuration." }, { status: 503 })
  }
}
