import "server-only"
import { createHash } from "node:crypto"
import { getVerifyMeConfiguration } from "@/lib/verifyme-settings"
import { getPaystackSecret } from "@/lib/paystack-settings"

export type VerificationStatus = "VERIFIED" | "MISMATCH" | "UNAVAILABLE" | "NOT_CONFIGURED" | "PENDING"
export type Bank = { code: string; name: string }
export type PayoutVerification = {
  bankStatus: VerificationStatus; taxStatus: VerificationStatus; taxProvider?: "VERIFYME"; taxMode?: "test" | "live"
  accountName: string; bankName: string; bankCode: string; taxReference: string
  checkedAt: string; fingerprint: string; message: string
}
export function sameBusinessName(a: string, b: string): boolean {
  const normalize = (s: string) => s.toUpperCase().replace(/&/g, " AND ").replace(/\bLIMITED\b/g, "LTD").replace(/[^A-Z0-9]/g, "")
  return !!normalize(a) && normalize(a) === normalize(b)
}
const registration = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, "")
let cachedBanks: { banks: Bank[]; expires: number } | null = null
export async function listPayoutBanks(): Promise<Bank[]> {
  if (cachedBanks && cachedBanks.expires > Date.now()) return cachedBanks.banks
  const key = await getPaystackSecret("live")
  const banks: Bank[] = []
  let cursor = ""
  for (let page = 1; page <= 10; page++) {
    const res = await fetch(`https://api.paystack.co/bank?country=nigeria&currency=NGN&use_cursor=true&perPage=100${cursor ? `&next=${encodeURIComponent(cursor)}` : ""}`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(12000), cache: "no-store" })
    const data = await res.json()
    if (!res.ok || data.status !== true || !Array.isArray(data.data)) throw new Error("Bank list is temporarily unavailable. Please retry.")
    for (const bank of data.data) if (bank.active !== false && bank.is_deleted !== true && typeof bank.code === "string" && typeof bank.name === "string") banks.push({ code: bank.code, name: bank.name })
    const next = typeof data.meta?.next === "string" ? data.meta.next : ""
    if (!next || next === cursor) break
    cursor = next
  }
  cachedBanks = { banks: [...new Map(banks.map(b => [b.code, b])).values()].sort((a,b) => a.name.localeCompare(b.name)), expires: Date.now() + 3600000 }
  return cachedBanks.banks
}
export async function resolvePayoutBank(bankCode: string, accountNumber: string): Promise<{ accountName: string; bankName: string }> {
  if (!/^\d{10}$/.test(accountNumber) || !/^\d{3,12}$/.test(bankCode)) throw new Error("Select a Nigerian bank and enter a 10-digit account number.")
  const bank = (await listPayoutBanks()).find(b => b.code === bankCode)
  if (!bank) throw new Error("Select a bank from the bank list.")
  const key = await getPaystackSecret("live")
  const url = new URL("https://api.paystack.co/bank/resolve")
  url.searchParams.set("account_number", accountNumber); url.searchParams.set("bank_code", bankCode)
  const res = await fetch(url, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15000), cache: "no-store" })
  const data = await res.json()
  if (!res.ok || data.status !== true || data.data?.account_number !== accountNumber || typeof data.data?.account_name !== "string" || !data.data.account_name.trim()) throw new Error("The account could not be resolved. Check the bank and account number, then retry.")
  return { accountName: data.data.account_name.trim(), bankName: bank.name }
}
export async function verifyPartnerPayout(input: { bankCode: string; accountNumber: string; legalName: string; registrationNumber: string; taxReference?: string }): Promise<PayoutVerification> {
  const result: PayoutVerification = { bankStatus: "UNAVAILABLE", taxStatus: "NOT_CONFIGURED", accountName: "", bankName: "", bankCode: input.bankCode, taxReference: input.taxReference?.trim() || "", checkedAt: new Date().toISOString(), fingerprint: createHash("sha256").update(JSON.stringify(input)).digest("hex"), message: "" }
  try {
    const bank = await resolvePayoutBank(input.bankCode, input.accountNumber)
    result.accountName = bank.accountName; result.bankName = bank.bankName
    result.bankStatus = sameBusinessName(bank.accountName, input.legalName) ? "VERIFIED" : "MISMATCH"
  } catch { result.message = "Bank verification is unavailable. The submitted details need Finance review." }
  result.taxProvider = "VERIFYME"
  try {
    const config = await getVerifyMeConfiguration()
    result.taxMode = config.activeMode
    if (config.enabled && config.apiKey) {
      const tin = input.taxReference?.trim() || ""
      result.taxStatus = "PENDING"
      // The documented VerifyMe endpoint verifies a TIN, not an RC-only lookup.
      // Test mode and the published test persona can never approve a partner.
      if (config.activeMode === "live" && tin !== "00000000-0000" && /^(?:\d{8}-\d{4}|\d{13})$/.test(tin) && input.registrationNumber.trim()) {
        result.taxStatus = "UNAVAILABLE"
        const response = await fetch(`https://vapi.verifyme.ng/v1/verifications/identities/tin/${encodeURIComponent(tin)}`, {
          headers: { Authorization: `Bearer ${config.apiKey}` }, signal: AbortSignal.timeout(15000), cache: "no-store",
        })
        const body = await response.json()
        const data = body.data
        if (response.ok && body.status === "success" && typeof data?.tin === "string" && typeof data?.taxpayerName === "string" && typeof data?.cacRegNo === "string") {
          result.taxStatus = sameBusinessName(data.taxpayerName, input.legalName) && registration(data.cacRegNo) === registration(input.registrationNumber) && data.tin.trim() === tin ? "VERIFIED" : "MISMATCH"
        }
      }
    }
  } catch { result.taxStatus = "UNAVAILABLE" }
  result.message = result.bankStatus === "VERIFIED" && result.taxStatus === "VERIFIED" ? "Bank and tax identity verified automatically." : `Bank: ${result.bankStatus.toLowerCase().replaceAll("_", " ")}. Tax: ${result.taxStatus.toLowerCase().replaceAll("_", " ")}. Finance review is required for unresolved checks.`
  return result
}
export function verificationProfileFields(result: PayoutVerification) {
  const verified = result.bankStatus === "VERIFIED" && result.taxStatus === "VERIFIED"
  return { bank_code: result.bankCode, bank_verification_status: result.bankStatus, tax_verification_status: result.taxStatus, verification_evidence: result, tax_details_verified: result.taxStatus === "VERIFIED", verification_status: verified ? "VERIFIED" : "PENDING", verified_at: verified ? result.checkedAt : null, verified_by: null, verification_notes: result.message }
}

/** The compare-and-set protects Finance-approved accounts from resubmission. */
export async function saveSubmittedPayoutProfile(partnerId: string, fields: Record<string, unknown>) {
  const { supabase } = await import("@/lib/supabase")
  const { data: current, error } = await supabase.from("partner_payout_profiles").select("id,verification_status").eq("partner_id", partnerId).maybeSingle()
  if (error) throw new Error("Could not load the payout profile.")
  if (current?.verification_status === "VERIFIED") return false
  const query = current
    ? supabase.from("partner_payout_profiles").update(fields).eq("id", current.id).neq("verification_status", "VERIFIED")
    : supabase.from("partner_payout_profiles").insert({ partner_id: partnerId, ...fields })
  const { data, error: saveError } = await query.select("id").maybeSingle()
  if (saveError) throw new Error("Could not save the payout verification. Confirm migration 234 is applied.")
  return !!data
}

/** Carry a pre-activation bank submission into the partner's payout profile. */
export async function importApplicationPayoutProfile(application: Record<string, unknown>, partnerId: string) {
  const { supabase } = await import("@/lib/supabase")
  const { data: profile, error: profileError } = await supabase.from("partner_payout_profiles").select("id").eq("partner_id", partnerId).maybeSingle()
  if (profileError) throw new Error("Could not check the payout profile.")
  if (profile) return
  const { data: document, error } = await supabase.from("partner_documents").select("submitted_fields")
    .eq("application_id", String(application.id)).ilike("document_type", "%bank%")
    .not("submitted_fields", "is", null).order("uploaded_at", { ascending: false }).limit(1).maybeSingle()
  if (error) throw new Error("Could not read the submitted bank details.")
  const fields = document?.submitted_fields as Record<string, string> | null
  if (!fields?.accountNumber || !fields?.bankName) return
  const result = await verifyPartnerPayout({ bankCode: fields.bankCode || "", accountNumber: fields.accountNumber,
    legalName: String(application.business_name || application.full_name || ""), registrationNumber: String(application.registration_number || ""), taxReference: fields.taxReference })
  await saveSubmittedPayoutProfile(partnerId, { bank_name: result.bankName || fields.bankName,
    account_number: fields.accountNumber, account_name: result.accountName || fields.accountName,
    tax_reference: result.taxReference, ...verificationProfileFields(result), updated_at: new Date().toISOString() })
}
