import { NextResponse } from "next/server"
import { z } from "zod"
import { checkRateLimit } from "@/lib/rate-limit"
import { isSupabaseConfigured, supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"

const schema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(320),
  businessName: z.string().trim().max(160).default(""),
  title: z.string().trim().min(4).max(160),
  description: z.string().trim().min(10).max(2000),
  website: z.string().max(0).optional().default(""),
})

export async function POST(request: Request) {
  const limit = await checkRateLimit(request, { key: "product-update-request", max: 5, windowSeconds: 3600 })
  if (!limit.allowed) return NextResponse.json({ error: "Too many requests. Please try again later." }, { status: 429 })
  if (!isSupabaseConfigured()) return NextResponse.json({ error: "The request form is temporarily unavailable. Please try again later." }, { status: 503 })

  const parsed = schema.safeParse(await request.json().catch(() => ({})))
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Check the form and try again." }, { status: 400 })
  if (parsed.data.website) return NextResponse.json({ success: true })

  const { error } = await supabase.from("product_update_requests").insert({
    name: parsed.data.name,
    email: parsed.data.email.toLowerCase(),
    business_name: parsed.data.businessName,
    title: parsed.data.title,
    description: parsed.data.description,
    status: "pending",
  })
  if (error) {
    console.error("[product update request] submission failed:", error.message)
    return NextResponse.json({ error: "We could not save your request right now. Please try again shortly." }, { status: 500 })
  }
  return NextResponse.json({ success: true }, { status: 201 })
}
