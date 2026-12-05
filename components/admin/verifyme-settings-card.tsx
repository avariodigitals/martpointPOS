"use client"
import { useEffect, useState } from "react"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
type Summary = { enabled: boolean; activeMode: "test" | "live"; liveConfigured: boolean; testConfigured: boolean; liveHint: string; testHint: string }
export function VerifyMeSettingsCard({ className = "" }: { className?: string }) {
  const [settings, setSettings] = useState<Summary | null>(null)
  const [enabled, setEnabled] = useState(false)
  const [mode, setMode] = useState<"test" | "live">("test")
  const [liveKey, setLiveKey] = useState(""); const [testKey, setTestKey] = useState("")
  const [clearLiveKey, setClearLiveKey] = useState(false); const [clearTestKey, setClearTestKey] = useState(false)
  const [busy, setBusy] = useState(false); const [loading, setLoading] = useState(true); const [message, setMessage] = useState("")
  useEffect(() => {
    const controller = new AbortController()
    fetch("/api/admin/integrations/verifyme", { cache: "no-store", signal: controller.signal })
      .then(async r => { const data = await r.json(); if (!r.ok) throw new Error(data.error); setSettings(data.settings); setEnabled(data.settings.enabled); setMode(data.settings.activeMode) })
      .catch(e => { if (!controller.signal.aborted) setMessage(e instanceof Error ? e.message : "Could not load VerifyMe settings.") })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [])
  async function save() {
    setBusy(true); setMessage("")
    try {
      const response = await fetch("/api/admin/integrations/verifyme", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled, activeMode: mode, liveKey, testKey, clearLiveKey, clearTestKey }) })
      const data = await response.json(); if (!response.ok) throw new Error(data.error)
      setSettings(data.settings); setLiveKey(""); setTestKey(""); setClearLiveKey(false); setClearTestKey(false)
      setMessage("VerifyMe settings saved. New verification requests use these settings immediately.")
    } catch (e) { setMessage(e instanceof Error ? e.message : "Could not save VerifyMe settings.") }
    finally { setBusy(false) }
  }
  async function test() {
    setBusy(true); setMessage("")
    try {
      const response = await fetch("/api/admin/integrations/verifyme", { method: "POST" })
      const data = await response.json(); if (!response.ok) throw new Error(data.error)
      setMessage(data.message)
    } catch (e) { setMessage(e instanceof Error ? e.message : "Connection test failed.") }
    finally { setBusy(false) }
  }
  const input = "mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
  return <Card id="verifyme" className={className}>
    <CardHeader><CardTitle>VerifyMe — Partner tax verification</CardTitle><CardDescription>Manage VerifyMe credentials here. Keys are encrypted in the database and are never returned to this screen.</CardDescription></CardHeader>
    <CardContent className="space-y-4">
      {loading ? <p className="text-sm">Loading VerifyMe settings…</p> : <>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={enabled} disabled={busy} onChange={e => setEnabled(e.target.checked)} />Enable partner TIN verification</label>
        <label className="block text-sm">Mode<select value={mode} disabled={busy} className={input} onChange={e => setMode(e.target.value as "test" | "live")}><option value="test">Test — never verifies a real partner</option><option value="live">Live</option></select></label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm">Test API key {settings?.testConfigured ? `(${settings.testHint} saved)` : ""}<input type="password" autoComplete="new-password" disabled={busy} value={testKey} onChange={e => setTestKey(e.target.value)} className={input} placeholder="Leave blank to keep saved key" /></label>
          <label className="block text-sm">Live API key {settings?.liveConfigured ? `(${settings.liveHint} saved)` : ""}<input type="password" autoComplete="new-password" disabled={busy} value={liveKey} onChange={e => setLiveKey(e.target.value)} className={input} placeholder="Leave blank to keep saved key" /></label>
          <label className="flex items-center gap-2 text-xs"><input type="checkbox" disabled={busy} checked={clearTestKey} onChange={e => setClearTestKey(e.target.checked)} />Remove saved test key on save</label>
          <label className="flex items-center gap-2 text-xs"><input type="checkbox" disabled={busy} checked={clearLiveKey} onChange={e => setClearLiveKey(e.target.checked)} />Remove saved live key on save</label>
        </div>
        <p className="text-xs text-muted-foreground">Partners must supply their TIN. VerifyMe returns the taxpayer name and CAC number, which must match the application. This endpoint does not retrieve a TIN from an RC number alone. Unsupported identifiers remain pending for Finance review.</p>
        <p className="text-xs text-muted-foreground">Save Test mode and a test key first, then test the connection. Save Live mode and a live key to verify actual submissions. Paystack continues to resolve bank accounts.</p>
      </>}
      {message && <p role="status" className="text-sm">{message}</p>}
    </CardContent>
    <CardFooter className="flex flex-wrap gap-3"><Button type="button" disabled={busy || loading} onClick={() => void save()}>{busy ? "Working…" : "Save VerifyMe settings"}</Button><Button type="button" variant="outline" disabled={busy || loading || settings?.activeMode !== "test" || !settings?.testConfigured} onClick={() => void test()}>Test saved connection</Button></CardFooter>
  </Card>
}
