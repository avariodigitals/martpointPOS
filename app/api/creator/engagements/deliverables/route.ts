import { NextResponse } from "next/server"
import { authorizeCreator } from "@/lib/creator-auth"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"

export async function GET() {
  const { creator, denied } = await authorizeCreator()
  if (denied) return denied
  const { data: engagements, error: engagementError } = await supabase.from("creator_engagements").select("id").eq("creator_id", creator.id)
  if (engagementError) return NextResponse.json({ error: "Could not load engagement access" }, { status: 503 })
  const ids = (engagements || []).map((row) => row.id as string)
  if (!ids.length) return NextResponse.json({ deliverables: [] })
  const { data, error } = await supabase.from("creator_engagement_deliverables")
    .select("id,engagement_id,title,brief,deliverable_type,platforms,original_asset_quantity,publication_quantity,duration_seconds,submission_due_at,publication_due_at,acceptance_criteria,revision_limit,cta,tracking_link,status,status_reason,creator_engagement_submissions(id,revision,original_asset_urls,publication_urls,creator_notes,submitted_at)")
    .in("engagement_id", ids).order("submission_due_at", { ascending: true })
  if (error) return NextResponse.json({ error: "Could not load deliverables" }, { status: 503 })
  return NextResponse.json({ deliverables: data || [] })
}
