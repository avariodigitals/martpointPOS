import { beforeEach, describe, expect, it, vi } from "vitest"
const f = vi.hoisted(() => ({ results: {} as Record<string, { data: unknown; error?: { message: string } }> }))
vi.mock("@/lib/supabase", () => ({
  isSupabaseConfigured: () => true,
  supabase: { from: (table: string) => {
    const q = { select: () => q, eq: () => q, in: () => q, or: () => q, order: () => q, limit: () => q,
      maybeSingle: async () => f.results[table] || { data: null } }
    return q
  } },
}))
vi.mock("@/lib/audit", () => ({ recordAudit: vi.fn(), AUDIT_ACTIONS: {}, AUDIT_ENTITIES: {} }))
vi.mock("@/lib/referral-notifications", () => ({ emitReferralNotification: vi.fn() }))
import { evaluateReferralActivationGates } from "@/lib/referral-agreements"
const opts = { application: { id: "app", status: "TRAINING", orientation_completed_at: "2026-12-04", conduct_acknowledged_at: "2026-12-04" }, partnerId: "partner", identityVerified: true }
beforeEach(() => {
  f.results = {
    partner_agreements: { data: null },
    partner_commission_schedules: { data: { id: "schedule", status: "EXECUTED" } },
    partner_payout_profiles: { data: { verification_status: "VERIFIED" } },
    partner_agreement_signing: { data: { status: "EXECUTED", partner_signed_at: "2026-12-04", final_document_path: "signed.pdf", agreement_payload: { partnerType: "REFERRAL" } } },
  }
})
describe("referral activation recognises electronic master agreements", () => {
  it("accepts the signed master without requiring a duplicate legacy agreement", async () => {
    expect(await evaluateReferralActivationGates(opts)).toEqual({ ready: true, missing: [] })
  })
  it("still requires payout verification, orientation and conduct records", async () => {
    f.results.partner_payout_profiles = { data: { verification_status: "PENDING" } }
    const result = await evaluateReferralActivationGates({ ...opts, application: { ...opts.application, orientation_completed_at: null, conduct_acknowledged_at: null } })
    expect(result.missing).toEqual(["verified payout and tax details", "orientation", "conduct acknowledgement"])
  })
  it("does not let a legacy agreement bypass a newer unsigned master revision", async () => {
    f.results.partner_agreements = { data: { status: "EXECUTED" } }
    f.results.partner_agreement_signing = { data: { status: "AWAITING_PARTNER" } }
    expect((await evaluateReferralActivationGates(opts)).missing).toContain("executed Referral Partner Agreement")
  })
  it("preserves the existing legacy agreement workflow when no master exists", async () => {
    f.results.partner_agreements = { data: { status: "EXECUTED" } }
    f.results.partner_agreement_signing = { data: null }
    expect((await evaluateReferralActivationGates(opts)).ready).toBe(true)
  })
  it("requires signature evidence and the correct appointment type", async () => {
    f.results.partner_agreement_signing = { data: { status: "EXECUTED", agreement_payload: { partnerType: "REFERRAL" } } }
    expect((await evaluateReferralActivationGates(opts)).ready).toBe(false)
    f.results.partner_agreement_signing = { data: { status: "EXECUTED", partner_signed_at: "2026-12-04", final_document_path: "signed.pdf", agreement_payload: { partnerType: "CHANNEL" } } }
    expect((await evaluateReferralActivationGates(opts)).ready).toBe(false)
  })
  it("reports lookup failure rather than asking for a new agreement", async () => {
    f.results.partner_agreement_signing = { data: null, error: { message: "database unavailable" } }
    await expect(evaluateReferralActivationGates(opts)).rejects.toThrow("Could not verify")
  })
})
