import { NextResponse } from "next/server"
import { z } from "zod"
import { authorizeAdmin, getUserById } from "@/lib/admin-auth"
import { canAccessMailbox, getMailbox } from "@/lib/admin-mailbox"
import { supabase } from "@/lib/supabase"
import { sendEmail } from "@/lib/email"
import { resolveUniqueLeadIdByAddress } from "@/lib/lead-emails-inbound"
import { mailboxAttachmentStorageName } from "@/lib/mailbox-attachments"
import { buildMailboxEmailContent } from "@/lib/admin-mailbox-email"

export const dynamic = "force-dynamic"

const schema = z.object({
  // Older saved drafts can contain a stale thread reference. Sending those as
  // a new conversation is safer than blocking the message on that reference.
  threadId: z.string().nullable().optional(),
  to: z.array(z.email()).min(1).max(50),
  cc: z.array(z.email()).max(50).default([]),
  bcc: z.array(z.email()).max(50).default([]),
  subject: z.string().trim().min(1).max(998),
  bodyHtml: z.string().max(200_000),
  attachments: z.array(z.object({ filename: z.string().trim().min(1).max(180), contentType: z.string().max(120).default("application/octet-stream"), content: z.string().min(1) })).max(10).default([]),
  replyToMessageId: z.uuid().optional(),
  requestId: z.string().optional(),
})

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, denied } = await authorizeAdmin("mailbox")
  if (denied) return denied
  const { id } = await params
  try {
    if (!(await canAccessMailbox(id, session.userId, session.role === "Admin"))) return NextResponse.json({ error: "You do not have access to this mailbox." }, { status: 403 })
    const mailbox = await getMailbox(id)
    if (!mailbox) return NextResponse.json({ error: "Mailbox not found." }, { status: 404 })
    const parsed = schema.safeParse(await request.json())
    if (!parsed.success) {
      const fields = new Set(parsed.error.issues.map((issue) => String(issue.path[0] || "")))
      const recipientFields = ["to", "cc", "bcc"]
      if (recipientFields.some((field) => fields.has(field))) {
        return NextResponse.json({ error: "Check the recipient email address. Enter a full address such as name@example.com; separate multiple addresses with commas." }, { status: 400 })
      }
      if (fields.has("subject")) return NextResponse.json({ error: "Add a subject before sending." }, { status: 400 })
      if (fields.has("bodyHtml")) return NextResponse.json({ error: "Write a message before sending." }, { status: 400 })
      if (fields.has("attachments")) return NextResponse.json({ error: "One or more attachments are invalid. Remove them and attach the files again." }, { status: 400 })
      if (fields.has("threadId")) return NextResponse.json({ error: "This draft has an invalid conversation link. Reopen it from Drafts and try again." }, { status: 400 })
      return NextResponse.json({ error: "Some email details are missing or invalid. Check the recipient, subject, and message, then try again." }, { status: 400 })
    }
    const requestId = z.uuid().safeParse(parsed.data.requestId)
    const normalizedThreadId = parsed.data.threadId && z.uuid().safeParse(parsed.data.threadId).success
      ? parsed.data.threadId
      : undefined
    const payload = {
      ...parsed.data,
      threadId: normalizedThreadId,
      // Preserve a valid client key for retries; tolerate older clients that
      // omitted it or sent a non-UUID value.
      requestId: requestId.success ? requestId.data : crypto.randomUUID(),
    }
    const { html: sentHtml, text: sentText, bodyText } = await buildMailboxEmailContent(mailbox, payload.bodyHtml)
    if (!bodyText.trim()) return NextResponse.json({ error: "Write a message before sending." }, { status: 400 })
    const totalAttachmentBytes = payload.attachments.reduce((total, item) => total + Math.floor(item.content.length * 0.75), 0)
    if (totalAttachmentBytes > 15 * 1024 * 1024) return NextResponse.json({ error: "Attachments must total 15 MB or less." }, { status: 413 })
    const existing = await supabase.from("admin_mailbox_messages").select("id,thread_id,send_status").eq("mailbox_id", id).eq("client_request_id", payload.requestId).maybeSingle()
    if (existing.data) return NextResponse.json({ success: existing.data.send_status === "sent", threadId: existing.data.thread_id, messageId: existing.data.id, duplicate: true })
    const user = await getUserById(session.userId)
    if (!user?.email) return NextResponse.json({ error: "Add your sender email under Admin → Users → your profile. Mailbox sends from that address, and replies go to this shared inbox." }, { status: 400 })

    const attachments: { id: string; filename: string; contentType: string; size: number; storagePath: string }[] = []
    const emailAttachments: { filename: string; content: string }[] = []
    const uploadedAttachments = await Promise.all(payload.attachments.map(async (attachment, index) => {
      const filename = attachment.filename.replace(/[\\/\0]/g, "_")
      const bytes = Buffer.from(attachment.content, "base64")
      const storagePath = `${id}/outbound-${payload.requestId}/${index}-${mailboxAttachmentStorageName(filename)}`
      const uploaded = await supabase.storage.from("admin-mailbox-attachments").upload(storagePath, bytes, { contentType: attachment.contentType || "application/octet-stream", upsert: true })
      if (uploaded.error) throw new Error(`Could not save attachment ${filename}: ${uploaded.error.message}`)
      return {
        stored: { id: String(index), filename, contentType: attachment.contentType || "application/octet-stream", size: bytes.length, storagePath },
        email: { filename, content: attachment.content },
      }
    }))
    attachments.push(...uploadedAttachments.map((item) => item.stored))
    emailAttachments.push(...uploadedAttachments.map((item) => item.email))

    let threadId = payload.threadId
    let leadId: string | null = null
    let parent: Record<string, unknown> | null = null
    if (threadId) {
      const { data: thread } = await supabase.from("admin_mailbox_threads").select("*").eq("mailbox_id", id).eq("id", threadId).maybeSingle()
      if (!thread || thread.status === "deleted") return NextResponse.json({ error: "Conversation not found." }, { status: 404 })
      if (thread.assigned_to && thread.assigned_to !== session.userId) return NextResponse.json({ error: "This conversation is assigned to another teammate. Claim it before replying." }, { status: 409 })
      leadId = typeof thread.lead_id === "string" ? thread.lead_id : null
      if (!leadId) {
        const matchedLeadIds = new Set((await Promise.all(payload.to.map(resolveUniqueLeadIdByAddress))).filter((match): match is string => Boolean(match)))
        leadId = matchedLeadIds.size === 1 ? [...matchedLeadIds][0] : null
        if (leadId) {
          const { error: linkError } = await supabase.from("admin_mailbox_threads").update({ lead_id: leadId }).eq("id", threadId).is("lead_id", null)
          if (linkError) throw new Error(linkError.message)
        }
      }
      const { data: prior } = await supabase.from("admin_mailbox_messages").select("message_id,references_header").eq("thread_id", threadId).order("created_at", { ascending: false }).limit(1).maybeSingle()
      parent = prior as Record<string, unknown> | null
    } else {
      const matchedLeadIds = new Set((await Promise.all(payload.to.map(resolveUniqueLeadIdByAddress))).filter((match): match is string => Boolean(match)))
      leadId = matchedLeadIds.size === 1 ? [...matchedLeadIds][0] : null
      const { data: thread, error } = await supabase.from("admin_mailbox_threads").insert({
        mailbox_id: id,
        thread_key: `outbound:${payload.requestId}`,
        subject: payload.subject,
        lead_id: leadId,
        participants: [...new Set([...payload.to, ...payload.cc, mailbox.email, user.email])],
        assigned_to: session.userId,
        status: "open",
        last_message_preview: bodyText.slice(0, 500),
      }).select("id").single()
      if (error || !thread) throw new Error(error?.message || "Could not create conversation.")
      threadId = thread.id
    }

    const messageId = `<mailbox-${payload.requestId}@martpoint.com.ng>`
    const { data: message, error: insertError } = await supabase.from("admin_mailbox_messages").insert({
      mailbox_id: id,
      thread_id: threadId,
      direction: "outbound",
      from_email: user.email.toLowerCase(),
      from_name: user.name || user.username,
      to_emails: payload.to.map((item) => item.toLowerCase()),
      cc_emails: payload.cc.map((item) => item.toLowerCase()),
      subject: payload.subject,
      body_text: sentText,
      body_html: sentHtml,
      message_id: messageId,
      in_reply_to: parent?.message_id || null,
      references_header: [parent?.references_header, parent?.message_id].filter(Boolean).join(" ") || null,
      provider: "resend",
      send_status: "pending",
      sent_by: session.userId,
      sent_by_name: user.name || user.username,
      client_request_id: payload.requestId,
      attachment_names: attachments.map((item) => item.filename),
      attachments,
    }).select("id").single()
    if (insertError || !message) throw new Error(insertError?.message || "Could not save message.")

    const sent = await sendEmail({
      to: payload.to.map((item) => item.toLowerCase()),
      cc: payload.cc.map((item) => item.toLowerCase()),
      bcc: payload.bcc.map((item) => item.toLowerCase()).filter((address) => !payload.to.map((item) => item.toLowerCase()).includes(address) && !payload.cc.map((item) => item.toLowerCase()).includes(address)),
      attachments: emailAttachments,
      subject: payload.subject,
      text: sentText,
      html: sentHtml,
      from: `${user.name || user.username} <${user.email}>`,
      replyTo: mailbox.email,
      skipBranding: true,
      logMetadata: { mailbox_message_id: message.id },
      headers: {
        "Message-ID": messageId,
        ...(parent?.message_id ? {
          "In-Reply-To": String(parent.message_id),
          ...(parent.references_header ? { References: `${String(parent.references_header)} ${String(parent.message_id)}` } : { References: String(parent.message_id) }),
        } : {}),
      },
    })
    await Promise.all([
      supabase.from("admin_mailbox_messages").update({ send_status: sent ? "sent" : "failed" }).eq("id", message.id),
      supabase.from("admin_mailbox_threads").update({
        subject: payload.subject,
        participants: [...new Set([...payload.to, ...payload.cc, mailbox.email, user.email])],
        assigned_to: session.userId,
        status: "open",
        last_message_at: new Date().toISOString(),
        last_message_preview: bodyText.slice(0, 500),
        updated_at: new Date().toISOString(),
      }).eq("id", threadId),
    ])
    if (!sent) {
      const { data: failureLog } = await supabase.from("email_logs")
        .select("error_message")
        .contains("metadata", { mailbox_message_id: message.id })
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle()
      const reason = String(failureLog?.error_message || "Email provider rejected the send.")
      const errorMessage = reason.includes("not configured")
        ? "Outgoing email is not configured. Ask an Admin to check Admin → Settings → Email. The draft is saved as failed."
        : `The email provider did not accept this message (${reason}). The draft is saved as failed; check Admin → Settings → Email Logs for details.`
      return NextResponse.json({ error: errorMessage }, { status: 502 })
    }
    await supabase.from("admin_mailbox_thread_state").upsert({ thread_id: threadId, user_id: session.userId, is_read: true }, { onConflict: "thread_id,user_id" })
    let historyWarning: string | null = null
    if (leadId) {
      const { error: historyError } = await supabase.from("lead_emails").insert({
        lead_id: leadId,
        direction: "outbound",
        from_email: user.email.toLowerCase(),
        to_email: payload.to.map((address) => address.toLowerCase()).join(", "),
        subject: payload.subject,
        body_text: sentText,
        body_html: sentHtml,
        status: "sent",
        provider: "mailbox",
        provider_message_id: messageId,
        metadata: {
          cc: payload.cc.map((address) => address.toLowerCase()).join(", ") || null,
          bcc: payload.bcc.map((address) => address.toLowerCase()).filter((address) => !payload.to.map((item) => item.toLowerCase()).includes(address) && !payload.cc.map((item) => item.toLowerCase()).includes(address)).join(", ") || null,
          in_reply_to: parent?.message_id || null,
          references: [parent?.references_header, parent?.message_id].filter(Boolean).join(" ") || null,
          mailbox_id: id,
          mailbox_thread_id: threadId,
          mailbox_message_id: message.id,
          sent_by: session.userId,
          sent_by_name: user.name || user.username,
          attachments: attachments.map(({ filename, size }) => ({ filename, size })),
        },
      })
      if (historyError) {
        console.error("[mailbox] could not mirror sent message to lead history:", historyError.message)
        historyWarning = "Message sent, but it could not be copied into the lead’s Email history."
      }
    }
    return NextResponse.json({ success: true, threadId, messageId: message.id, historyWarning })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not send email." }, { status: 500 })
  }
}
