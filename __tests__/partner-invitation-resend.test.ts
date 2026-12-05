import { beforeEach, describe, expect, it, vi } from "vitest"
const f = vi.hoisted(() => ({ lookup: vi.fn(), refresh: vi.fn(), update: vi.fn(), email: vi.fn() }))
vi.mock("@/lib/supabase", () => ({ isSupabaseConfigured: () => true, supabase: { from: () => {
  const q = { select: () => q, eq: () => q, is: () => q, single: f.lookup, update: f.update, maybeSingle: f.refresh }
  f.update.mockReturnValue(q); return q
} } }))
vi.mock("@/lib/crypto", () => ({ hashPassword: vi.fn(), hashToken: vi.fn(() => "new-test-hash") }))
vi.mock("@/lib/email", () => ({ sendEmail: f.email, REPLY_TO: { partners: "partners@example.test" } }))
vi.mock("@/lib/email-templates", () => ({ renderEmailTemplate: async () => ({ subject: "Invitation", text: "Private invite", html: "Private invite" }) }))
vi.mock("@/lib/audit", () => ({ recordAudit: async () => undefined, AUDIT_ACTIONS: {}, AUDIT_ENTITIES: {} }))
vi.mock("@/lib/partner-documents", () => ({}))
vi.mock("@/lib/partner-auth", () => ({ PARTNER_TYPE_DEFAULT_CAPABILITIES: {} }))
import { resendPartnerInvitation } from "@/lib/partner-service"
beforeEach(() => {
  vi.clearAllMocks()
  f.lookup.mockResolvedValue({ data: { id: "invitation", partner_id: "partner", token_hash: "previous-hash", partners: { id: "partner", business_name: "Example", status: "ACTIVE" }, partner_users: { id: "user", full_name: "Example Owner", email: "owner@example.test", status: "INVITED" } }, error: null })
  f.refresh.mockResolvedValue({ data: { id: "invitation" }, error: null })
  f.email.mockResolvedValue(true)
})
describe("partner invitation resend", () => {
  it("refreshes a scoped invitation and actually calls the email sender", async () => {
    expect(await resendPartnerInvitation("invitation", "admin", "ADMIN", "partner")).toMatchObject({ ok: true, emailSent: true })
    expect(f.update).toHaveBeenCalledWith(expect.objectContaining({ token_hash: expect.any(String), expires_at: expect.any(String) }))
    expect(f.email).toHaveBeenCalledWith(expect.objectContaining({ to: "owner@example.test" }))
  })
  it("reports delivery failure instead of claiming the invitation was sent", async () => {
    f.email.mockResolvedValue(false)
    expect(await resendPartnerInvitation("invitation", "admin", "ADMIN", "partner")).toMatchObject({ ok: true, emailSent: false })
  })
  it("does not email a token whose update failed", async () => {
    f.refresh.mockResolvedValue({ data: null, error: { message: "update failed" } })
    expect((await resendPartnerInvitation("invitation", "admin", "ADMIN", "partner")).ok).toBe(false)
    expect(f.email).not.toHaveBeenCalled()
  })
  it("rejects an invitation belonging to a different organisation", async () => {
    expect((await resendPartnerInvitation("invitation", "admin", "ADMIN", "other-partner")).ok).toBe(false)
    expect(f.update).not.toHaveBeenCalled(); expect(f.email).not.toHaveBeenCalled()
  })
  it("does not resend an invitation for an active user", async () => {
    const row = (await f.lookup()).data; row.partner_users.status = "ACTIVE"
    f.lookup.mockResolvedValue({ data: row, error: null })
    expect((await resendPartnerInvitation("invitation", "admin", "ADMIN", "partner")).ok).toBe(false)
    expect(f.email).not.toHaveBeenCalled()
  })
})
