import { beforeEach, afterEach, describe, expect, it, vi } from "vitest"
vi.mock("server-only", () => ({}))
const f = vi.hoisted(() => ({ row: null as Record<string, unknown> | null, role: "Admin", saved: vi.fn(), fetch: vi.fn() }))
vi.mock("@/lib/supabase", () => ({ isSupabaseConfigured: () => true, supabase: { from: () => {
  const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: f.row, error: null }), upsert: async (row: Record<string, unknown>) => { f.row = row; f.saved(row); return { error: null } } }
  return q
} } }))
vi.mock("@/lib/admin-auth", () => ({ authorizeAdmin: async () => ({ denied: null, session: { role: f.role, roles: [f.role], userId: "admin-id" } }) }))
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: async () => ({ allowed: true }) }))
import { GET, PUT, POST } from "@/app/api/admin/integrations/verifyme/route"
import { encryptVerifyMeKey, decryptVerifyMeKey } from "@/lib/verifyme-settings"
const key = "example_verifyme_live_private_key"
const put = (data: Record<string, unknown>) => PUT(new Request("https://example.test/api/admin/integrations/verifyme", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }))
beforeEach(() => { vi.clearAllMocks(); f.row = null; f.role = "Admin"; vi.stubEnv("SESSION_SECRET", "local-test-only-secret-12345678901234567890"); vi.stubGlobal("fetch", f.fetch) })
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })
describe("VerifyMe Admin Settings", () => {
  it("encrypts saved credentials and returns only configuration flags and masked hints", async () => {
    const response = await put({ enabled: true, activeMode: "live", liveKey: key })
    expect(response.status).toBe(200)
    const stored = f.row!.live_key_encrypted as string
    expect(stored).not.toContain(key); expect(decryptVerifyMeKey(stored)).toBe(key)
    const text = await (await GET()).text()
    expect(text).not.toContain(key); expect(text).not.toContain(stored)
    expect(JSON.parse(text).settings).toMatchObject({ liveConfigured: true, enabled: true, activeMode: "live" })
  })
  it("preserves the saved key when the replacement input is blank", async () => {
    await put({ enabled: true, activeMode: "live", liveKey: key })
    const stored = f.row!.live_key_encrypted
    expect((await put({ enabled: false, activeMode: "test", liveKey: "", testKey: "" })).status).toBe(200)
    expect(f.row!.live_key_encrypted).toBe(stored)
  })
  it("prevents enabling a mode without its own saved credential", async () => {
    expect((await put({ enabled: true, activeMode: "live", testKey: "example_test_private_key" })).status).toBe(400)
    expect(f.saved).not.toHaveBeenCalled()
  })
  it("lets an admin remove a stored credential while disabled", async () => {
    await put({ enabled: true, activeMode: "live", liveKey: key })
    expect((await put({ enabled: false, activeMode: "live", clearLiveKey: true })).status).toBe(200)
    expect(f.row!.live_key_encrypted).toBeNull()
  })
  it("rejects non-admin key reads and writes", async () => {
    f.role = "Tech"
    expect((await GET()).status).toBe(403)
    expect((await put({ enabled: false, activeMode: "test" })).status).toBe(403)
    expect(f.saved).not.toHaveBeenCalled()
  })
  it("authenticates ciphertext and rejects tampering", () => {
    const stored = encryptVerifyMeKey(key).split(".")
    stored[2] = Buffer.alloc(16).toString("base64url")
    expect(() => decryptVerifyMeKey(stored.join("."))).toThrow()
  })
  it("tests only the saved test key without changing partner records", async () => {
    await put({ enabled: true, activeMode: "test", testKey: "example_test_private_key" })
    f.fetch.mockResolvedValue(Response.json({ status: "success", data: { tin: "00000000-0000" } }))
    f.saved.mockClear()
    expect((await POST(new Request("https://example.test/test", { method: "POST" }))).status).toBe(200)
    expect(String(f.fetch.mock.calls[0][0]).endsWith("/tin/00000000-0000")).toBe(true)
    expect(f.saved).not.toHaveBeenCalled()
  })
  it("will not run the test-persona request using a live-mode key", async () => {
    await put({ enabled: true, activeMode: "live", liveKey: key })
    expect((await POST(new Request("https://example.test/test", { method: "POST" }))).status).toBe(400)
    expect(f.fetch).not.toHaveBeenCalled()
  })
})
