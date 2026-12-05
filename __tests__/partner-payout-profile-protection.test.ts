import { beforeEach, expect, it, vi } from "vitest"
vi.mock("server-only", () => ({}))
vi.mock("@/lib/paystack-settings", () => ({ getPaystackSecret: vi.fn() }))
const f = vi.hoisted(() => ({ lookup: vi.fn(), saved: vi.fn(), update: vi.fn(), insert: vi.fn(), neq: vi.fn() }))
vi.mock("@/lib/supabase", () => ({ supabase: { from: () => {
  let writing = false
  const q = { select: () => q, eq: () => q, neq: f.neq, maybeSingle: () => writing ? f.saved() : f.lookup(),
    update: (data: unknown) => { writing = true; f.update(data); return q }, insert: (data: unknown) => { writing = true; f.insert(data); return q } }
  f.neq.mockReturnValue(q); return q
} } }))
import { saveSubmittedPayoutProfile } from "@/lib/partner-payout-verification"
beforeEach(() => { vi.clearAllMocks(); f.saved.mockResolvedValue({ data: { id: "profile" }, error: null }) })
it("does not overwrite an approved payout destination from a new submission", async () => {
  f.lookup.mockResolvedValue({ data: { id: "profile", verification_status: "VERIFIED" }, error: null })
  expect(await saveSubmittedPayoutProfile("partner", { account_number: "different" })).toBe(false)
  expect(f.update).not.toHaveBeenCalled(); expect(f.insert).not.toHaveBeenCalled()
})
it("guards the write if Finance verifies the account during the provider lookup", async () => {
  f.lookup.mockResolvedValue({ data: { id: "profile", verification_status: "PENDING" }, error: null })
  f.saved.mockResolvedValue({ data: null, error: null })
  expect(await saveSubmittedPayoutProfile("partner", { verification_status: "VERIFIED" })).toBe(false)
  expect(f.neq).toHaveBeenCalledWith("verification_status", "VERIFIED")
})
it("inserts an initial profile without an upsert that could overwrite a concurrent approval", async () => {
  f.lookup.mockResolvedValue({ data: null, error: null })
  expect(await saveSubmittedPayoutProfile("partner", { bank_name: "Example" })).toBe(true)
  expect(f.insert).toHaveBeenCalledWith({ partner_id: "partner", bank_name: "Example" })
})
