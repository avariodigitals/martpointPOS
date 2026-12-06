import { NextResponse } from "next/server"
import { getSession, hasPermissionForUser } from "@/lib/admin-auth"
import { supabase, isSupabaseConfigured } from "@/lib/supabase"
import { downloadDriveFile } from "@/lib/drive-storage"

export const dynamic = "force-dynamic"

export async function GET(_: Request, { params }: { params: Promise<{ businessId: string; documentId: string }> }) {
  const session = await getSession()
  if (!session || !await hasPermissionForUser(session.userId, session.role, "onboarding")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }
  if (!isSupabaseConfigured()) return NextResponse.json({ error: "Verification documents are unavailable" }, { status: 503 })

  const { businessId, documentId } = await params
  const { data: document, error } = await supabase.from("business_verification_documents")
    .select("drive_file_id,file_name,mime_type")
    .eq("business_id", businessId)
    .eq("id", documentId)
    .maybeSingle()
  if (error || !document) return NextResponse.json({ error: "Verification document not found" }, { status: 404 })

  try {
    const file = await downloadDriveFile(String(document.drive_file_id))
    const filename = String(document.file_name || "verification-document").replace(/[\r\n"\\]/g, "_").slice(0, 180)
    return new Response(file.body, {
      headers: {
        "Content-Type": String(document.mime_type || file.contentType),
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    })
  } catch (error) {
    console.error("[business verification download]", error instanceof Error ? error.message : error)
    return NextResponse.json({ error: "Could not retrieve verification document" }, { status: 502 })
  }
}
