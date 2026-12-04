import { NextResponse } from "next/server"
import { authorizeAdmin } from "@/lib/admin-auth"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { denied } = await authorizeAdmin("creator.engagement.manage")
  if (denied) return denied
  const { id } = await params
  const { data: agreement } = await supabase.from("creator_engagement_agreements").select("id,current_version,status").eq("id", id).maybeSingle()
  if (!agreement || agreement.status !== "DRAFT") return NextResponse.json({ error: "Only a draft agreement can be submitted for approval." }, { status: 409 })
  const { data: version } = await supabase.from("creator_engagement_agreement_versions").select("document_path,preview_sha256").eq("agreement_id", id).eq("version", agreement.current_version).maybeSingle()
  if (!version?.document_path || !version.preview_sha256) return NextResponse.json({ error: "Generate and review the preview PDF before requesting approval." }, { status: 409 })
  const { data: changed, error } = await supabase.from("creator_engagement_agreements").update({ status: "PENDING_APPROVAL", updated_at: new Date().toISOString() }).eq("id", id).eq("status", "DRAFT").select("id").maybeSingle()
  if (error || !changed) return NextResponse.json({ error: "Agreement changed before submission." }, { status: 409 })
  return NextResponse.json({ success: true })
}
