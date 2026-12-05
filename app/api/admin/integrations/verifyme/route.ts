import { NextResponse } from "next/server"
import { z } from "zod"
import { authorizeAdmin } from "@/lib/admin-auth"
import { supabase } from "@/lib/supabase"
import { encryptVerifyMeKey, getVerifyMeSummary, readVerifyMeSettings, getVerifyMeConfiguration } from "@/lib/verifyme-settings"
import { checkRateLimit } from "@/lib/rate-limit"
export const dynamic = "force-dynamic"
async function adminOnly() {
  const auth = await authorizeAdmin("settings", "manage")
  if (auth.denied) return auth
  if (auth.session.role !== "Admin" && !auth.session.roles?.includes("Super Admin")) return { session: null, denied: NextResponse.json({ error: "Only an Admin can manage VerifyMe credentials." }, { status: 403 }) }
  return auth
}
export async function GET() {
  const { denied } = await adminOnly(); if (denied) return denied
  try { return NextResponse.json({ settings: await getVerifyMeSummary() }, { headers: { "Cache-Control": "no-store" } }) }
  catch { return NextResponse.json({ error: "VerifyMe settings are unavailable. Apply migration 235 and retry." }, { status: 503 }) }
}
const schema = z.object({ enabled: z.boolean(), activeMode: z.enum(["test","live"]), liveKey: z.string().trim().max(2048).optional(), testKey: z.string().trim().max(2048).optional(), clearLiveKey: z.boolean().optional(), clearTestKey: z.boolean().optional() })
export async function PUT(request: Request) {
  const { session, denied } = await adminOnly(); if (denied || !session) return denied
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: "Check the mode, enabled option and API keys." }, { status: 400 })
  const body = parsed.data
  for (const value of [body.liveKey,body.testKey]) if (value && (/\s/.test(value) || value.length < 10)) return NextResponse.json({ error: "Paste the API key itself, without a Bearer prefix or whitespace." }, { status: 400 })
  try {
    const old = await readVerifyMeSettings()
    const live = body.liveKey ? encryptVerifyMeKey(body.liveKey) : body.clearLiveKey ? null : old?.live_key_encrypted || null
    const test = body.testKey ? encryptVerifyMeKey(body.testKey) : body.clearTestKey ? null : old?.test_key_encrypted || null
    if (body.enabled && !(body.activeMode === "live" ? live : test)) return NextResponse.json({ error: "Add an API key for the selected mode before enabling VerifyMe." }, { status: 400 })
    const { error } = await supabase.from("verifyme_settings").upsert({ id: 1, enabled: body.enabled, active_mode: body.activeMode, live_key_encrypted: live, test_key_encrypted: test, updated_by: session.userId, updated_at: new Date().toISOString() }, { onConflict: "id" })
    if (error) throw new Error("Could not save settings")
    return NextResponse.json({ success: true, settings: await getVerifyMeSummary() }, { headers: { "Cache-Control": "no-store" } })
  } catch { return NextResponse.json({ error: "Could not save VerifyMe settings. Check migration 235 and the server configuration." }, { status: 503 }) }
}
export async function POST(request: Request) {
  const { denied } = await adminOnly(); if (denied) return denied
  const limit = await checkRateLimit(request, { key: "verifyme-test-connection", max: 5, windowSeconds: 600 })
  if (!limit.allowed) return NextResponse.json({ error: "Too many connection tests. Please retry later." }, { status: 429 })
  try {
    const config = await getVerifyMeConfiguration()
    if (config.activeMode !== "test" || !config.apiKey) return NextResponse.json({ error: "Save a test key and select Test mode before running this check." }, { status: 400 })
    const response = await fetch("https://vapi.verifyme.ng/v1/verifications/identities/tin/00000000-0000", { headers: { Authorization: `Bearer ${config.apiKey}` }, signal: AbortSignal.timeout(15000), cache: "no-store" })
    const body = await response.json()
    if (!response.ok || body.status !== "success") throw new Error("Connection test failed")
    return NextResponse.json({ success: true, message: "VerifyMe test connection succeeded. No partner was verified." })
  } catch { return NextResponse.json({ error: "VerifyMe test connection failed. Check the saved test key and provider availability." }, { status: 502 }) }
}
