import crypto from "crypto"
import { supabase, isSupabaseConfigured } from "./supabase"
import { hashToken } from "./crypto"
import { sendEmail, REPLY_TO } from "./email"
import { renderEmailTemplate } from "./email-templates"
import { recordStatusHistory, sendApplicationStatusEmail } from "./partners"
import { uploadPartnerDocument, createSignedDocUrl } from "./partner-documents"
import { verifyPartnerPayout, verificationProfileFields, saveSubmittedPayoutProfile } from "./partner-payout-verification"
import { publicUrl } from "./public-url"

export interface ComplianceDocWithToken {
  id: string
  document_type: string
  verification_status: string
  storage_path: string | null
  original_filename: string | null
  mime_type: string | null
  file_size: number | null
  required: boolean
  uploaded_at: string | null
  verified_at: string | null
  verified_by: string | null
  notes: string | null
  submittedFields?: Record<string, string>
  signedUrl: string | null
  latestToken: {
    hash: string
    expiresAt: string
    usedAt: string | null
  } | null
}

function now() {
  return new Date().toISOString()
}

function tokenExpiry() {
  return new Date(Date.now() + 1000 * 60 * 60 * 24 * 7).toISOString() // 7 days
}

function generateToken() {
  const token = crypto.randomBytes(8).toString("hex")
  return { token, hash: hashToken(token) }
}

export async function listApplicationComplianceDocuments(applicationId: string): Promise<ComplianceDocWithToken[]> {
  if (!isSupabaseConfigured()) return []

  const { data: docs, error } = await supabase
    .from("partner_documents")
    .select("*")
    .eq("application_id", applicationId)
    .order("uploaded_at", { ascending: false })

  if (error || !docs) return []

  // Keep only the latest row per document type so duplicate requests do not inflate the count.
  const deduped = new Map<string, Record<string, unknown>>()
  for (const d of docs as Record<string, unknown>[]) {
    const docType = d.document_type as string
    const existing = deduped.get(docType)
    if (!existing) {
      deduped.set(docType, d)
      continue
    }
    const newTime = (d.uploaded_at as string) || ""
    const oldTime = (existing.uploaded_at as string) || ""
    if (newTime > oldTime) {
      deduped.set(docType, d)
    }
  }

  const rows = await Promise.all(
    Array.from(deduped.values()).map(async (d) => {
      const { data: tokens } = await supabase
        .from("partner_document_upload_tokens")
        .select("token_hash, expires_at, used_at")
        .eq("partner_document_id", d.id as string)
        .order("created_at", { ascending: false })
        .limit(1)

      const latest = (tokens || [])[0] as Record<string, unknown> | undefined
      const signedUrl = d.storage_path
        ? await createSignedDocUrl(d.storage_path as string, 300)
        : null

      return {
        id: d.id as string,
        document_type: d.document_type as string,
        verification_status: d.verification_status as string,
        storage_path: (d.storage_path as string) || null,
        original_filename: (d.original_filename as string) || null,
        mime_type: (d.mime_type as string) || null,
        file_size: (d.file_size as number) || null,
        required: Boolean(d.required),
        uploaded_at: (d.uploaded_at as string) || null,
        verified_at: (d.verified_at as string) || null,
        verified_by: (d.verified_by as string) || null,
        notes: (d.notes as string) || null,
        submittedFields: (d.submitted_fields as Record<string, string>) || {},
        signedUrl,
        latestToken: latest
          ? {
              hash: latest.token_hash as string,
              expiresAt: latest.expires_at as string,
              usedAt: (latest.used_at as string) || null,
            }
          : null,
      }
    })
  )

  return rows
}

export async function requestApplicationComplianceDocuments(
  applicationId: string,
  documentTypes: string[],
  adminUserId: string,
  adminName?: string | null
): Promise<{ ok: boolean; error?: string; docs?: ComplianceDocWithToken[] }> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Database not configured" }
  if (!documentTypes.length) return { ok: false, error: "No document types selected" }

  const { data: app, error: appErr } = await supabase
    .from("partner_applications")
    .select("id, reference_number, full_name, business_name, email, status, required_compliance_documents")
    .eq("id", applicationId)
    .single()

  if (appErr || !app) return { ok: false, error: "Application not found" }

  const existingSet = new Set((app.required_compliance_documents as string[]) || [])
  const requested: ComplianceDocWithToken[] = []
  const documentLinks: { docType: string; uploadUrl: string }[] = []
  let lastTokenError: string | null = null

  for (const docType of documentTypes) {
    // Reuse the latest doc of this type if it is still open for re-request, otherwise skip.
    const { data: existing } = await supabase
      .from("partner_documents")
      .select("id, verification_status")
      .eq("application_id", applicationId)
      .eq("document_type", docType)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()

    let docId: string
    let isNewDoc = false
    let isAlreadyRequested = false
    if (existing) {
      const status = existing.verification_status as string
      if (status !== "REQUESTED" && status !== "REJECTED") {
        // Already submitted/under review/verified — do not create another request.
        continue
      }
      if (status === "REQUESTED") {
        isAlreadyRequested = true
      }
      docId = existing.id as string
    } else {
      const { data: created, error: insertErr } = await supabase
        .from("partner_documents")
        .insert({
          application_id: applicationId,
          document_type: docType,
          verification_status: "REQUESTED",
          storage_path: "",
          original_filename: "",
          mime_type: "",
          file_size: 0,
          required: true,
          requested_by: adminUserId,
          uploaded_at: now(),
        })
        .select()
        .single()
      if (insertErr || !created) continue
      docId = created.id as string
      isNewDoc = true
    }

    if (isAlreadyRequested) {
      // Already active with a pending link; admin should use Resend for a fresh token.
      continue
    }

    const { token, hash } = generateToken()
    const expiresAt = tokenExpiry()
    const { data: tokenRow, error: tokenErr } = await supabase
      .from("partner_document_upload_tokens")
      .insert({
        partner_document_id: docId,
        token_hash: hash,
        email: (app.email as string).toLowerCase(),
        expires_at: expiresAt,
        created_by: adminUserId,
      })
      .select()
      .single()

    if (tokenErr || !tokenRow) {
      lastTokenError = tokenErr?.message || `Failed to create upload token for ${docType}`
      console.error("[compliance] upload token insert failed:", { docType, error: tokenErr })
      if (isNewDoc) {
        await supabase.from("partner_documents").delete().eq("id", docId)
      }
      continue
    }

    if (existing && existing.verification_status === "REJECTED") {
      await supabase
        .from("partner_documents")
        .update({ verification_status: "REQUESTED", updated_at: now() })
        .eq("id", docId)
    }

    const uploadUrl = publicUrl(`/partners/upload-compliance?token=${encodeURIComponent(token)}`)

    requested.push({
      id: docId,
      document_type: docType,
      verification_status: "REQUESTED",
      storage_path: null,
      original_filename: null,
      mime_type: null,
      file_size: null,
      required: true,
      uploaded_at: null,
      verified_at: null,
      verified_by: null,
      notes: null,
      signedUrl: null,
      latestToken: { hash, expiresAt, usedAt: null },
    })

    documentLinks.push({ docType, uploadUrl })
    existingSet.add(docType)
  }

  // Send one branded email with all upload links, regardless of how many documents were requested.
  if (documentLinks.length === 0) {
    return { ok: false, error: lastTokenError || "Selected documents are already requested or have already been submitted/verified" }
  }

  const fullName = (app.full_name as string) || (app.business_name as string) || "there"
  const reference = app.reference_number as string

  const documentsTextBlock = documentLinks
    .map(({ docType, uploadUrl }) => `- ${docType}: ${uploadUrl}`)
    .join("\n")

  const documentsBlock = documentLinks
    .map(({ docType, uploadUrl }) => `<tr><td style="padding:0 0 16px;"><p style="font-size:15px; line-height:1.5; margin:0 0 8px; color:#374151;"><strong>${docType}</strong></p><table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td style="border-radius:8px; background-color:#0057FF; text-align:center;"><a href="${uploadUrl}" target="_blank" style="display:inline-block; padding:12px 24px; font-size:14px; font-weight:600; color:#ffffff; text-decoration:none; border-radius:8px;">Upload ${docType}</a></td></tr></table></td></tr>`)
    .join("")

  const tpl = await renderEmailTemplate("compliance_docs_request", {
    fullName,
    reference,
    documentsTextBlock,
    documentsBlock,
  })
  await sendEmail({ to: app.email as string, subject: tpl.subject, text: tpl.text, html: tpl.html, replyTo: REPLY_TO.partners })

  // Requesting compliance documents moves the application to COMPLIANCE_REQUIRED
  // so the status always reflects that we are waiting on the applicant.
  const previousStatus = (app.status as string) || null
  await supabase
    .from("partner_applications")
    .update({
      required_compliance_documents: Array.from(existingSet),
      status: "COMPLIANCE_REQUIRED",
      updated_at: now(),
    })
    .eq("id", applicationId)

  const requestedDocTypes = documentLinks.map(({ docType }) => docType)

  if (previousStatus && previousStatus !== "COMPLIANCE_REQUIRED") {
    await recordStatusHistory(
      applicationId,
      null,
      previousStatus,
      "COMPLIANCE_REQUIRED",
      `Compliance documents requested: ${requestedDocTypes.join(", ")}`,
      adminUserId,
      { changedByName: adminName }
    )
    await sendApplicationStatusEmail(
      app.email as string,
      (app.full_name as string) || (app.business_name as string) || "there",
      app.reference_number as string,
      "COMPLIANCE_REQUIRED",
      previousStatus,
      `Please submit: ${requestedDocTypes.join(", ")}`
    )
  }

  return { ok: true, docs: requested }
}

export async function resendComplianceUploadToken(
  docId: string,
  adminUserId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Database not configured" }

  const { data: doc, error } = await supabase
    .from("partner_documents")
    .select("id, application_id, document_type, verification_status")
    .eq("id", docId)
    .single()

  if (error || !doc) return { ok: false, error: "Document not found" }
  if (doc.verification_status === "VERIFIED" || doc.verification_status === "APPROVED") {
    return { ok: false, error: "Document is already verified" }
  }

  const { data: app, error: appErr } = await supabase
    .from("partner_applications")
    .select("reference_number, full_name, business_name, email")
    .eq("id", doc.application_id as string)
    .single()

  if (appErr || !app) return { ok: false, error: "Applicant not found" }

  const email = (app.email as string) || ""
  if (!email) return { ok: false, error: "Applicant email not found" }

  const { token, hash } = generateToken()
  const { error: tokenErr } = await supabase.from("partner_document_upload_tokens").insert({
    partner_document_id: docId,
    token_hash: hash,
    email: email.toLowerCase(),
    expires_at: tokenExpiry(),
    created_by: adminUserId,
  })

  if (tokenErr) return { ok: false, error: "Failed to create upload token" }

  const uploadUrl = publicUrl(`/partners/upload-compliance?token=${encodeURIComponent(token)}`)
  const tpl = await renderEmailTemplate("compliance_doc_reminder", {
    fullName: (app.full_name as string) || (app.business_name as string) || "there",
    reference: (app.reference_number as string) || "",
    docType: doc.document_type as string,
    uploadUrl,
  })
  await sendEmail({ to: email, subject: tpl.subject, text: tpl.text, html: tpl.html, replyTo: REPLY_TO.partners })

  return { ok: true }
}

export async function verifyApplicationComplianceDocument(
  docId: string,
  status: "VERIFIED" | "APPROVED" | "REJECTED" | "UNDER_REVIEW",
  notes: string,
  adminUserId: string,
  adminName?: string | null
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) return { ok: false, error: "This service is temporarily unavailable. Please try again later." }

  const { data: doc, error: docErr } = await supabase
    .from("partner_documents")
    .select("id, application_id, document_type, verification_status")
    .eq("id", docId)
    .single()

  if (docErr || !doc) return { ok: false, error: "Document not found" }

  const { data: app, error: appErr } = await supabase
    .from("partner_applications")
    .select("reference_number, full_name, business_name, email, status")
    .eq("id", doc.application_id as string)
    .single()

  if (appErr || !app) return { ok: false, error: "Application not found" }

  const updates: Record<string, unknown> = {
    verification_status: status,
    notes: notes || null,
    updated_at: now(),
    verified_at: ["VERIFIED", "APPROVED"].includes(status) ? now() : null,
    verified_by: ["VERIFIED", "APPROVED"].includes(status) ? adminUserId : null,
  }

  const { error } = await supabase.from("partner_documents").update(updates).eq("id", docId)
  if (error) return { ok: false, error: "Failed to update document" }

  await recordStatusHistory(
    doc.application_id as string,
    null,
    app.status as string,
    app.status as string,
    `Compliance document "${doc.document_type}" marked ${status.replace(/_/g, " ").toLowerCase()}${notes ? ` — ${notes}` : ""}`,
    adminUserId,
    { changedByName: adminName, eventType: "DOCUMENT_REVIEW" }
  )

  const email = (app.email as string) || ""
  if (email) {
    const statusLabel =
      status === "VERIFIED"
        ? "Verified"
        : status === "APPROVED"
          ? "Approved"
          : status === "REJECTED"
            ? "Rejected — please submit a revised document"
            : "Under review"

    const notesTextBlock = notes ? `\n\nNotes: ${notes}` : ""
    const notesHtmlBlock = notes
      ? `<p style="font-size:14px; color:#6b7280; margin:12px 0 0;">Notes: ${notes}</p>`
      : ""

    const fullName = (app.full_name as string) || (app.business_name as string) || "there"
    try {
      const tpl = await renderEmailTemplate("compliance_doc_status_update", {
        fullName,
        reference: (app.reference_number as string) || "",
        docType: doc.document_type as string,
        statusLabel,
        notesTextBlock,
        notesHtmlBlock,
      })
      await sendEmail({ to: email, subject: tpl.subject, text: tpl.text, html: tpl.html, replyTo: REPLY_TO.partners })
    } catch (err) {
      console.error("[compliance] failed to send status update email:", err)
    }
  }

  return { ok: true }
}

export async function getComplianceDocumentByToken(token: string): Promise<{
  ok: boolean
  error?: string
  doc?: {
    id: string
    document_type: string
    status: string
    reference: string
    applicantName: string
    isBankDetails: boolean
  }
}> {
  if (!isSupabaseConfigured()) return { ok: false, error: "This service is temporarily unavailable. Please try again later." }

  const hash = hashToken(token)

  const { data: tokenRow, error } = await supabase
    .from("partner_document_upload_tokens")
    .select("*")
    .eq("token_hash", hash)
    .single()

  if (error || !tokenRow) {
    console.warn("[compliance] token lookup failed:", { tokenLength: token.length, hash, dbError: error?.message })
    return { ok: false, error: "This upload link is invalid or has expired. Please request a new one." }
  }

  if (tokenRow.used_at) return { ok: false, error: "This upload link has already been used. Please request a new one." }
  if (tokenRow.expires_at && tokenRow.expires_at < now()) return { ok: false, error: "This upload link has expired. Please request a new one." }

  const { data: doc, error: docErr } = await supabase
    .from("partner_documents")
    .select("*")
    .eq("id", tokenRow.partner_document_id as string)
    .single()

  if (docErr || !doc) {
    console.warn("[compliance] document lookup failed:", { tokenLength: token.length, hash, dbError: docErr?.message })
    return { ok: false, error: "This upload link is invalid or has expired. Please request a new one." }
  }

  if (doc.verification_status === "VERIFIED" || doc.verification_status === "APPROVED") {
    return { ok: false, error: "This document has already been submitted and verified." }
  }

  const applicationId = doc.application_id as string
  const { data: app, error: appErr } = await supabase
    .from("partner_applications")
    .select("reference_number, full_name, business_name")
    .eq("id", applicationId)
    .single()

  if (appErr || !app) {
    console.warn("[compliance] application lookup failed:", { tokenLength: token.length, hash, dbError: appErr?.message })
    return { ok: false, error: "Invalid or expired upload link" }
  }

  return {
    ok: true,
    doc: {
      id: doc.id as string,
      document_type: doc.document_type as string,
      status: doc.verification_status as string,
      reference: (app.reference_number as string) || "",
      applicantName: (app.full_name as string) || (app.business_name as string) || "",
      isBankDetails: /bank/i.test(String(doc.document_type)),
    },
  }
}

export async function submitComplianceBankDetailsByToken(token: string, input: {
  taxReference?: string
  bankCode?: string
  bankName: string
  accountName: string
  accountNumber: string
}): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) return { ok: false, error: "This service is temporarily unavailable. Please try again later." }
  const bankName = input.bankName.trim()
  const accountName = input.accountName.trim()
  const accountNumber = input.accountNumber.replace(/\s/g, "")
  if (bankName.length < 2 || bankName.length > 120) return { ok: false, error: "Enter the bank name" }
  if (accountName.length < 2 || accountName.length > 160) return { ok: false, error: "Enter the account holder name" }
  if (!/^\d{9,17}$/.test(accountNumber)) return { ok: false, error: "Enter a valid account number" }

  const { data: tokenRow } = await supabase.from("partner_document_upload_tokens")
    .select("id, partner_document_id, used_at, expires_at").eq("token_hash", hashToken(token)).single()
  if (!tokenRow || tokenRow.used_at || (tokenRow.expires_at && tokenRow.expires_at < now())) {
    return { ok: false, error: "This compliance link is invalid, expired, or already used. Please request a new one." }
  }
  const { data: doc } = await supabase.from("partner_documents").select("id, application_id, document_type, verification_status")
    .eq("id", tokenRow.partner_document_id).single()
  if (!doc || !/bank/i.test(String(doc.document_type))) return { ok: false, error: "This request does not accept bank details" }
  if (["VERIFIED", "APPROVED"].includes(String(doc.verification_status))) return { ok: false, error: "This request has already been approved" }

  const { data: application } = await supabase.from("partner_applications")
    .select("business_name,full_name,registration_number").eq("id", doc.application_id).single()
  if (!application) return { ok: false, error: "Could not load the registered business details." }
  const verification = await verifyPartnerPayout({ bankCode: input.bankCode || "", accountNumber,
    legalName: String(application.business_name || application.full_name || ""), registrationNumber: String(application.registration_number || ""), taxReference: input.taxReference || "" })
  const verifiedFields = { bankName: verification.bankName || bankName, accountName: verification.accountName || accountName, accountNumber,
    bankCode: input.bankCode || "", taxReference: verification.taxReference, bankVerificationStatus: verification.bankStatus,
    taxVerificationStatus: verification.taxStatus, verificationCheckedAt: verification.checkedAt, verificationFingerprint: verification.fingerprint }
  const { data: partner } = await supabase.from("partners").select("id").eq("application_id", doc.application_id).maybeSingle()
  if (partner) {
    try {
      await saveSubmittedPayoutProfile(String(partner.id), { bank_name: verifiedFields.bankName, account_name: verifiedFields.accountName,
        account_number: accountNumber, tax_reference: verification.taxReference, ...verificationProfileFields(verification), updated_at: now() })
    } catch (cause) { return { ok: false, error: cause instanceof Error ? cause.message : "Could not save payout verification." } }
  }
  const { error } = await supabase.from("partner_documents").update({
    submitted_fields: verifiedFields,
    original_filename: "Bank details submitted securely",
    mime_type: "application/json",
    file_size: 0,
    storage_path: "",
    verification_status: verification.bankStatus === "VERIFIED" ? "VERIFIED" : "SUBMITTED",
    verified_at: verification.bankStatus === "VERIFIED" ? verification.checkedAt : null,
    notes: verification.message,
    uploaded_at: now(),
    updated_at: now(),
  }).eq("id", doc.id)
  if (error) return { ok: false, error: "Could not submit bank details" }
  await supabase.from("partner_document_upload_tokens").update({ used_at: now(), updated_at: now() }).eq("id", tokenRow.id)
  return { ok: true }
}

export async function submitComplianceDocumentByToken(
  token: string,
  file: { name: string; type: string; size: number; arrayBuffer: () => Promise<ArrayBuffer> }
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) return { ok: false, error: "This service is temporarily unavailable. Please try again later." }

  const hash = hashToken(token)

  const { data: tokenRow, error } = await supabase
    .from("partner_document_upload_tokens")
    .select("*")
    .eq("token_hash", hash)
    .single()

  if (error || !tokenRow) {
    console.warn("[compliance] submit token lookup failed:", { tokenLength: token.length, hash, dbError: error?.message })
    return { ok: false, error: "This upload link is invalid or has expired. Please request a new one." }
  }
  if (tokenRow.used_at) return { ok: false, error: "This upload link has already been used. Please request a new one." }
  if (tokenRow.expires_at && tokenRow.expires_at < now()) return { ok: false, error: "This upload link has expired. Please request a new one." }

  const { data: doc, error: docErr } = await supabase
    .from("partner_documents")
    .select("*")
    .eq("id", tokenRow.partner_document_id as string)
    .single()

  if (docErr || !doc) {
    console.warn("[compliance] submit document lookup failed:", { tokenLength: token.length, hash, dbError: docErr?.message })
    return { ok: false, error: "This upload link is invalid or has expired. Please request a new one." }
  }

  const applicationId = doc.application_id as string

  const fileBytes = Buffer.from(await file.arrayBuffer())
  const upload = await uploadPartnerDocument(applicationId, file.name, file.type, fileBytes)
  if (!upload.ok || !upload.doc) {
    return { ok: false, error: upload.error || "Upload failed. Please try again or contact support." }
  }

  const { error: updateErr } = await supabase
    .from("partner_documents")
    .update({
      storage_path: upload.doc.storagePath,
      original_filename: upload.doc.originalFilename,
      mime_type: upload.doc.mimeType,
      file_size: upload.doc.fileSize,
      verification_status: "SUBMITTED",
      uploaded_at: now(),
      updated_at: now(),
    })
    .eq("id", doc.id as string)

  if (updateErr) {
    console.error("[compliance] partner_documents update failed:", { docId: doc.id, error: updateErr })
    return { ok: false, error: "We couldn't save your document. Please try again or contact support." }
  }

  await supabase
    .from("partner_document_upload_tokens")
    .update({ used_at: now(), updated_at: now() })
    .eq("id", tokenRow.id as string)

  // Notify the applicant that the document was received.
  const { data: app } = await supabase
    .from("partner_applications")
    .select("reference_number, full_name, business_name, email, status")
    .eq("id", applicationId)
    .single()

  if (app) {
    await recordStatusHistory(
      applicationId,
      null,
      app.status as string,
      app.status as string,
      `Compliance document "${doc.document_type}" submitted by applicant`,
      null,
      {
        changedByName: (app.full_name as string) || (app.business_name as string) || "Applicant",
        eventType: "DOCUMENT_SUBMITTED",
      }
    )
  }

  if (app?.email) {
    const fullName = (app.full_name as string) || (app.business_name as string) || "there"
    try {
      const tpl = await renderEmailTemplate("compliance_doc_submitted", {
        fullName,
        reference: (app.reference_number as string) || "",
        docType: doc.document_type as string,
      })
      await sendEmail({ to: app.email as string, subject: tpl.subject, text: tpl.text, html: tpl.html, replyTo: REPLY_TO.partners })
    } catch (err) {
      console.error("[compliance] failed to send submission confirmation email:", err)
    }
  }

  return { ok: true }
}

/* ───────────────────────────  Compliance scoring  ─────────────────────────── */

export function deriveComplianceScoreAndStatus(
  docs: { verification_status: string; required?: boolean }[]
): { score: number | null; status: string; label: string; interpretation: string } {
  const required = docs.filter((d) => d.required !== false)
  if (required.length === 0) {
    return { score: null, status: "NOT_REQUIRED", label: "Not Required", interpretation: "No compliance documents are required for this partner." }
  }

  const ok = required.filter((d) => d.verification_status === "VERIFIED" || d.verification_status === "APPROVED").length
  const rejectedOrExpired = required.some((d) => d.verification_status === "REJECTED" || d.verification_status === "EXPIRED")
  const pending = required.some((d) => !["VERIFIED", "APPROVED", "REJECTED", "EXPIRED"].includes(d.verification_status))

  const score = Math.round((ok / required.length) * 100)

  if (rejectedOrExpired) {
    return { score, status: "ATTENTION", label: "Needs Attention", interpretation: "One or more required documents were rejected or have expired." }
  }
  if (ok === required.length) {
    return { score: 100, status: "COMPLIANT", label: "Compliant", interpretation: "All required compliance documents are verified and approved." }
  }
  if (pending) {
    return { score, status: "PENDING", label: "Pending", interpretation: "Some required documents are still requested, submitted or under review." }
  }

  return { score, status: "PENDING", label: "Pending", interpretation: "Compliance review is in progress." }
}
