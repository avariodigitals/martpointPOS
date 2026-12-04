"use client"

import { useCallback, useEffect, useState } from "react"
import { Handshake, Loader2, Plus, Send, ShieldCheck } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { parseNairaToMinor } from "@/lib/creator-engagement-money"

type Candidate = { id: string; creator_id: string; full_name: string; email: string; country: string | null; region: string | null; state: string | null; primary_category: string | null }
type Catalog = { id: string; name: string; is_active: boolean }[]
type Invitation = { id: string; title: string; status: string; current_revision: number; expires_at: string | null; approved_by: string | null; created_at: string; creators: Candidate | Candidate[] | null }
type Agreement = { id: string; engagement_id: string; agreement_reference: string; status: string; current_version: number; starts_on: string; ends_on: string }

function dateOffset(months: number) { const date = new Date(); date.setMonth(date.getMonth() + months); return date.toISOString().slice(0, 10) }

export default function EngagementInvitations() {
  const [candidates, setCandidates] = useState<Candidate[]>([])
  const [types, setTypes] = useState<Catalog>([])
  const [tiers, setTiers] = useState<Catalog>([])
  const [invitations, setInvitations] = useState<Invitation[]>([])
  const [agreements, setAgreements] = useState<Agreement[]>([])
  const [programmeActive, setProgrammeActive] = useState(false)
  const [loading, setLoading] = useState(true)
  const [createOpen, setCreateOpen] = useState(false)
  const [busy, setBusy] = useState("")
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")
  const [advancedProposal, setAdvancedProposal] = useState("")
  const [form, setForm] = useState({ creatorId: "", title: "", typeId: "", tierId: "", objective: "", startsOn: dateOffset(0), endsOn: dateOffset(3), amount: "", deliverable: "Original short-form video", platforms: "Instagram, TikTok" })

  const load = useCallback(async () => {
    const [candidateResponse, invitationResponse, programmeResponse, agreementResponse] = await Promise.all([
      fetch("/api/admin/creators/engagements/candidates", { cache: "no-store" }),
      fetch("/api/admin/creators/engagements/invitations", { cache: "no-store" }),
      fetch("/api/admin/creators/engagement-programme", { cache: "no-store" }),
      fetch("/api/admin/creators/engagements/agreements", { cache: "no-store" }),
    ])
    const [candidateData, invitationData, programmeData, agreementData] = await Promise.all([candidateResponse.json(), invitationResponse.json(), programmeResponse.json(), agreementResponse.json()])
    if (!candidateResponse.ok || !invitationResponse.ok) throw new Error(candidateData.error || invitationData.error || "Could not load engagement records")
    setCandidates(candidateData.creators || [])
    setInvitations(invitationData.invitations || [])
    if (agreementResponse.ok) setAgreements(agreementData.agreements || [])
    if (programmeResponse.ok) {
      setTypes((programmeData.types || []).filter((x: { is_active: boolean }) => x.is_active))
      setTiers((programmeData.tiers || []).filter((x: { is_active: boolean }) => x.is_active))
      setProgrammeActive(programmeData.programme?.status === "ACTIVE")
    }
  }, [])
  useEffect(() => { void Promise.resolve().then(load).catch((e) => setError(e.message)).finally(() => setLoading(false)) }, [load])

  async function create() {
    setBusy("create"); setError(""); setMessage("")
    const amountMinor = form.amount === "" ? null : parseNairaToMinor(form.amount)
    if (amountMinor === null) { setError("Enter a valid NGN amount with no more than two decimal places."); setBusy(""); return }
    const proposal = {
      objective: form.objective,
      industries: [], regions: [], audience: "",
      languages: [], startsOn: form.startsOn, endsOn: form.endsOn,
      deliverables: [{ title: form.deliverable, type: "VIDEO", originalAssetQuantity: 1, publicationQuantity: 1, platform: form.platforms.split(",").map((v) => v.trim()).filter(Boolean), acceptanceCriteria: ["Follows approved brief and MartPoint brand requirements", "Evidence of publication and correct tracking link supplied"], dueOn: null, feeMinor: null }],
      kpis: [],
      compensation: { model: "MONTHLY_FIXED", fixedAmountMinor: amountMinor, paymentSchedule: [], maximumIncentiveMinor: 0, usageRightsFeeMinor: 0, vatBasisPoints: 0, withholdingBasisPoints: 0, reimbursementsAllowed: false },
      contentRights: { organic: true, paidAdvertising: false, platforms: form.platforms.split(",").map((v) => v.trim()).filter(Boolean), territory: "Nigeria", durationMonths: 3, editingAllowed: false, rawFootageAllowed: false, exclusivity: "" },
      additionalTerms: "",
    }
    try {
      let proposalPayload = proposal
      if (advancedProposal.trim()) {
        try { proposalPayload = JSON.parse(advancedProposal) } catch { throw new Error("Advanced proposal terms must be valid JSON.") }
      }
      const response = await fetch("/api/admin/creators/engagements/invitations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ creatorId: form.creatorId, title: form.title, typeId: form.typeId || null, tierId: form.tierId || null, proposal: proposalPayload }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Could not create invitation")
      setMessage("Invitation proposal created and submitted for internal approval.")
      setCreateOpen(false)
      await load()
    } catch (e) { setError(e instanceof Error ? e.message : "Could not create invitation") }
    finally { setBusy("") }
  }

  async function action(invitation: Invitation, action: "approve" | "issue") {
    setBusy(invitation.id); setError(""); setMessage("")
    try {
      const response = await fetch(`/api/admin/creators/engagements/invitations/${invitation.id}/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(action === "issue" ? { confirmIssue: true, expiresInDays: 14 } : {}) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || `Could not ${action} invitation`)
      setMessage(action === "approve" ? "Invitation proposal approved." : "Invitation issued to the creator.")
      await load()
    } catch (e) { setError(e instanceof Error ? e.message : `Could not ${action} invitation`) }
    finally { setBusy("") }
  }

  async function adoptCounterproposal(invitation: Invitation) {
    setBusy(invitation.id); setError(""); setMessage("")
    try {
      const response = await fetch(`/api/admin/creators/engagements/invitations/${invitation.id}/adopt-counterproposal`, { method: "POST" })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Could not submit counterproposal")
      setMessage(`Creator counterproposal adopted as revision ${data.revision}; it requires fresh internal approval.`)
      await load()
    } catch (e) { setError(e instanceof Error ? e.message : "Could not submit counterproposal") }
    finally { setBusy("") }
  }

  async function createAgreement(invitation: Invitation) {
    setBusy(invitation.id); setError(""); setMessage("")
    try {
      const response = await fetch("/api/admin/creators/engagements/agreements", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ invitationId: invitation.id }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Could not generate agreement")
      setMessage(`Preview ${data.reference} generated. Open the agreement PDF below and submit it for approval after review.`)
      await load()
    } catch (e) { setError(e instanceof Error ? e.message : "Could not generate agreement") }
    finally { setBusy("") }
  }

  async function agreementAction(agreement: Agreement, action: "submit" | "approve" | "issue") {
    setBusy(agreement.id); setError(""); setMessage("")
    try {
      const response = await fetch(`/api/admin/creators/engagements/agreements/${agreement.id}/${action}`, { method: "POST" })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || `Could not ${action} agreement`)
      setMessage(`Agreement ${agreement.agreement_reference}: ${action} complete.`)
      await load()
    } catch (e) { setError(e instanceof Error ? e.message : `Could not ${action} agreement`) }
    finally { setBusy("") }
  }

  if (loading) return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin" /></div>
  return <div className="space-y-6">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-2xl font-bold">Engagement invitations</h1><p className="mt-1 text-sm text-muted-foreground">Private proposals for active, eligibility-reviewed creators.</p></div><Button onClick={() => setCreateOpen(!createOpen)}><Plus className="mr-2 h-4 w-4"/>New proposal</Button></div>
    {!programmeActive && <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">The programme is not active. Invitation proposals cannot be created or issued until a compliance-approved agreement template is configured and the programme is activated.</div>}
    {error && <p role="alert" className="rounded-md border border-destructive/30 p-3 text-sm text-destructive">{error}</p>}{message && <p role="status" className="rounded-md border border-green-300 p-3 text-sm text-green-800">{message}</p>}
    {createOpen && <Card><CardHeader><CardTitle className="text-base">Create proposal for internal approval</CardTitle></CardHeader><CardContent className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm">Eligible creator<select className="mt-1 w-full rounded-md border bg-background px-3 py-2" value={form.creatorId} onChange={(e) => setForm({ ...form, creatorId: e.target.value })}><option value="">Select a creator</option>{candidates.map((c) => <option key={c.id} value={c.id}>{c.full_name} · {c.creator_id}</option>)}</select></label>
      <label className="text-sm">Engagement title<input className="mt-1 w-full rounded-md border bg-background px-3 py-2" maxLength={180} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })}/></label>
      <label className="text-sm">Engagement type<select className="mt-1 w-full rounded-md border bg-background px-3 py-2" value={form.typeId} onChange={(e) => setForm({ ...form, typeId: e.target.value })}><option value="">Select type</option>{types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
      <label className="text-sm">Internal tier<select className="mt-1 w-full rounded-md border bg-background px-3 py-2" value={form.tierId} onChange={(e) => setForm({ ...form, tierId: e.target.value })}><option value="">Select tier</option>{tiers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
      <label className="text-sm sm:col-span-2">Campaign objective<textarea className="mt-1 w-full rounded-md border bg-background px-3 py-2" rows={3} value={form.objective} onChange={(e) => setForm({ ...form, objective: e.target.value })}/></label>
      <label className="text-sm">Start date<input className="mt-1 w-full rounded-md border bg-background px-3 py-2" type="date" value={form.startsOn} onChange={(e) => setForm({ ...form, startsOn: e.target.value })}/></label>
      <label className="text-sm">End date<input className="mt-1 w-full rounded-md border bg-background px-3 py-2" type="date" value={form.endsOn} onChange={(e) => setForm({ ...form, endsOn: e.target.value })}/></label>
      <label className="text-sm">Monthly fixed compensation (NGN)<input className="mt-1 w-full rounded-md border bg-background px-3 py-2" type="number" min="0" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })}/></label>
      <label className="text-sm">Original asset deliverable<input className="mt-1 w-full rounded-md border bg-background px-3 py-2" value={form.deliverable} onChange={(e) => setForm({ ...form, deliverable: e.target.value })}/></label>
      <label className="text-sm">Target platforms (comma separated)<input className="mt-1 w-full rounded-md border bg-background px-3 py-2" value={form.platforms} onChange={(e) => setForm({ ...form, platforms: e.target.value })}/></label>
      <label className="text-sm sm:col-span-2">Advanced commercial terms (optional JSON)<textarea className="mt-1 w-full rounded-md border bg-background px-3 py-2 font-mono text-xs" rows={8} placeholder='Override the proposal object for targeting, KPIs, payment milestones, rights, tax rates and custom terms.' value={advancedProposal} onChange={(e) => setAdvancedProposal(e.target.value)}/><span className="mt-1 block text-xs text-muted-foreground">The server validates the full proposal schema and budget exposure. Leave blank to use the form above.</span></label>
      <div className="flex items-end gap-2"><Button onClick={create} disabled={busy === "create" || !programmeActive || !form.creatorId || !form.title || !form.objective || !form.amount}>{busy === "create" && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}Submit for approval</Button><Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button></div>
    </CardContent></Card>}
    {!invitations.length ? <Card><CardContent className="py-12 text-center"><Handshake className="mx-auto mb-3 h-8 w-8 text-muted-foreground"/><p className="font-medium">No proposals yet</p><p className="mt-1 text-sm text-muted-foreground">Drafts and invitation history will appear here.</p></CardContent></Card> : <Card><CardContent className="divide-y p-0">{invitations.map((item) => { const creator = Array.isArray(item.creators) ? item.creators[0] : item.creators; return <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 p-4"><div><p className="font-medium">{item.title}</p><p className="text-sm text-muted-foreground">{creator?.full_name || "Creator"} · revision {item.current_revision} · {item.status.replaceAll("_", " ")}</p>{item.expires_at && <p className="text-xs text-muted-foreground">Expires {new Date(item.expires_at).toLocaleDateString("en-GB")}</p>}</div><div className="flex flex-wrap gap-2">{item.status === "UNDER_NEGOTIATION" && <Button variant="outline" size="sm" disabled={!!busy} onClick={() => void adoptCounterproposal(item)}>Adopt counterproposal</Button>}{item.status === "PENDING_INTERNAL_APPROVAL" && <Button variant="outline" size="sm" disabled={!!busy} onClick={() => void action(item,"approve")}><ShieldCheck className="mr-1 h-4 w-4"/>Approve</Button>}{item.status === "PENDING_INTERNAL_APPROVAL" && item.approved_by && <Button size="sm" disabled={!!busy} onClick={() => void action(item,"issue")}><Send className="mr-1 h-4 w-4"/>Issue</Button>}{item.status === "ACCEPTED" && <Button size="sm" disabled={!!busy} onClick={() => void createAgreement(item)}>Generate agreement preview</Button>}</div></div>})}</CardContent></Card>}
    <div><h2 className="mb-3 text-lg font-semibold">Agreements</h2>{!agreements.length ? <p className="text-sm text-muted-foreground">No agreements generated.</p> : <Card><CardContent className="divide-y p-0">{agreements.map((agreement) => <div key={agreement.id} className="flex flex-wrap items-center justify-between gap-3 p-4"><div><p className="font-medium">{agreement.agreement_reference} · {agreement.status.replaceAll("_", " ")}</p><p className="text-sm text-muted-foreground">{agreement.starts_on} – {agreement.ends_on} · version {agreement.current_version}</p><div className="flex gap-3"><a className="text-sm text-retail hover:underline" target="_blank" rel="noreferrer" href={`/api/admin/creators/engagements/agreements/${agreement.id}/document`}>Review preview PDF</a>{agreement.status === "EXECUTED" && <a className="text-sm text-retail hover:underline" href={`/admin/creators/engagements/${agreement.engagement_id}`}>Manage delivery</a>}</div></div><div className="flex flex-wrap gap-2">{agreement.status === "DRAFT" && <Button size="sm" variant="outline" disabled={!!busy} onClick={() => void agreementAction(agreement,"submit")}>Submit for approval</Button>}{agreement.status === "PENDING_APPROVAL" && <Button size="sm" variant="outline" disabled={!!busy} onClick={() => void agreementAction(agreement,"approve")}>Approve</Button>}{agreement.status === "ISSUED" && <Button size="sm" disabled={!!busy} onClick={() => void agreementAction(agreement,"issue")}><Send className="mr-1 h-4 w-4"/>Send for execution</Button>}</div></div>)}</CardContent></Card>}</div>
  </div>
}
