import { NextResponse } from "next/server"
import { authorizeAdmin } from "@/lib/admin-auth"
import { supabase } from "@/lib/supabase"
import { resendPartnerInvitation, revokePartnerInvitation } from "@/lib/partner-service"
export async function PATCH(_request: Request, { params }: { params: Promise<{ partnerId: string; invitationId: string }> }) {
  const { session, denied } = await authorizeAdmin("partners", "manage")
  if (denied) return denied
  const { partnerId, invitationId } = await params
  const result = await resendPartnerInvitation(invitationId, session!.userId, "ADMIN", partnerId)
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 })
  return NextResponse.json({ success: true, emailSent: result.emailSent })
}
export async function DELETE(_request: Request, { params }: { params: Promise<{ partnerId: string; invitationId: string }> }) {
  const { session, denied } = await authorizeAdmin("partners", "manage")
  if (denied) return denied
  const { partnerId, invitationId } = await params
  const { data, error } = await supabase.from("partner_invitations").select("id").eq("id", invitationId).eq("partner_id", partnerId).maybeSingle()
  if (error || !data) return NextResponse.json({ error: "Invitation not found" }, { status: 404 })
  const result = await revokePartnerInvitation(invitationId, session!.userId, "ADMIN")
  return NextResponse.json(result.ok ? { success: true } : { error: result.error }, { status: result.ok ? 200 : 400 })
}
