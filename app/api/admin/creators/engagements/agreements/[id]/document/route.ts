import { NextResponse } from "next/server"
import { authorizeAdmin } from "@/lib/admin-auth"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"
const BUCKET = "creator-engagement-private"

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { denied } = await authorizeAdmin("creator.engagement.manage")
  if (denied) return denied
  const { id } = await params
  const { data: agreement } = await supabase.from("creator_engagement_agreements").select("id,current_version").eq("id", id).maybeSingle()
  if (!agreement) return NextResponse.json({ error: "Agreement not found" }, { status: 404 })
  const { data: version } = await supabase.from("creator_engagement_agreement_versions").select("document_path").eq("agreement_id", id).eq("version", agreement.current_version).maybeSingle()
  if (!version?.document_path) return NextResponse.json({ error: "Preview document is unavailable" }, { status: 404 })
  const { data: file, error } = await supabase.storage.from(BUCKET).download(version.document_path)
  if (error || !file) return NextResponse.json({ error: "Could not download agreement preview" }, { status: 503 })
  return new NextResponse(await file.arrayBuffer(), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="Creator-Engagement-${id}.pdf"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } })
}
