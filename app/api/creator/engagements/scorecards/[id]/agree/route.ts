import { NextResponse } from "next/server"
import { z } from "zod"
import { authorizeCreator } from "@/lib/creator-auth"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { creator, denied } = await authorizeCreator()
  if (denied) return denied
  const { id } = await params
  const parsed = z.object({ acknowledge: z.literal(true) }).safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: "Confirm that you reviewed this scorecard." }, { status: 400 })
  const { data: scorecard } = await supabase.from("creator_engagement_scorecards").select("id,creator_engagements!inner(creator_id)").eq("id", id).eq("creator_engagements.creator_id", creator.id).maybeSingle()
  if (!scorecard) return NextResponse.json({ error: "Scorecard not found." }, { status: 404 })
  const { data, error } = await supabase.from("creator_engagement_scorecards").update({ agreed_at: new Date().toISOString() }).eq("id", id).is("agreed_at", null).select("id").maybeSingle()
  if (error) return NextResponse.json({ error: "Could not record acknowledgement." }, { status: 409 })
  return NextResponse.json({ success: true, alreadyAgreed: !data })
}
