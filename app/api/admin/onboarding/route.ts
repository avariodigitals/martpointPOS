import { NextResponse } from "next/server"
import crypto from "crypto"
import { getSession, hasPermissionForUser } from "@/lib/admin-auth"
import type { UserRole } from "@/lib/admin-auth"
import { supabase, isSupabaseConfigured } from "@/lib/supabase"
import { generateSetupQuestions } from "@/lib/onboarding"
import { sendEmail, REPLY_TO } from "@/lib/email"
import { renderEmailTemplate, brandedEmailHtml, escapeHtml } from "@/lib/email-templates"
import { auditContextFromSession } from "@/lib/audit"
import { initiateOnboarding } from "@/lib/businesses"
import { requiredMerchantDocuments, type MerchantActivityKey } from "@/lib/merchant-verification"

/* ─── Types ─── */
interface OnboardingRecord {
  id: string
  leadId: string
  fullName: string
  businessName: string
  email: string
  phone: string
  productInterest: string
  status: "Pending" | "In Progress" | "Completed" | "Rejected"
  setupQuestionsSent: boolean
  clientResponses: Record<string, unknown>
  documents: Array<{ name: string; url: string; uploadedAt: string }>
  signatureUrl: string
  notes: string
  createdAt: string
  updatedAt: string
}

type CommercialState = {
  businessId: string | null
  quoteId: string | null
  quoteNumber: string | null
  quoteStatus: string | null
  invoiceId: string | null
  invoiceNumber: string | null
  invoiceStatus: string | null
  invoiceCount: number
  totalAmount: number | null
  amountPaid: number | null
  balanceDue: number | null
  canCreateInvoice: boolean
}

/* ─── Auth guard ─── */
async function guardOnboardingAccess() {
  const session = await getSession()
  if (!session || !await hasPermissionForUser(session.userId, session.role as UserRole, "onboarding")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }
  return null
}

/* ─── GET: list onboarding records ─── */
export async function GET() {
  const denied = await guardOnboardingAccess()
  if (denied) return denied

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ records: [] })
  }

  try {
    const { data, error } = await supabase
      .from("onboarding")
      .select("*")
      .order("created_at", { ascending: false })

    if (error) {
      console.error("[Supabase Onboarding GET Error]", error)
      return NextResponse.json({ error: "Failed to fetch onboarding records" }, { status: 500 })
    }

    const leadIds = [...new Set((data || []).map((row) => row.lead_id).filter(Boolean))]
    let businessRows: Array<{ id: string; source_lead_id: string | null }> = []
    if (leadIds.length > 0) {
      const { data: businesses, error: businessError } = await supabase
        .from("businesses")
        .select("id, source_lead_id")
        .in("source_lead_id", leadIds)
      if (businessError) console.error("[Supabase Onboarding business lookup error]", businessError)
      businessRows = (businesses || []) as Array<{ id: string; source_lead_id: string | null }>
    }

    const businessIds = businessRows.map((business) => business.id)
    let quoteRows: Array<{
      id: string
      business_id: string | null
      quote_number: string
      status: string
      total_amount: number | string | null
      created_at: string
    }> = []
    let invoiceRows: Array<{
      id: string
      business_id: string | null
      quote_id: string | null
      invoice_number: string
      status: string
      total_amount: number | string | null
      amount_paid: number | string | null
      balance_due: number | string | null
      created_at: string
    }> = []
    if (businessIds.length > 0) {
      const [quotesResult, invoicesResult] = await Promise.all([
        supabase
          .from("quotes")
          .select("id, business_id, quote_number, status, total_amount, created_at")
          .in("business_id", businessIds)
          .order("created_at", { ascending: false }),
        supabase
          .from("invoices")
          .select("id, business_id, quote_id, invoice_number, status, total_amount, amount_paid, balance_due, created_at")
          .in("business_id", businessIds)
          .order("created_at", { ascending: false }),
      ])
      if (quotesResult.error) console.error("[Supabase Onboarding quote lookup error]", quotesResult.error)
      if (invoicesResult.error) console.error("[Supabase Onboarding invoice lookup error]", invoicesResult.error)
      quoteRows = (quotesResult.data || []) as typeof quoteRows
      invoiceRows = (invoicesResult.data || []) as typeof invoiceRows
    }

    const businessByLead = new Map(businessRows.map((business) => [business.source_lead_id, business.id]))
    const commercialByBusiness = new Map<string, CommercialState>()
    for (const business of businessRows) {
      const quotes = quoteRows.filter((quote) => quote.business_id === business.id)
      const invoices = invoiceRows.filter((invoice) => invoice.business_id === business.id)
      const quote = quotes.find((candidate) => candidate.status === "ACCEPTED") || quotes[0] || null
      const invoice = invoices.find((candidate) =>
        ["ISSUED", "PARTIALLY_PAID", "OVERDUE"].includes(candidate.status)
        && Number(candidate.balance_due || 0) > 0
      ) || invoices[0] || null
      commercialByBusiness.set(business.id, {
        businessId: business.id,
        quoteId: quote?.id || null,
        quoteNumber: quote?.quote_number || null,
        quoteStatus: quote?.status || null,
        invoiceId: invoice?.id || null,
        invoiceNumber: invoice?.invoice_number || null,
        invoiceStatus: invoice?.status || null,
        invoiceCount: invoices.length,
        totalAmount: invoice ? Number(invoice.total_amount) : quote ? Number(quote.total_amount) : null,
        amountPaid: invoice ? Number(invoice.amount_paid) : null,
        balanceDue: invoice ? Number(invoice.balance_due) : null,
        canCreateInvoice: invoices.length === 0 && quote?.status === "ACCEPTED",
      })
    }

    const records = (data || []).map((row) => {
      const businessId = businessByLead.get(row.lead_id) || null
      const commercial = businessId
        ? commercialByBusiness.get(businessId)
        : undefined
      return {
      id: row.id,
      leadId: row.lead_id,
      fullName: row.full_name,
      businessName: row.business_name,
      email: row.email,
      phone: row.phone,
      productInterest: row.product_interest,
      status: row.status,
      setupQuestionsSent: row.setup_questions_sent,
      clientResponses: row.client_responses || {},
      documents: row.documents || [],
      signatureUrl: row.signature_url || "",
      notes: row.notes || "",
      accessDetails: row.access_details || null,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
        businessId,
        commercial: commercial || {
          businessId: null,
          quoteId: null,
          quoteNumber: null,
          quoteStatus: null,
          invoiceId: null,
          invoiceNumber: null,
          invoiceStatus: null,
          invoiceCount: 0,
          totalAmount: null,
          amountPaid: null,
          balanceDue: null,
          canCreateInvoice: false,
        },
      }
    })

    return NextResponse.json({ records })
  } catch {
    return NextResponse.json({ error: "Failed to fetch onboarding records" }, { status: 500 })
  }
}

/* ─── POST: create onboarding record & send questions ─── */
export async function POST(request: Request) {
  const denied = await guardOnboardingAccess()
  if (denied) return denied

  try {
    const body = await request.json()
    const { leadId, fullName, businessName, email, phone, productInterest, message } = body

    if (!leadId || !fullName || !email || !phone) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 })
    }

    // Which Store Setup template to seed. Refined below from the linked
    // business's own type once we have looked it up.
    let storeSetupSource: string = productInterest || "retail"

    const recordId = crypto.randomUUID()
    const now = new Date().toISOString()

    const record: OnboardingRecord = {
      id: recordId,
      leadId,
      fullName,
      businessName: businessName || "",
      email,
      phone,
      productInterest: productInterest || "retail",
      status: "Pending",
      setupQuestionsSent: true,
      clientResponses: {},
      documents: [],
      signatureUrl: "",
      notes: "",
      createdAt: now,
      updatedAt: now,
    }

    // Save to Supabase
    if (isSupabaseConfigured()) {
      const { error } = await supabase.from("onboarding").insert({
        id: recordId,
        lead_id: leadId,
        full_name: fullName,
        business_name: businessName || "",
        email,
        phone,
        product_interest: productInterest || "retail",
        status: "Pending",
        setup_questions_sent: true,
        client_responses: {},
        documents: [],
        signature_url: "",
        notes: "",
        created_at: now,
        updated_at: now,
      })
      if (error) {
        console.error("[Supabase Onboarding Insert Error]", error)
        return NextResponse.json({ error: "Failed to create onboarding record" }, { status: 500 })
      }

      // Also start onboarding on the linked business if it is still a PROSPECT
      const { data: linked } = await supabase
        .from("businesses")
        .select("id, status, business_type, industry")
        .eq("source_lead_id", leadId)
        .single()
      if (linked?.id) {
        // Prefer the business's own type so the Store Setup template matches.
        storeSetupSource = (linked.business_type as string) || (linked.industry as string) || storeSetupSource
        if (linked.status === "PROSPECT") {
          const session = await getSession()
          const ctx = auditContextFromSession(session, request)
          await initiateOnboarding(linked.id, ctx)
        }
      }
    }

    // Send email with setup questions — derived from the SAME Store Setup
    // template the client's onboarding form renders.
    const setupQuestions = generateSetupQuestions(storeSetupSource)
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || ""
    const formLink = `${baseUrl}/onboarding/${recordId}`.replace(/\/$/, "")

    const welcomeTpl = await renderEmailTemplate("onboarding_welcome", {
      fullName,
      setupQuestions,
      formLink,
    })
    const emailText = message
      ? `${message}\n\nComplete your onboarding form:\n${formLink}`
      : welcomeTpl.text
    const emailHtml = brandedEmailHtml(
      `<h1 style="font-size:20px;font-weight:700;color:#111827;margin:0 0 16px;">Welcome to MartPoint</h1>
       <div style="font-size:15px;line-height:1.6;color:#374151;background:#f9fafb;padding:16px;border-radius:8px;margin:0 0 24px;">${escapeHtml(emailText).replace(/\n/g, "<br>")}</div>
       <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto;"><tr><td style="border-radius:8px;background-color:#0057FF;text-align:center;"><a href="${formLink}" style="display:inline-block;padding:14px 32px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px;">Complete Onboarding Form</a></td></tr></table>`,
      { eyebrow: "Onboarding", title: "Welcome to MartPoint", signoff: "MartPoint Team" }
    )

    const emailSent = await sendEmail({
      to: email,
      subject: welcomeTpl.subject,
      text: emailText,
      html: emailHtml,
      replyTo: REPLY_TO.sales,
    })

    record.setupQuestionsSent = emailSent
    if (isSupabaseConfigured()) {
      await supabase.from("onboarding").update({ setup_questions_sent: emailSent }).eq("id", recordId)
    }

    // WhatsApp notification (if configured)
    const waPhoneId = process.env.WHATSAPP_PHONE_ID
    const waToken = process.env.WHATSAPP_ACCESS_TOKEN
    if (waPhoneId && waToken && phone) {
      try {
        const cleanPhone = phone.replace(/\D/g, "")
        if (cleanPhone.length >= 10) {
          await fetch(`https://graph.facebook.com/v18.0/${waPhoneId}/messages`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${waToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              messaging_product: "whatsapp",
              recipient_type: "individual",
              to: `+${cleanPhone}`,
              type: "text",
              text: {
                body: `Welcome to MartPoint, ${fullName}!\n\nTo set up your system, we need a few details:\n\n${setupQuestions}\n\nPlease reply here or check your email for the full onboarding form.`,
              },
            }),
          })
        }
      } catch (err) {
        console.error("WhatsApp onboarding notification failed:", err)
      }
    }

    return NextResponse.json({ success: true, record, emailSent })
  } catch {
    return NextResponse.json({ error: "Failed to initiate onboarding" }, { status: 500 })
  }
}

/* ─── PUT: update onboarding record ─── */
export async function PUT(request: Request) {
  const denied = await guardOnboardingAccess()
  if (denied) return denied

  try {
    const body = await request.json()
    const { id, status, notes, clientResponses, documents, signatureUrl, resendForm } = body

    if (!id) {
      return NextResponse.json({ error: "Onboarding ID is required" }, { status: 400 })
    }

    if (!isSupabaseConfigured()) {
      return NextResponse.json({ error: "Supabase not configured" }, { status: 500 })
    }

    if (status === "Completed") {
      const { data: onboardingRecord, error: onboardingLookupError } = await supabase
        .from("onboarding")
        .select("business_id,lead_id")
        .eq("id", id)
        .maybeSingle()
      if (onboardingLookupError || !onboardingRecord) {
        return NextResponse.json({ error: "Could not verify the business consent record." }, { status: 503 })
      }
      let consentQuery = supabase.from("businesses").select("id,merchant_policies_accepted_at,merchant_terms_version,merchant_acceptable_use_version,merchant_business_activities")
      if (onboardingRecord.business_id) consentQuery = consentQuery.eq("id", onboardingRecord.business_id)
      else consentQuery = consentQuery.eq("source_lead_id", onboardingRecord.lead_id)
      const { data: consentBusiness, error: consentError } = await consentQuery.maybeSingle()
      if (consentError || !consentBusiness) {
        return NextResponse.json({ error: "Could not verify the business consent record." }, { status: 503 })
      }
      if (!consentBusiness.merchant_policies_accepted_at || !consentBusiness.merchant_terms_version || !consentBusiness.merchant_acceptable_use_version) {
        return NextResponse.json({ error: "The business must accept the Terms of Service and Merchant Acceptable Use Policy in its onboarding portal before activation." }, { status: 409 })
      }
      const activities = (consentBusiness.merchant_business_activities || {}) as Partial<Record<MerchantActivityKey, boolean>>
      const { data: verificationRows, error: verificationError } = await supabase.from("business_verification_documents")
        .select("document_key")
        .eq("business_id", consentBusiness.id)
        .neq("status", "rejected")
      if (verificationError) return NextResponse.json({ error: "Could not verify required business documents." }, { status: 503 })
      const present = new Set((verificationRows || []).map((row) => row.document_key))
      if (requiredMerchantDocuments(activities).some((key) => !present.has(key))) {
        return NextResponse.json({ error: "The business must upload its required identity and sector compliance documents in the onboarding portal before activation." }, { status: 409 })
      }
    }

    if (resendForm) {
      const { data: rec, error: recErr } = await supabase
        .from("onboarding")
        .select("*")
        .eq("id", id)
        .single()
      if (recErr || !rec) {
        return NextResponse.json({ error: "Record not found" }, { status: 404 })
      }

      const baseUrl = (process.env.NEXT_PUBLIC_BASE_URL || "").replace(/\/$/, "")
      const formLink = `${baseUrl}/onboarding/${rec.id}`
      const welcomeTpl = await renderEmailTemplate("onboarding_welcome", {
        fullName: rec.full_name,
        setupQuestions: generateSetupQuestions((rec.product_interest as string) || "retail"),
        formLink,
      })
      const emailHtml = `<div style="font-family:sans-serif;max-width:600px">
        <h2 style="color:#0057FF">Welcome to MartPoint</h2>
        <div style="background:#f8fafc;padding:16px;border-radius:8px;margin:16px 0">${String(welcomeTpl.text).replace(/\n/g, "<br>")}</div>
        <p><a href="${formLink}" style="color:#0057FF">Complete Onboarding Form</a></p>
        <p>Best regards,<br>MartPoint Team</p>
      </div>`

      const emailSent = await sendEmail({
        to: rec.email as string,
        subject: welcomeTpl.subject,
        text: welcomeTpl.text,
        html: emailHtml,
        replyTo: REPLY_TO.sales,
      })

      await supabase
        .from("onboarding")
        .update({ setup_questions_sent: emailSent, updated_at: new Date().toISOString() })
        .eq("id", id)

      return NextResponse.json({ success: true, emailSent })
    }

    const updateData: Record<string, unknown> = { updated_at: new Date().toISOString() }
    if (status) updateData.status = status
    if (notes !== undefined) updateData.notes = notes
    if (clientResponses !== undefined) updateData.client_responses = clientResponses
    if (documents !== undefined) updateData.documents = documents
    if (signatureUrl !== undefined) updateData.signature_url = signatureUrl

    const { data, error } = await supabase
      .from("onboarding")
      .update(updateData)
      .eq("id", id)
      .select()
      .single()

    if (error || !data) {
      console.error("[Supabase Onboarding Update Error]", error)
      return NextResponse.json({ error: "Update failed" }, { status: 500 })
    }

    // Sync linked business status to the onboarding record lifecycle
    if (status && isSupabaseConfigured() && (data.lead_id || data.business_id)) {
      const businessQuery = supabase.from("businesses").select("id, status")
      const { data: linked } = data.business_id
        ? await businessQuery.eq("id", data.business_id).maybeSingle()
        : await businessQuery.eq("source_lead_id", data.lead_id).maybeSingle()
      if (linked?.id) {
        const businessUpdate: Record<string, unknown> = { updated_at: new Date().toISOString() }
        if (status === "Completed") {
          businessUpdate.status = "ACTIVE"
          businessUpdate.onboarding_progress = 100
        } else if (status === "In Progress") {
          businessUpdate.status = "ONBOARDING"
        } else if (status === "Rejected") {
          businessUpdate.status = "INACTIVE"
        } else if (status === "Pending" && linked.status !== "ACTIVE") {
          businessUpdate.status = "ONBOARDING"
        }
        if (businessUpdate.status) {
          await supabase.from("businesses").update(businessUpdate).eq("id", linked.id)
        }
      }
    }

    return NextResponse.json({ success: true, record: data })
  } catch {
    return NextResponse.json({ error: "Failed to update onboarding" }, { status: 500 })
  }
}

/* ─── DELETE ─── */
export async function DELETE(request: Request) {
  const denied = await guardOnboardingAccess()
  if (denied) return denied

  try {
    const { searchParams } = new URL(request.url)
    const id = searchParams.get("id")

    if (!id) {
      return NextResponse.json({ error: "Onboarding ID is required" }, { status: 400 })
    }

    if (!isSupabaseConfigured()) {
      return NextResponse.json({ error: "Supabase not configured" }, { status: 500 })
    }

    const { error } = await supabase.from("onboarding").delete().eq("id", id)

    if (error) {
      console.error("[Supabase Onboarding Delete Error]", error)
      return NextResponse.json({ error: "Delete failed" }, { status: 500 })
    }

    return NextResponse.json({ success: true })
  } catch {
    return NextResponse.json({ error: "Failed to delete onboarding record" }, { status: 500 })
  }
}


