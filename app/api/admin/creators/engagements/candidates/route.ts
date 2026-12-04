import { NextResponse } from "next/server"
import { authorizeAdmin } from "@/lib/admin-auth"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"

export async function GET() {
  const { denied } = await authorizeAdmin("creator.engagement.manage")
  if (denied) return denied
  const { data, error } = await supabase.from("creators")
    .select("id,creator_id,full_name,email,country,state,region,primary_category,languages,industry_expertise,specialisations")
    .eq("status", "ACTIVE").eq("engagement_eligibility_status", "ELIGIBLE").eq("identity_verification_status", "VERIFIED").eq("compliance_status", "CLEAR")
    .order("full_name").limit(500)
  if (error) return NextResponse.json({ error: "Could not load eligible creators" }, { status: 503 })
  return NextResponse.json({ creators: data || [] })
}
