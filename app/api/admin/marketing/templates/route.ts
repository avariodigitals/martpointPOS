import { NextResponse } from "next/server"
import { z } from "zod"
import { getSession, hasPermissionForUser } from "@/lib/admin-auth"
import { isSupabaseConfigured, supabase } from "@/lib/supabase"

async function access() {
  const session = await getSession()
  if (!session || !await hasPermissionForUser(session.userId, session.role, "marketing")) return null
  return session
}

const templateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).default(""),
  category: z.string().trim().max(40).default("custom"),
  subject: z.string().max(500).default(""),
  preheader: z.string().max(500).default(""),
  show_header_brand: z.boolean().default(true),
  header_text: z.string().max(120).default(""),
  html: z.string().min(1).max(2_000_000),
})

export async function GET() {
  if (!await access()) return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  if (!isSupabaseConfigured()) return NextResponse.json({ templates: [] })
  const { data, error } = await supabase.from("marketing_email_templates")
    .select("id,name,description,category,subject,preheader,show_header_brand,header_text,html,created_at,updated_at")
    .order("updated_at", { ascending: false })
  if (error) return NextResponse.json({ error: "Could not load saved email templates. Apply migrations 223 and 225." }, { status: 503 })
  return NextResponse.json({ templates: data || [] })
}

export async function POST(request: Request) {
  const session = await access()
  if (!session) return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  if (!isSupabaseConfigured()) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 })
  try {
    const template = templateSchema.parse(await request.json())
    const { data, error } = await supabase.from("marketing_email_templates")
      .insert({ ...template, created_by: session.username || session.name || "admin" })
      .select("id,name,description,category,subject,preheader,show_header_brand,header_text,html,created_at,updated_at").single()
    if (error) throw error
    return NextResponse.json({ template: data })
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: error.issues[0]?.message || "Invalid template" }, { status: 400 })
    return NextResponse.json({ error: "Could not save email template. Apply migrations 223 and 225." }, { status: 503 })
  }
}

export async function DELETE(request: Request) {
  if (!await access()) return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  if (!isSupabaseConfigured()) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 })
  const id = new URL(request.url).searchParams.get("id")
  const parsedId = z.uuid().safeParse(id)
  if (!parsedId.success) return NextResponse.json({ error: "A valid template id is required" }, { status: 400 })
  const { error } = await supabase.from("marketing_email_templates").delete().eq("id", parsedId.data)
  if (error) return NextResponse.json({ error: "Could not delete email template" }, { status: 503 })
  return NextResponse.json({ success: true })
}
