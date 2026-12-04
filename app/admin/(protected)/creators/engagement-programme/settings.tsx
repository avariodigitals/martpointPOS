"use client"

import { useCallback, useEffect, useState } from "react"
import { Loader2, Save, ShieldCheck, LockKeyhole } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"

type Programme = {
  id: string
  name: string
  description: string
  status: "DRAFT" | "ACTIVE" | "PAUSED" | "CLOSED"
  invitationOnly: boolean
  defaultTermMonths: number
  approvalRequired: boolean
  renewalReviewDays: number
  budgetLimitNaira: number | null
  defaultAgreementTemplateKey: string
  currency: string
  effectiveFrom: string | null
  effectiveUntil: string | null
  notificationSettings: { emailEnabled: boolean; invitationReminderDays: number[]; deliverableReminderDays: number[]; engagementExpiryDays: number[] }
}

type Catalog = {
  programme: Programme
  types: { id: string; type_key: string; name: string; description: string; is_active: boolean; industries?: string[]; regions?: string[]; languages?: string[]; audiences?: string[]; objectives?: string[] }[]
  tiers: { id: string; name: string; description: string; monthly_min_naira: number | null; monthly_max_naira: number | null; is_active: boolean }[]
  templates: { id: string; name: string; version: number; status: string; content?: unknown; created_by?: string }[]
}

const inputClass = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
const dateText = (value: string | null) => value || ""

export default function EngagementProgrammeSettings() {
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [form, setForm] = useState<Programme | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [templateName, setTemplateName] = useState("Creator Engagement Agreement")
  const [templateContent, setTemplateContent] = useState("")
  const [templateBusy, setTemplateBusy] = useState(false)
  const [newType, setNewType] = useState({ key: "", name: "", description: "", industries: "", regions: "", languages: "", audiences: "", objectives: "" })
  const [newTier, setNewTier] = useState({ key: "", name: "", description: "", monthlyMin: "", monthlyMax: "", deliverables: "[]" })
  const [catalogBusy, setCatalogBusy] = useState("")

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [response, templateResponse] = await Promise.all([
        fetch("/api/admin/creators/engagement-programme", { cache: "no-store" }),
        fetch("/api/admin/creators/engagement-programme/templates", { cache: "no-store" }),
      ])
      const [data, templateData] = await Promise.all([response.json(), templateResponse.json()])
      if (!response.ok) throw new Error(data.error || "Could not load programme configuration")
      setCatalog(data)
      if (templateResponse.ok) {
        const templates = templateData.templates || []
        setCatalog((current) => current ? { ...current, templates } : { ...data, templates })
        const draft = templates.find((item: { status: string }) => item.status === "DRAFT")
        const content = draft?.content || templates[0]?.content
        if (content) setTemplateContent(JSON.stringify(content, null, 2))
      }
      setForm(data.programme)
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : "Could not load programme configuration" })
    } finally { setLoading(false) }
  }, [])

  useEffect(() => {
    const initialLoad = Promise.resolve().then(load)
    void initialLoad
  }, [load])

  async function save() {
    if (!form) return
    setSaving(true)
    setMessage(null)
    try {
      const response = await fetch("/api/admin/creators/engagement-programme", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name, description: form.description, status: form.status,
          defaultTermMonths: form.defaultTermMonths, approvalRequired: form.approvalRequired,
          renewalReviewDays: form.renewalReviewDays, budgetLimitNaira: form.budgetLimitNaira,
          notificationSettings: form.notificationSettings,
          defaultAgreementTemplateKey: form.defaultAgreementTemplateKey,
          effectiveFrom: form.effectiveFrom, effectiveUntil: form.effectiveUntil,
        }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Could not save changes")
      setMessage({ ok: true, text: "Programme configuration saved." })
      await load()
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : "Could not save changes" })
    } finally { setSaving(false) }
  }

  async function saveTemplate() {
    setTemplateBusy(true); setMessage(null)
    try {
      const content = JSON.parse(templateContent)
      const response = await fetch("/api/admin/creators/engagement-programme/templates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: templateName, content }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Could not create template")
      setMessage({ ok: true, text: `Draft template version ${data.template.version} created. A different authorized admin must review and approve it.` })
      await load()
    } catch (error) { setMessage({ ok: false, text: error instanceof Error ? error.message : "Template must be valid JSON." }) }
    finally { setTemplateBusy(false) }
  }

  async function approveTemplate(id: string) {
    setTemplateBusy(true); setMessage(null)
    try {
      const response = await fetch(`/api/admin/creators/engagement-programme/templates/${id}/approve`, { method: "POST" })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Could not approve template")
      setMessage({ ok: true, text: "Agreement template approved and locked." })
      await load()
    } catch (error) { setMessage({ ok: false, text: error instanceof Error ? error.message : "Could not approve template" }) }
    finally { setTemplateBusy(false) }
  }

  async function saveCatalog(body: Record<string, unknown>) {
    setCatalogBusy(String(body.kind)); setMessage(null)
    try { const response = await fetch("/api/admin/creators/engagement-programme/catalog", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); const data = await response.json(); if (!response.ok) throw new Error(data.error || "Could not save catalogue item"); setMessage({ ok: true, text: `${String(body.kind)} added to the internal catalogue.` }); await load() } catch (error) { setMessage({ ok: false, text: error instanceof Error ? error.message : "Could not save catalogue item" }) } finally { setCatalogBusy("") }
  }

  async function updateCatalog(kind: "type" | "tier", id: string, isActive: boolean, extra: Record<string, unknown> = {}) {
    setCatalogBusy(id)
    try { const response = await fetch("/api/admin/creators/engagement-programme/catalog", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, id, isActive, ...extra }) }); const data = await response.json(); if (!response.ok) throw new Error(data.error || "Could not update catalogue"); await load() } catch (error) { setMessage({ ok: false, text: error instanceof Error ? error.message : "Could not update catalogue" }) } finally { setCatalogBusy("") }
  }

  if (loading) return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
  if (!form || !catalog) return <p className="rounded-lg border p-5 text-sm text-destructive">{message?.text || "Programme data unavailable."}</p>

  return <div className="max-w-5xl space-y-6">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Creator Engagement Programme</h1>
        <p className="mt-1 text-sm text-muted-foreground">Private commercial collaboration configuration for selected active creators.</p>
      </div>
      <Button onClick={save} disabled={saving}>
        {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />} Save configuration
      </Button>
    </div>

    {message && <p role="status" className={`rounded-md border p-3 text-sm ${message.ok ? "text-green-700" : "text-destructive"}`}>{message.text}</p>}

    <Card>
      <CardHeader><CardTitle className="flex items-center gap-2 text-base"><ShieldCheck className="h-4 w-4" /> Programme rules</CardTitle></CardHeader>
      <CardContent className="grid gap-4 md:grid-cols-2">
        <label className="text-sm">Programme name<input className={`${inputClass} mt-1`} maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
        <label className="text-sm">Internal status<select className={`${inputClass} mt-1`} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as Programme["status"] })}>
          <option value="DRAFT">Draft</option><option value="PAUSED">Paused</option><option value="CLOSED">Closed</option><option value="ACTIVE">Active (requires approved default agreement template)</option>
        </select></label>
        <label className="text-sm md:col-span-2">Description<textarea className={`${inputClass} mt-1`} rows={3} maxLength={4000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
        <label className="text-sm">Default contract duration (months)<input className={`${inputClass} mt-1`} type="number" min={1} max={60} value={form.defaultTermMonths} onChange={(e) => setForm({ ...form, defaultTermMonths: Number(e.target.value) })} /></label>
        <label className="text-sm">Renewal review before expiry (days)<input className={`${inputClass} mt-1`} type="number" min={0} max={365} value={form.renewalReviewDays} onChange={(e) => setForm({ ...form, renewalReviewDays: Number(e.target.value) })} /></label>
        <label className="text-sm">Programme budget limit (NGN, optional)<input className={`${inputClass} mt-1`} type="number" min={0} step="0.01" value={form.budgetLimitNaira ?? ""} onChange={(e) => setForm({ ...form, budgetLimitNaira: e.target.value === "" ? null : Number(e.target.value) })} /></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm">Effective from<input className={`${inputClass} mt-1`} type="date" value={dateText(form.effectiveFrom)} onChange={(e) => setForm({ ...form, effectiveFrom: e.target.value || null })} /></label>
          <label className="text-sm">Effective until<input className={`${inputClass} mt-1`} type="date" value={dateText(form.effectiveUntil)} onChange={(e) => setForm({ ...form, effectiveUntil: e.target.value || null })} /></label>
        </div>
        <div className="rounded-md border p-3 text-sm md:col-span-2">
          <p className="flex items-center gap-2 font-medium"><LockKeyhole className="h-4 w-4" /> Invitation only</p>
          <p className="mt-1 text-muted-foreground">Fixed on for this programme. There is no public application or self-enrolment pathway.</p>
          <label className="mt-3 flex items-center gap-2">
            <input type="checkbox" checked={form.approvalRequired} onChange={(e) => setForm({ ...form, approvalRequired: e.target.checked })} />
            Require internal approval before invitation issuance
          </label>
        </div>
      </CardContent>
    </Card>

    <Card><CardHeader><CardTitle className="text-base">Programme notifications</CardTitle></CardHeader><CardContent className="grid gap-3 md:grid-cols-2"><label className="flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" checked={form.notificationSettings.emailEnabled} onChange={(e) => setForm({ ...form, notificationSettings: { ...form.notificationSettings, emailEnabled: e.target.checked } })}/>Send transactional programme emails using the verified MartPoint sender</label>{([ ["invitationReminderDays", "Invitation reminders (days before expiry)"], ["deliverableReminderDays", "Deliverable reminders (days before due)"], ["engagementExpiryDays", "Engagement expiry reminders (days before end)"] ] as const).map(([key, label]) => <label className="text-sm" key={key}>{label}<input className={`${inputClass} mt-1`} inputMode="numeric" value={form.notificationSettings[key].join(", ")} onChange={(e) => { const values = e.target.value.split(",").map((part) => Number(part.trim())).filter((n) => Number.isInteger(n) && n > 0); setForm({ ...form, notificationSettings: { ...form.notificationSettings, [key]: values } }) }}/></label>)}<p className="text-xs text-muted-foreground md:col-span-2">In-portal notices remain enabled. Enter whole days separated by commas; reminders are sent once per item and interval.</p></CardContent></Card>

    <Card><CardHeader><CardTitle className="text-base">Engagement types</CardTitle></CardHeader><CardContent className="space-y-3">
      <ul className="grid gap-2 sm:grid-cols-2">{catalog.types.map((item) => <li key={item.id} className="flex justify-between gap-2 rounded-md border px-3 py-2 text-sm"><span><span className="font-medium">{item.name}</span><span className="block text-xs text-muted-foreground">{item.description || item.type_key}</span></span><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={item.is_active} disabled={catalogBusy === item.id} onChange={(e) => void updateCatalog("type", item.id, e.target.checked)}/>Enabled</label></li>)}</ul>
      <div className="grid gap-2 rounded-md border p-3 sm:grid-cols-2"><label className="text-sm">Type key<input className={`${inputClass} mt-1`} value={newType.key} onChange={(e) => setNewType({ ...newType, key: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "_") })}/></label><label className="text-sm">Name<input className={`${inputClass} mt-1`} value={newType.name} onChange={(e) => setNewType({ ...newType, name: e.target.value })}/></label><label className="text-sm sm:col-span-2">Description<input className={`${inputClass} mt-1`} value={newType.description} onChange={(e) => setNewType({ ...newType, description: e.target.value })}/></label>{(["industries","regions","languages","audiences","objectives"] as const).map((field) => <label className="text-sm" key={field}>{field} (comma separated)<input className={`${inputClass} mt-1`} value={newType[field]} onChange={(e) => setNewType({ ...newType, [field]: e.target.value })}/></label>)}<Button size="sm" disabled={!!catalogBusy || !newType.key || !newType.name} onClick={() => void saveCatalog({ kind: "type", key: newType.key, name: newType.name, description: newType.description, ...Object.fromEntries((["industries","regions","languages","audiences","objectives"] as const).map((field) => [field, newType[field].split(",").map((v) => v.trim()).filter(Boolean)])) })}>Add engagement type</Button></div>
    </CardContent></Card>

    <Card><CardHeader><CardTitle className="text-base">Internal engagement tiers</CardTitle></CardHeader><CardContent className="space-y-2">
      {catalog.tiers.map((tier) => <div key={tier.id} className="flex flex-wrap items-start justify-between gap-2 rounded-md border px-3 py-2 text-sm"><div><p className="font-medium">{tier.name}</p><p className="text-xs text-muted-foreground">{tier.description}</p></div><p className="font-medium">{tier.monthly_min_naira == null ? "Custom" : `₦${tier.monthly_min_naira.toLocaleString("en-NG")}–₦${tier.monthly_max_naira?.toLocaleString("en-NG")}/month`}</p><div className="flex items-center gap-3"><Button size="sm" variant="outline" disabled={!!catalogBusy} onClick={() => { const minimum = window.prompt("Monthly minimum (NGN):", String(tier.monthly_min_naira ?? "")); const maximum = window.prompt("Monthly maximum (NGN):", String(tier.monthly_max_naira ?? "")); if (minimum != null && maximum != null) void updateCatalog("tier", tier.id, tier.is_active, { monthlyMinMinor: minimum === "" ? null : Math.round(Number(minimum) * 100), monthlyMaxMinor: maximum === "" ? null : Math.round(Number(maximum) * 100) }) }}>Edit range</Button><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={tier.is_active} disabled={catalogBusy === tier.id} onChange={(e) => void updateCatalog("tier", tier.id, e.target.checked)}/>Enabled</label></div></div>)}
      <div className="grid gap-2 rounded-md border p-3 sm:grid-cols-2"><label className="text-sm">Tier key<input className={`${inputClass} mt-1`} value={newTier.key} onChange={(e) => setNewTier({ ...newTier, key: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "_") })}/></label><label className="text-sm">Name<input className={`${inputClass} mt-1`} value={newTier.name} onChange={(e) => setNewTier({ ...newTier, name: e.target.value })}/></label><label className="text-sm">Monthly minimum (NGN)<input className={`${inputClass} mt-1`} type="number" min={0} step="0.01" value={newTier.monthlyMin} onChange={(e) => setNewTier({ ...newTier, monthlyMin: e.target.value })}/></label><label className="text-sm">Monthly maximum (NGN)<input className={`${inputClass} mt-1`} type="number" min={0} step="0.01" value={newTier.monthlyMax} onChange={(e) => setNewTier({ ...newTier, monthlyMax: e.target.value })}/></label><label className="text-sm sm:col-span-2">Description<input className={`${inputClass} mt-1`} value={newTier.description} onChange={(e) => setNewTier({ ...newTier, description: e.target.value })}/></label><label className="text-sm sm:col-span-2">Default deliverables (JSON)<textarea className={`${inputClass} mt-1 font-mono text-xs`} rows={3} value={newTier.deliverables} onChange={(e) => setNewTier({ ...newTier, deliverables: e.target.value })}/></label><Button size="sm" disabled={!!catalogBusy || !newTier.key || !newTier.name} onClick={() => { let deliverables: unknown; try { deliverables = JSON.parse(newTier.deliverables) } catch { setMessage({ ok: false, text: "Default deliverables must be valid JSON." }); return } if (!Array.isArray(deliverables)) { setMessage({ ok: false, text: "Default deliverables must be a JSON array." }); return } void saveCatalog({ kind: "tier", key: newTier.key, name: newTier.name, description: newTier.description, monthlyMinMinor: newTier.monthlyMin === "" ? null : Math.round(Number(newTier.monthlyMin) * 100), monthlyMaxMinor: newTier.monthlyMax === "" ? null : Math.round(Number(newTier.monthlyMax) * 100), defaultDeliverables: deliverables }) }}>Add internal tier</Button></div>
      <p className="pt-1 text-xs text-muted-foreground">Rates are internal proposed budget ranges. They are visible only in this permission-protected admin surface.</p>
    </CardContent></Card>

    <Card><CardHeader><CardTitle className="text-base">Agreement templates</CardTitle></CardHeader><CardContent>
      <label className="mb-4 block text-sm">Default template key<input className={`${inputClass} mt-1 max-w-sm`} value={form.defaultAgreementTemplateKey} onChange={(e) => setForm({ ...form, defaultAgreementTemplateKey: e.target.value })} /></label>
      {catalog.templates.length ? <ul className="space-y-2">{catalog.templates.map((template) => <li key={template.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm"><span>{template.name} · v{template.version}</span><span className="flex items-center gap-2">{template.status}{(template.status === "DRAFT" || template.status === "PENDING_APPROVAL") && <Button size="sm" variant="outline" disabled={templateBusy} onClick={() => void approveTemplate(template.id)}>Approve after review</Button>}</span></li>)}</ul> : <p className="text-sm text-muted-foreground">No Creator Engagement Agreement template has been approved yet.</p>}
      <div className="mt-5 space-y-3 rounded-md border p-4">
        <h3 className="text-sm font-semibold">Create a new template version</h3>
        <label className="block text-sm">Template name<input className={`${inputClass} mt-1`} value={templateName} onChange={(e) => setTemplateName(e.target.value)} /></label>
        <label className="block text-sm">Agreement clauses and Schedules A–F (JSON)<textarea className={`${inputClass} mt-1 font-mono text-xs`} rows={14} value={templateContent} onChange={(e) => setTemplateContent(e.target.value)} /></label>
        <Button variant="outline" disabled={templateBusy || !templateContent} onClick={() => void saveTemplate()}>{templateBusy && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}Save new draft version</Button>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">An approved template is immutable. Editing creates a new draft version; only a different authorized approver can approve it.</p>
    </CardContent></Card>
  </div>
}
