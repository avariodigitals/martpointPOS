import { NextResponse } from "next/server"
import { getComplianceDocumentByToken } from "@/lib/partner-compliance"
import { getPartnerSession, authorizePartner } from "@/lib/partner-auth"
import { authorizeAdmin } from "@/lib/admin-auth"
import { checkRateLimit } from "@/lib/rate-limit"
import { listPayoutBanks, resolvePayoutBank } from "@/lib/partner-payout-verification"
export const dynamic = "force-dynamic"
async function allowed(token: unknown) {
  if (typeof token === "string" && token) {
    const doc = await getComplianceDocumentByToken(token)
    return doc.ok && doc.doc?.isBankDetails === true
  }
  const partner = await getPartnerSession()
  if (partner) return (await authorizePartner({ session: partner, permission: "commissions:view_own" })).authorized
  return !(await authorizeAdmin("partners", "manage")).denied
}
export async function GET(request: Request) {
  if (!(await allowed(new URL(request.url).searchParams.get("token")))) return NextResponse.json({ error: "A valid bank-details link or authorised session is required." }, { status: 403 })
  try { return NextResponse.json({ banks: await listPayoutBanks() }, { headers: { "Cache-Control": "private, no-store" } }) }
  catch { return NextResponse.json({ error: "Bank lookup is unavailable. Please retry or submit for Finance review." }, { status: 503 }) }
}
export async function POST(request: Request) {
  const limit = await checkRateLimit(request, { key: "partner-bank-resolution", max: 15, windowSeconds: 600 })
  if (!limit.allowed) return NextResponse.json({ error: "Too many account checks. Please try again later." }, { status: 429 })
  const body = await request.json().catch(() => ({}))
  if (!(await allowed(body.token))) return NextResponse.json({ error: "A valid bank-details link or authorised session is required." }, { status: 403 })
  try {
    const result = await resolvePayoutBank(String(body.bankCode || ""), String(body.accountNumber || ""))
    return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } })
  } catch { return NextResponse.json({ error: "Could not resolve this account. Check its details and retry, or submit for Finance review." }, { status: 422 }) }
}
