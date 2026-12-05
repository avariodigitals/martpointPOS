import { NextResponse } from "next/server"
import { z } from "zod"
import { authorizeAdmin } from "@/lib/admin-auth"
import { canAccessMailbox, getMailbox } from "@/lib/admin-mailbox"
import { buildMailboxEmailContent } from "@/lib/admin-mailbox-email"

export const dynamic = "force-dynamic"

const schema = z.object({ bodyHtml: z.string().max(200_000) })

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, denied } = await authorizeAdmin("mailbox")
  if (denied) return denied
  const { id } = await params
  try {
    if (!(await canAccessMailbox(id, session.userId, session.role === "Admin"))) return NextResponse.json({ error: "You do not have access to this mailbox." }, { status: 403 })
    const mailbox = await getMailbox(id)
    if (!mailbox) return NextResponse.json({ error: "Mailbox not found." }, { status: 404 })
    const parsed = schema.safeParse(await request.json())
    if (!parsed.success) return NextResponse.json({ error: "Message preview is unavailable. Shorten the message and try again." }, { status: 400 })
    const content = await buildMailboxEmailContent(mailbox, parsed.data.bodyHtml)
    return NextResponse.json(content)
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not prepare email preview." }, { status: 500 })
  }
}
