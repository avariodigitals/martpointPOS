import { beforeEach, afterEach, describe, expect, it, vi } from "vitest"
vi.mock("server-only", () => ({}))
vi.mock("@/lib/paystack-settings", () => ({ getPaystackSecret: vi.fn(async () => "test-private-key") }))
const config = vi.hoisted(() => ({ enabled: true, activeMode: "live" as "test" | "live", apiKey: "verifyme-private-key" }))
vi.mock("@/lib/verifyme-settings", () => ({ getVerifyMeConfiguration: async () => ({ ...config }) }))
const input = { bankCode: "221", accountNumber: "0123456789", legalName: "Example Technologies Limited", registrationNumber: "RC123456", taxReference: "20304753-0001" }
const bankList = { status: true, data: [{ code: "221", name: "Example Bank", active: true }] }
const account = { status: true, data: { account_number: input.accountNumber, account_name: "EXAMPLE TECHNOLOGIES LTD" } }
const tax = { status: "success", data: { taxpayerName: "Example Technologies Ltd", cacRegNo: "Rc123456", tin: "20304753-0001" } }
const fetchMock = vi.fn()
beforeEach(() => { vi.resetModules(); vi.stubGlobal("fetch", fetchMock); fetchMock.mockReset(); config.enabled = true; config.activeMode = "live"; config.apiKey = "verifyme-private-key" })
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })
function responses(a: unknown = account, t: unknown = tax) { for (const body of [bankList,a,t]) fetchMock.mockResolvedValueOnce(Response.json(body)) }
describe("automatic bank and tax identity verification", () => {
  it("uses the live Paystack configuration and documented VerifyMe TIN lookup and verifies both matching identities", async () => {
    responses()
    const m = await import("@/lib/partner-payout-verification")
    const r = await m.verifyPartnerPayout(input)
    expect(r.bankStatus).toBe("VERIFIED"); expect(r.taxStatus).toBe("VERIFIED")
    expect(r.taxReference).toBe("20304753-0001")
    expect(m.verificationProfileFields(r)).toMatchObject({ verification_status: "VERIFIED", tax_details_verified: true })
    const { getPaystackSecret } = await import("@/lib/paystack-settings")
    expect(getPaystackSecret).toHaveBeenCalledWith("live")
    expect(fetchMock.mock.calls[2][0]).toBe("https://vapi.verifyme.ng/v1/verifications/identities/tin/20304753-0001")
    expect(fetchMock.mock.calls[2][1].headers.Authorization).toBe("Bearer verifyme-private-key")
    expect(JSON.stringify(r)).not.toContain("private-key")
  })
  it("never verifies tax because the bank resolved successfully", async () => {
    config.apiKey = ""; responses()
    const m = await import("@/lib/partner-payout-verification"); const r = await m.verifyPartnerPayout(input)
    expect(r.bankStatus).toBe("VERIFIED"); expect(r.taxStatus).toBe("NOT_CONFIGURED")
    expect(m.verificationProfileFields(r).verification_status).toBe("PENDING")
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
  it("sends an account-name mismatch to review", async () => {
    responses({ ...account, data: { ...account.data, account_name: "SOMEONE ELSE" } })
    const m = await import("@/lib/partner-payout-verification"); const r = await m.verifyPartnerPayout(input)
    expect(r.bankStatus).toBe("MISMATCH"); expect(m.verificationProfileFields(r).verification_status).toBe("PENDING")
  })
  it.each([
    { ...tax, data: { ...tax.data, cacRegNo: "RC654321" } },
    { ...tax, data: { ...tax.data, taxpayerName: "Other Business" } },
  ])("does not verify another business's tax identity", async t => {
    responses(account,t)
    const { verifyPartnerPayout } = await import("@/lib/partner-payout-verification")
    expect((await verifyPartnerPayout(input)).taxStatus).toBe("MISMATCH")
  })
  it("does not silently replace a conflicting submitted tax reference", async () => {
    responses()
    const { verifyPartnerPayout } = await import("@/lib/partner-payout-verification")
    const r = await verifyPartnerPayout({ ...input, taxReference: "99999999-0001" })
    expect(r.taxStatus).toBe("MISMATCH"); expect(r.taxReference).toBe("99999999-0001")
  })
  it("does not treat dates or a changed provider schema as tax identifiers", async () => {
    responses(account,{ ...tax, data: { ...tax.data, tin: "2026-01-01" } })
    const { verifyPartnerPayout } = await import("@/lib/partner-payout-verification")
    expect((await verifyPartnerPayout(input)).taxStatus).toBe("MISMATCH")
  })
  it("does not verify an account number different from the submission", async () => {
    responses({ ...account, data: { ...account.data, account_number: "9876543210" } })
    const { verifyPartnerPayout } = await import("@/lib/partner-payout-verification")
    expect((await verifyPartnerPayout(input)).bankStatus).toBe("UNAVAILABLE")
  })
  it("handles provider failures without asserting verification", async () => {
    fetchMock.mockRejectedValue(new Error("provider down"))
    const m = await import("@/lib/partner-payout-verification"); const r = await m.verifyPartnerPayout(input)
    expect(r.bankStatus).toBe("UNAVAILABLE"); expect(r.taxStatus).toBe("UNAVAILABLE")
    expect(m.verificationProfileFields(r).verification_status).toBe("PENDING")
  })
  it("keeps BN registrations distinct from RC registrations", async () => {
    responses(account,{ ...tax, data: { ...tax.data, cacRegNo: "BN123456" } })
    const { verifyPartnerPayout } = await import("@/lib/partner-payout-verification")
    expect((await verifyPartnerPayout({ ...input, registrationNumber: "BN123456" })).taxStatus).toBe("VERIFIED")
    expect(fetchMock.mock.calls[2][0]).toContain("/tin/20304753-0001")
  })
  it("never uses a test configuration to verify a real partner", async () => {
    config.activeMode = "test"; responses()
    const m = await import("@/lib/partner-payout-verification")
    const r = await m.verifyPartnerPayout(input)
    expect(r.taxStatus).toBe("PENDING"); expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(m.verificationProfileFields(r).verification_status).toBe("PENDING")
  })
  it("requires the partner to supply a TIN instead of treating RC as TIN", async () => {
    responses()
    const { verifyPartnerPayout } = await import("@/lib/partner-payout-verification")
    expect((await verifyPartnerPayout({ ...input, taxReference: "" })).taxStatus).toBe("PENDING")
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
  it("does not verify using the published test persona identifier", async () => {
    responses()
    const { verifyPartnerPayout } = await import("@/lib/partner-payout-verification")
    expect((await verifyPartnerPayout({ ...input, taxReference: "00000000-0000" })).taxStatus).toBe("PENDING")
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
  it("follows documented bank-list cursors and ignores inactive banks", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ ...bankList, meta: { next: "next-page" } }))
    fetchMock.mockResolvedValueOnce(Response.json({ status: true, data: [{ code: "044", name: "Second Bank" },{ code: "001", name: "Closed", active: false }] }))
    const { listPayoutBanks } = await import("@/lib/partner-payout-verification")
    expect(await listPayoutBanks()).toHaveLength(2)
    expect(fetchMock.mock.calls[1][0]).toContain("next=next-page")
  })
})
