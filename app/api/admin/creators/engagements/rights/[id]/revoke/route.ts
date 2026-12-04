import { NextResponse } from "next/server"
import { z } from "zod"
import { authorizeAdmin } from "@/lib/admin-auth"
import { auditContextFromSession, recordAudit } from "@/lib/audit"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, denied } = await authorizeAdmin("creator.engagement.approve"); if (denied) return denied
  const { id } = await params
  const parsed = z.object({ reason: z.string().trim().min(5).max(1000) }).safeParse(await request.json().catch(() => null)); if (!parsed.success) return NextResponse.json({ error: "A revocation reason is required." }, { status: 400 })
  const { data, error } = await supabase.from("creator_content_usage_rights").update({ status: "REVOKED" }).eq("id", id).in("status", ["ACTIVE", "EXPIRING"]).select("id,engagement_id,licence_type").maybeSingle()
  if (error || !data) return NextResponse.json({ error: "Active content right not found or already closed." }, { status: 409 })
  await recordAudit(auditContextFromSession(session, request), { action: "CREATOR_CONTENT_RIGHTS_REVOKED", entityType: "creator_content_usage_rights", entityId: id, metadata: { reason: parsed.data.reason, engagementId: data.engagement_id, licenceType: data.licence_type } })
  return NextResponse.json({ success: true })
}
