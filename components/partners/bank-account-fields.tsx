"use client"
import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
type Fields = { bankCode: string; bankName: string; accountNumber: string; accountName: string }
export function BankAccountFields({ value, onChange, token }: { value: Fields; onChange: (value: Fields) => void; token?: string }) {
  const [banks, setBanks] = useState<{ code: string; name: string }[]>([])
  const [message, setMessage] = useState("")
  const [busy, setBusy] = useState(false)
  const [resolved, setResolved] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    fetch(`/api/partners/payout-verification${token ? `?token=${encodeURIComponent(token)}` : ""}`, { cache: "no-store", signal: controller.signal })
      .then(async r => { const data = await r.json(); if (!r.ok) throw new Error(data.error); setBanks(data.banks || []) })
      .catch(() => { if (!controller.signal.aborted) setMessage("Bank lookup is unavailable. You can enter details for Finance review.") })
    return () => controller.abort()
  }, [token])
  async function resolve() {
    const checked = { ...value }
    setBusy(true); setMessage(""); setResolved(false)
    try {
      const response = await fetch("/api/partners/payout-verification", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, bankCode: checked.bankCode, accountNumber: checked.accountNumber }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error)
      onChange({ ...checked, accountName: data.accountName, bankName: data.bankName })
      setResolved(true)
      setMessage("Account name returned by Paystack. The submitted details will be checked against your registered identity.")
    } catch (e) { setMessage(e instanceof Error ? e.message : "Account lookup failed.") }
    finally { setBusy(false) }
  }
  const cls = "mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
  return <fieldset disabled={busy} className="space-y-3">
    {banks.length ? <label className="block text-sm font-medium">Bank<select required className={cls} value={value.bankCode} onChange={e => { const bank = banks.find(b => b.code === e.target.value); onChange({ ...value, bankCode: bank?.code || "", bankName: bank?.name || "", accountName: "" }); setMessage(""); setResolved(false) }}><option value="">Select Nigerian bank</option>{banks.map(b => <option key={b.code} value={b.code}>{b.name}</option>)}</select></label>
      : <label className="block text-sm font-medium">Bank name<input required className={cls} value={value.bankName} onChange={e => onChange({ ...value, bankName: e.target.value, bankCode: "" })} /></label>}
    <label className="block text-sm font-medium">Account number<input required className={cls} inputMode="numeric" autoComplete="off" minLength={10} maxLength={10} value={value.accountNumber} onChange={e => { onChange({ ...value, accountNumber: e.target.value.replace(/\D/g, ""), accountName: "" }); setMessage(""); setResolved(false) }} /></label>
    <Button type="button" variant="outline" disabled={busy || !value.bankCode || !/^\d{10}$/.test(value.accountNumber)} onClick={() => void resolve()}>{busy ? "Checking account…" : "Fetch account name"}</Button>
    <label className="block text-sm font-medium">Account holder name<input required className={cls} readOnly={resolved} value={value.accountName} onChange={e => onChange({ ...value, accountName: e.target.value })} /></label>
    {message && <p role="status" className="text-xs text-muted-foreground">{message}</p>}
  </fieldset>
}
