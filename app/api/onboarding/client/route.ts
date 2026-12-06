import { NextResponse } from "next/server"
import { supabase, isSupabaseConfigured } from "@/lib/supabase"
import { setOnboardingStage } from "@/lib/businesses"
import { resolveStoreSetupTemplateKey } from "@/lib/store-setup-templates"
import { MERCHANT_ACTIVITIES, requiredMerchantDocuments, type MerchantActivityKey, type MerchantVerificationDocumentKey } from "@/lib/merchant-verification"

const TERMS_VERSION = "2026-12-06"
const ACCEPTABLE_USE_VERSION = "2026-12-06"

/* ─── GET: fetch onboarding record by ID ─── */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const id = searchParams.get("id")

    if (!id) {
      return NextResponse.json({ error: "ID is required" }, { status: 400 })
    }

    if (!isSupabaseConfigured()) {
      return NextResponse.json({ error: "Database not configured" }, { status: 500 })
    }

    const { data, error } = await supabase
      .from("onboarding")
      .select("*")
      .eq("id", id)
      .single()

    if (error || !data) {
      return NextResponse.json({ error: "Record not found" }, { status: 404 })
    }

    // Find the canonical business linked to this onboarding's lead, if any.
    const businessSelect = "id, onboarding_stages, source_lead_id, business_type, industry, merchant_policies_accepted_at, merchant_terms_version, merchant_acceptable_use_version, merchant_business_activities"
    const { data: businessRow } = data.business_id
      ? await supabase.from("businesses").select(businessSelect).eq("id", data.business_id).maybeSingle()
      : await supabase.from("businesses").select(businessSelect).eq("source_lead_id", data.lead_id).maybeSingle()
    const { data: verificationDocuments } = await supabase.from("business_verification_documents")
      .select("document_key,file_name,submitted_at")
      .eq("onboarding_id", id)
      .neq("status", "rejected")

    // Store Setup template resolved from the business type, falling back to the
    // lead's product interest so older records still render a sensible form.
    const storeSetupTemplate = resolveStoreSetupTemplateKey(
      (businessRow?.business_type as string) || (businessRow?.industry as string) || data.product_interest
    )

    const record = {
      id: data.id,
      leadId: data.lead_id,
      businessId: businessRow?.id as string | undefined,
      onboardingStages: businessRow?.onboarding_stages as Record<string, unknown> | undefined,
      fullName: data.full_name,
      businessName: data.business_name,
      email: data.email,
      phone: data.phone,
      productInterest: data.product_interest,
      businessType: (businessRow?.business_type as string) || "",
      storeSetupTemplate,
      merchantPoliciesAcceptedAt: businessRow?.merchant_policies_accepted_at as string | null,
      merchantTermsVersion: businessRow?.merchant_terms_version as string | null,
      merchantAcceptableUseVersion: businessRow?.merchant_acceptable_use_version as string | null,
      businessActivities: (businessRow?.merchant_business_activities as Partial<Record<MerchantActivityKey, boolean>>) || {},
      verificationDocuments: (verificationDocuments || []).map((doc) => ({
        key: doc.document_key as MerchantVerificationDocumentKey,
        name: doc.file_name as string,
        submittedAt: doc.submitted_at as string,
      })),
      status: data.status,
      setupQuestionsSent: data.setup_questions_sent,
      clientResponses: data.client_responses || {},
      documents: data.documents || [],
      signatureUrl: data.signature_url || "",
      notes: data.notes || "",
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    }

    return NextResponse.json({ record })
  } catch {
    return NextResponse.json({ error: "Failed to fetch record" }, { status: 500 })
  }
}

/* ─── POST: update client fields ─── */
export async function POST(request: Request) {
  try {
    const body = await request.json()
    const { id, clientResponses, signatureName, documents, policyAccepted } = body

    if (!id) {
      return NextResponse.json({ error: "ID is required" }, { status: 400 })
    }

    if (!isSupabaseConfigured()) {
      return NextResponse.json({ error: "Database not configured" }, { status: 500 })
    }

    // Verify record exists
    const { data: existing } = await supabase
      .from("onboarding")
      .select("id, status, lead_id, business_id, full_name")
      .eq("id", id)
      .single()

    if (!existing) {
      return NextResponse.json({ error: "Record not found" }, { status: 404 })
    }

    const updateData: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
      client_responses: clientResponses || {},
    }

    if (signatureName) {
      updateData.signature_url = `signed-by:${signatureName}`
    }

    if (documents && Array.isArray(documents)) {
      updateData.documents = documents
    }

    // Only allow update if not already completed or rejected
    if (existing.status === "Completed" || existing.status === "Rejected") {
      return NextResponse.json({ error: "This onboarding is already finalized" }, { status: 400 })
    }

    if (policyAccepted !== true) {
      return NextResponse.json({ error: "Please accept the Terms of Service and Merchant Acceptable Use Policy to continue." }, { status: 400 })
    }

    const rawActivities = (clientResponses as Record<string, unknown> | undefined)?.businessActivities
    const businessActivities: Partial<Record<MerchantActivityKey, boolean>> = {}
    for (const { key } of MERCHANT_ACTIVITIES) {
      const value = rawActivities && typeof rawActivities === "object" ? (rawActivities as Record<string, unknown>)[key] : undefined
      if (value !== undefined && typeof value !== "boolean") {
        return NextResponse.json({ error: "Please check the business activity selections." }, { status: 400 })
      }
      businessActivities[key] = value === true
    }

    const { data: uploadedVerificationDocs, error: verificationLookupError } = await supabase
      .from("business_verification_documents")
      .select("document_key")
      .eq("onboarding_id", id)
      .neq("status", "rejected")
    if (verificationLookupError) return NextResponse.json({ error: "Could not verify uploaded compliance documents." }, { status: 503 })
    const uploadedKeys = new Set((uploadedVerificationDocs || []).map((doc) => doc.document_key))
    const missingDocuments = requiredMerchantDocuments(businessActivities).filter((key) => !uploadedKeys.has(key))
    if (missingDocuments.length > 0) {
      const labels = missingDocuments.map((key) => key === "nin_identity" ? "NIN evidence" : key === "cac_certificate" ? "CAC registration evidence" : key === "nafdac_certificate" ? "NAFDAC evidence" : key === "pcn_license" ? "PCN premises licence" : key === "son_mancap" ? "SON MANCAP evidence" : "SONCAP evidence")
      return NextResponse.json({ error: `Upload the required documents before submitting: ${labels.join(", ")}.` }, { status: 400 })
    }

    let resolvedBusinessId = (existing.business_id as string | undefined) || undefined
    if (!resolvedBusinessId && existing.lead_id) {
      const { data: businessRow, error: businessLookupError } = await supabase
        .from("businesses")
        .select("id")
        .eq("source_lead_id", existing.lead_id)
        .maybeSingle()
      if (businessLookupError) return NextResponse.json({ error: "Could not verify the business record. Please try again." }, { status: 503 })
      resolvedBusinessId = businessRow?.id as string | undefined
    }
    if (!resolvedBusinessId) {
      return NextResponse.json({ error: "This onboarding is not linked to a business record. Please contact MartPoint support." }, { status: 409 })
    }

    const acceptedAt = new Date().toISOString()
    const { error: acceptanceError } = await supabase.from("businesses").update({
      merchant_policies_accepted_at: acceptedAt,
      merchant_policies_accepted_by: String(existing.full_name || "").trim(),
      merchant_terms_version: TERMS_VERSION,
      merchant_acceptable_use_version: ACCEPTABLE_USE_VERSION,
      merchant_business_activities: businessActivities,
      updated_at: acceptedAt,
    }).eq("id", resolvedBusinessId)
    if (acceptanceError) {
      console.error("[Onboarding policy acceptance error]", acceptanceError)
      return NextResponse.json({ error: "We could not save your policy acceptance. Please try again." }, { status: 503 })
    }

    // Auto-advance to In Progress when client submits
    if (existing.status === "Pending") {
      updateData.status = "In Progress"
    }

    const { data, error } = await supabase
      .from("onboarding")
      .update(updateData)
      .eq("id", id)
      .select()
      .single()

    if (error || !data) {
      console.error("[Onboarding Client Update Error]", error)
      return NextResponse.json({ error: "Update failed" }, { status: 500 })
    }

    // Advance the canonical business onboarding to "Info Received" with the payload.
    try {
      await setOnboardingStage(resolvedBusinessId, "INFO_RECEIVED", true, { actorType: "SYSTEM", actorId: null, actorName: null }, { data: clientResponses })
    } catch (err) {
      console.error("[Onboarding Client Update] setOnboardingStage", err)
    }
    await backfillBusinessFromDeployment(resolvedBusinessId, clientResponses || {})

    return NextResponse.json({ success: true, record: data })
  } catch {
    return NextResponse.json({ error: "Failed to update record" }, { status: 500 })
  }
}

// Fill business contact fields that are still empty from the structured
// deployment responses — never overwrites existing values.
async function backfillBusinessFromDeployment(businessId: string, responses: Record<string, unknown>) {
  try {
    const { data: biz } = await supabase
      .from("businesses")
      .select("address, city, state, country, primary_phone")
      .eq("id", businessId)
      .single()
    if (!biz) return

    const str = (k: string) => {
      const v = responses[k]
      return typeof v === "string" && v.trim() ? v.trim() : ""
    }

    const patch: Record<string, string> = {}
    if (!biz.address && str("address")) patch.address = str("address")
    if (!biz.city && str("city")) patch.city = str("city")
    if (!biz.state && str("state")) patch.state = str("state")
    if (!biz.country && str("country")) patch.country = str("country")
    if (!biz.primary_phone && str("storePhone")) patch.primary_phone = str("storePhone")

    if (Object.keys(patch).length > 0) {
      patch.updated_at = new Date().toISOString()
      await supabase.from("businesses").update(patch).eq("id", businessId)
    }
  } catch (err) {
    console.error("[Onboarding Client Update] business backfill", err)
  }
}
