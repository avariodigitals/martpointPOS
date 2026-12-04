import { NextResponse } from "next/server"
import { authorizeAdmin } from "@/lib/admin-auth"
import { createCreatorFileSignedUrl } from "@/lib/creator-storage"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { denied } = await authorizeAdmin("creator.engagement.review")
  if (denied) return denied
  const { id } = await params
  const { data: submission } = await supabase.from("creator_engagement_submissions").select("asset_paths").eq("id", id).maybeSingle()
  if (!submission) return NextResponse.json({ error: "Submission not found" }, { status: 404 })
  const evidence = await Promise.all((submission.asset_paths || []).map(async (path: string) => ({ url: await createCreatorFileSignedUrl(path, 300) })))
  return NextResponse.json({ evidence: evidence.filter((item) => item.url) })
}
