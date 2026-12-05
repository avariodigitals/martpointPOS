import { NextResponse } from "next/server"
import { revalidatePath } from "next/cache"
import { isAdminAuthenticated } from "@/lib/admin-auth"
import { isSupabaseConfigured, supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!await isAdminAuthenticated()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  if (!isSupabaseConfigured()) return NextResponse.json({ error: "Supabase is not configured" }, { status: 500 })
  const { id } = await params
  const body = await request.json().catch(() => ({}))
  const status = body.status === "approved" || body.status === "rejected" ? body.status : null
  if (!status) return NextResponse.json({ error: "Choose approve or reject." }, { status: 400 })

  const { error } = await supabase.from("product_update_requests").update({
    status,
    reviewed_at: new Date().toISOString(),
  }).eq("id", id)
  if (error) {
    console.error("[product update request] review failed:", error.message)
    return NextResponse.json({ error: "Could not update this request." }, { status: 500 })
  }
  revalidatePath("/product-updates")
  return NextResponse.json({ success: true, status })
}
