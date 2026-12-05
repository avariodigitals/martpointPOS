import "server-only"
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto"
import { supabase, isSupabaseConfigured } from "@/lib/supabase"
export type VerifyMeMode = "test" | "live"
type Stored = { enabled: boolean; active_mode: VerifyMeMode; live_key_encrypted: string | null; test_key_encrypted: string | null; updated_at: string }
function encryptionKey() {
  const secret = process.env.SESSION_SECRET || ""
  if (secret.length < 32) throw new Error("The existing server session secret must be configured before saving encrypted credentials.")
  return createHash("sha256").update(`martpoint:verifyme-settings:v1:${secret}`).digest()
}
export function encryptVerifyMeKey(value: string): string {
  const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv)
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()])
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), encrypted.toString("base64url")].join(".")
}
export function decryptVerifyMeKey(value: string): string {
  const [version, iv, tag, data, ...extra] = value.split(".")
  if (version !== "v1" || !iv || !tag || !data || extra.length) throw new Error("Saved VerifyMe key has an unsupported format.")
  const cipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(iv, "base64url"))
  cipher.setAuthTag(Buffer.from(tag, "base64url"))
  return Buffer.concat([cipher.update(Buffer.from(data, "base64url")), cipher.final()]).toString("utf8")
}
export async function readVerifyMeSettings(): Promise<Stored | null> {
  if (!isSupabaseConfigured()) throw new Error("Database is not configured.")
  const { data, error } = await supabase.from("verifyme_settings").select("enabled,active_mode,live_key_encrypted,test_key_encrypted,updated_at").eq("id", 1).maybeSingle()
  if (error) throw new Error("VerifyMe settings are unavailable. Apply migration 235 and retry.")
  return data as Stored | null
}
export async function getVerifyMeConfiguration() {
  const row = await readVerifyMeSettings()
  const activeMode = row?.active_mode || "test"
  const encrypted = activeMode === "live" ? row?.live_key_encrypted : row?.test_key_encrypted
  return { enabled: row?.enabled === true, activeMode, apiKey: encrypted ? decryptVerifyMeKey(encrypted) : "" }
}
export async function getVerifyMeSummary() {
  const row = await readVerifyMeSettings()
  const hint = (value?: string | null) => value ? `••••${decryptVerifyMeKey(value).slice(-4)}` : ""
  return { enabled: row?.enabled === true, activeMode: row?.active_mode || "test", liveConfigured: !!row?.live_key_encrypted,
    testConfigured: !!row?.test_key_encrypted, liveHint: hint(row?.live_key_encrypted), testHint: hint(row?.test_key_encrypted), updatedAt: row?.updated_at || null }
}
