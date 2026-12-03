import { beforeEach, describe, expect, it, vi } from "vitest"
const f = vi.hoisted(() => ({ lookup: vi.fn(), insert: vi.fn(), upload: vi.fn(), email: vi.fn(), update: vi.fn() }))
vi.mock("@/lib/supabase", () => ({
  isSupabaseConfigured: () => true,
  supabase: { from: () => {
    const query = { select: () => query, eq: () => query, insert: f.insert, update: f.update, maybeSingle: f.lookup, single: async () => ({ data: { id: "executed-document" }, error: null }) }
    f.insert.mockReturnValue(query)
    f.update.mockReturnValue(query)
    return query
  } },
}))
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: async () => ({ allowed: true }), checkRateLimitSync: () => ({ allowed: true }) }))
vi.mock("@/lib/partner-documents", () => ({ uploadPartnerDocument: f.upload, createSignedDocUrl: async () => "https://example.test/document" }))
vi.mock("@/lib/partner-generated-docs", () => ({ registerAgreementDocument: async () => undefined }))
vi.mock("@/lib/partner-agreement", () => ({ AGREEMENT_TEMPLATE_VERSION: "test", generatePartnerAgreementPdf: () => ({ bytes: Buffer.from("mock PDF"), fileName: "test.pdf" }) }))
vi.mock("@/lib/email", () => ({ sendEmail: f.email }))
import { POST } from "@/app/api/partners/sign-agreement/route"

const token = "b".repeat(64)
function request(native: boolean, consent = true) {
  const body = { token, signerName: "Test Signer", signerTitle: "Director", confirmAuthority: consent }
  return new Request("https://example.test/api/partners/sign-agreement", {
    method: "POST", headers: { "content-type": native ? "application/x-www-form-urlencoded" : "application/json" },
    body: native ? new URLSearchParams({ token, signerName: body.signerName, signerTitle: body.signerTitle, ...(consent ? { confirmAuthority: "true" } : {}) }) : JSON.stringify(body),
  })
}
beforeEach(() => {
  vi.clearAllMocks()
  f.upload.mockResolvedValue({ ok: true, doc: { storagePath: "test-only.pdf" } })
  f.email.mockResolvedValue(true)
  f.lookup.mockReset()
})
function successfulLookups() {
  f.lookup.mockResolvedValueOnce({ data: { id: "request", application_id: "application", agreement_id: "AGR-TEST", status: "AWAITING_PARTNER", token_expires_at: "2099-01-01", agreement_payload: { partner: {} }, martpoint_signatory_email: "staff@example.test" }, error: null })
    .mockResolvedValueOnce({ data: { email: "partner@example.test" }, error: null })
    .mockResolvedValueOnce({ data: { id: "request" }, error: null })
}
describe("agreement submission with and without JavaScript", () => {
  it("accepts a native POST and returns to the SAME private link after signing", async () => {
    successfulLookups()
    const response = await POST(request(true))
    expect(response.status).toBe(303)
    const url = new URL(response.headers.get("location")!)
    expect(url.pathname).toBe("/partners/sign-agreement")
    expect(url.searchParams.get("token")).toBe(token)
    expect(url.searchParams.has("submissionError")).toBe(false)
    expect(f.update).toHaveBeenCalledWith(expect.objectContaining({ status: "EXECUTED", partner_signer_name: "Test Signer" }))
  })
  it("keeps JSON submission working", async () => {
    successfulLookups()
    const response = await POST(request(false))
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ success: true, agreementId: "AGR-TEST" })
  })
  it("preserves the token and returns an inline error without consent", async () => {
    const response = await POST(request(true, false))
    const url = new URL(response.headers.get("location")!)
    expect(response.status).toBe(303)
    expect(url.searchParams.get("token")).toBe(token)
    expect(url.searchParams.get("submissionError")).toContain("authorised")
    expect(f.upload).not.toHaveBeenCalled()
    expect(f.email).not.toHaveBeenCalled()
  })
  it("does not mislabel a database failure as an invalid token", async () => {
    f.lookup.mockResolvedValueOnce({ data: null, error: { message: "temporary lookup failure" } })
    const response = await POST(request(false))
    expect(response.status).toBe(503)
    expect((await response.json()).error).toContain("try again")
    expect(f.upload).not.toHaveBeenCalled()
  })
  it("rejects a superseded agreement without signing or sending email", async () => {
    f.lookup.mockResolvedValueOnce({ data: { status: "SUPERSEDED" }, error: null })
    const response = await POST(request(true))
    const url = new URL(response.headers.get("location")!)
    expect(url.searchParams.get("token")).toBe(token)
    expect(url.searchParams.get("submissionError")).toContain("replaced")
    expect(f.upload).not.toHaveBeenCalled()
    expect(f.email).not.toHaveBeenCalled()
  })
})
