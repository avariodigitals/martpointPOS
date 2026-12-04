import { NextResponse } from "next/server"
import { authorizeCreator } from "@/lib/creator-auth"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"
const BUCKET = "creator-engagement-private"

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { creator, denied } = await authorizeCreator()
  if (denied) return denied
  const { id } = await params
  const { data: agreement } = await supabase.from("creator_engagement_agreements").select("id,status,current_version,engagement_id,creator_engagements!inner(creator_id)").eq("id", id).eq("creator_engagements.creator_id", creator.id).maybeSingle()
  if (!agreement || !["PENDING_EXECUTION", "EXECUTED"].includes(agreement.status)) return NextResponse.json({ error: "Agreement not found" }, { status: 404 })
  const { data: version } = await supabase.from("creator_engagement_agreement_versions").select("document_path,executed_document_path").eq("agreement_id", id).eq("version", agreement.current_version).maybeSingle()
  const path = version?.executed_document_path || version?.document_path
  if (!path) return NextResponse.json({ error: "Agreement file not found" }, { status: 404 })
  const { data: file, error } = await supabase.storage.from(BUCKET).download(path)
  if (error || !file) return NextResponse.json({ error: "Could not retrieve agreement" }, { status: 503 })
  return new NextResponse(await file.arrayBuffer(), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="Creator-Engagement-${id}.pdf"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } })
}
