"use client"

import { useCallback, useEffect, useState } from "react"
import { Loader2, Handshake, CalendarDays, CircleDollarSign } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { DeliverableCard } from "./deliverable-card"
import { MetricReportForm } from "./metric-report-form"

type Proposal = {
  objective: string
  startsOn: string
  endsOn: string
  deliverables: { title: string; type: string; originalAssetQuantity: number; publicationQuantity: number; platform: string[]; dueOn: string | null; feeMinor: number | null }[]
  kpis: { metric: string; target: number | null; period: string; affectsPayment: boolean }[]
  compensation: { model: string; fixedAmountMinor: number | null; paymentSchedule: { label: string; amountMinor: number; dueOn: string | null }[]; maximumIncentiveMinor: number; usageRightsFeeMinor: number }
  contentRights: { organic: boolean; paidAdvertising: boolean; platforms: string[]; territory: string; durationMonths: number; editingAllowed: boolean; rawFootageAllowed: boolean; exclusivity: string }
  additionalTerms: string
}
type Invitation = {
  id: string; title: string; status: string; current_revision: number; expires_at: string | null
  creator_engagement_proposal_revisions: { revision: number; source: string; status: string; proposal: Proposal; created_at: string }[]
}
type CreatorAgreement = { id: string; agreement_reference: string; status: string; current_version: number; starts_on: string; ends_on: string; executed_at: string | null }
type PaymentSchedule = { id: string; milestone_key: string; description: string; amount_minor: number; currency: string; due_on: string | null; status: string; paid_amount_minor: number }
type Scorecard = { id: string; period_start: string; period_end: string; score: number | null; classification: string | null; results: { scores?: Record<string, number>; notes?: string }; agreed_at: string | null }
type ContentRight = { id: string; licence_type: string; platforms: string[]; organic_allowed: boolean; paid_ads_allowed: boolean; expires_on: string | null; status: string; territory: string }
type EngagementTermination = { id: string; grounds: string; reason: string; effective_date: string; status: string }
type Engagement = { id: string; status: string; starts_on: string; ends_on: string; creator_engagement_invitations: { title: string } | { title: string }[] | null; creator_engagement_agreements: CreatorAgreement | CreatorAgreement[] | null; creator_engagement_payment_schedules: PaymentSchedule[]; creator_engagement_scorecards: Scorecard[]; creator_content_usage_rights: ContentRight[]; creator_engagement_terminations: EngagementTermination[] }
type Deliverable = { id: string; title: string; brief: string; deliverable_type: string; platforms: string[]; original_asset_quantity: number; publication_quantity: number; submission_due_at: string | null; publication_due_at: string | null; acceptance_criteria: string[]; revision_limit: number; status: string; status_reason: string | null; creator_engagement_submissions: { revision: number; original_asset_urls: string[]; publication_urls: string[]; creator_notes: string | null; submitted_at: string }[] }
type EngagementKpi = { id: string; metric_name: string; definition: { period?: string; unit?: string; verificationRequired?: boolean } | null }
type EngagementMetricReport = { id: string; engagement_id: string; period_start: string; period_end: string; target_value: number | null; actual_value: number | null; verification_status: string; creator_engagement_kpis: { metric_name: string } | { metric_name: string }[] | null }

const naira = (minor: number | null | undefined) => minor == null ? "Negotiated" : `₦${(minor / 100).toLocaleString("en-NG")}`

export default function CreatorEngagements() {
  const [items, setItems] = useState<Invitation[]>([])
  const [engagements, setEngagements] = useState<Engagement[]>([])
  const [deliverables, setDeliverables] = useState<Deliverable[]>([])
  const [metricReports, setMetricReports] = useState<EngagementMetricReport[]>([])
  const [engagementKpis, setEngagementKpis] = useState<EngagementKpi[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState("")
  const [counter, setCounter] = useState<Invitation | null>(null)
  const [counterAmount, setCounterAmount] = useState("")
  const [counterNote, setCounterNote] = useState("")
  const [acknowledgements, setAcknowledgements] = useState<Record<string, { authority: boolean; reviewed: boolean; terms: boolean }>>({})
  const [privateProfile, setPrivateProfile] = useState({ taxCountryCode: "", taxReference: "", bankName: "", accountName: "", accountNumber: "" })
  const [privateBusy, setPrivateBusy] = useState(false)
  const [privateMessage, setPrivateMessage] = useState("")
  const [paymentRequest, setPaymentRequest] = useState<{ schedule: PaymentSchedule; amount: string; invoice: File | null } | null>(null)
  const load = useCallback(async () => {
    const [response, deliverableResponse, metricResponse] = await Promise.all([
      fetch("/api/creator/engagements", { cache: "no-store" }),
      fetch("/api/creator/engagements/deliverables", { cache: "no-store" }),
      fetch("/api/creator/engagements/metrics", { cache: "no-store" }),
    ])
    const [data, deliverableData, metricData] = await Promise.all([response.json(), deliverableResponse.json(), metricResponse.json()])
    if (!response.ok || !deliverableResponse.ok || !metricResponse.ok) throw new Error(data.error || deliverableData.error || metricData.error || "Could not load engagements")
    setItems(data.invitations || [])
    setEngagements(data.engagements || [])
    setDeliverables(deliverableData.deliverables || [])
    setMetricReports(metricData.reports || [])
    setEngagementKpis(metricData.kpis || [])
  }, [])
  useEffect(() => { void Promise.resolve().then(() => load()).catch((e) => setError(e.message)).finally(() => setLoading(false)) }, [load])
  useEffect(() => {
    void fetch("/api/creator/engagements/private-profile", { cache: "no-store" }).then((r) => r.ok ? r.json() : null).then((data) => {
      if (data) setPrivateProfile({ taxCountryCode: data.taxCountryCode || "", taxReference: data.tax?.taxReference || "", bankName: data.payment?.bankName || "", accountName: data.payment?.accountName || "", accountNumber: data.payment?.accountNumber || "" })
    }).catch(() => {})
  }, [])

  async function savePrivateProfile() {
    setPrivateBusy(true); setPrivateMessage("")
    try {
      const response = await fetch("/api/creator/engagements/private-profile", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(privateProfile) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Could not save private information")
      setPrivateMessage("Secure payment and tax details saved.")
    } catch (e) { setPrivateMessage(e instanceof Error ? e.message : "Could not save private information") }
    finally { setPrivateBusy(false) }
  }

  async function respond(item: Invitation, action: "ACCEPT" | "DECLINE" | "COUNTER", proposal?: Proposal) {
    setBusy(item.id); setError("")
    try {
      const response = await fetch("/api/creator/engagements", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ invitationId: item.id, action, proposal }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Could not save response")
      setCounter(null)
      await load()
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save response") }
    finally { setBusy(null) }
  }

  function beginCounter(item: Invitation, proposal: Proposal) {
    setCounter(item)
    setCounterAmount(proposal.compensation.fixedAmountMinor == null ? "" : String(proposal.compensation.fixedAmountMinor / 100))
    setCounterNote(proposal.additionalTerms || "")
  }

  function submitCounter(item: Invitation) {
    const current = item.creator_engagement_proposal_revisions.find((r) => r.revision === item.current_revision)?.proposal
    if (!current) return
    const amount = counterAmount.trim() ? Number(counterAmount) : null
    if (amount != null && (!Number.isFinite(amount) || amount < 0)) { setError("Enter a valid amount."); return }
    const proposal = { ...current, compensation: { ...current.compensation, fixedAmountMinor: amount == null ? null : Math.round(amount * 100) }, additionalTerms: counterNote }
    void respond(item, "COUNTER", proposal)
  }

  async function acceptAgreement(agreementId: string) {
    setBusy(agreementId); setError("")
    try {
      const response = await fetch(`/api/creator/engagements/agreements/${agreementId}/accept`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(acknowledgements[agreementId] || {}) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Could not accept agreement")
      await load()
    } catch (e) { setError(e instanceof Error ? e.message : "Could not accept agreement") }
    finally { setBusy(null) }
  }

  async function requestPayment() {
    if (!paymentRequest?.invoice) return
    setBusy(paymentRequest.schedule.id); setError("")
    try {
      const form = new FormData(); form.set("amountNaira", paymentRequest.amount); form.set("invoice", paymentRequest.invoice)
      const response = await fetch(`/api/creator/engagements/payments/${paymentRequest.schedule.id}/request`, { method: "POST", body: form })
      const data = await response.json(); if (!response.ok) throw new Error(data.error || "Could not submit invoice")
      setPaymentRequest(null); await load()
    } catch (e) { setError(e instanceof Error ? e.message : "Could not submit invoice") } finally { setBusy(null) }
  }

  async function agreeScorecard(id: string) {
    setBusy(id); setError("")
    try { const response = await fetch(`/api/creator/engagements/scorecards/${id}/agree`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acknowledge: true }) }); const data = await response.json(); if (!response.ok) throw new Error(data.error || "Could not acknowledge scorecard"); await load() } catch (e) { setError(e instanceof Error ? e.message : "Could not acknowledge scorecard") } finally { setBusy(null) }
  }

  if (loading) return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin" /></div>
  return <div className="mx-auto max-w-4xl space-y-5">
    <div><h1 className="text-2xl font-bold">Creator Engagements</h1><p className="mt-1 text-sm text-muted-foreground">Private commercial collaboration invitations from MartPoint.</p></div>
    {error && <p role="alert" className="rounded-md border border-destructive/30 p-3 text-sm text-destructive">{error}</p>}
    <Card><CardHeader><CardTitle className="text-base">Private payment and tax details</CardTitle><p className="text-xs text-muted-foreground">Encrypted before storage. Finance access is restricted. MartPoint will request only details needed for an approved payment.</p></CardHeader><CardContent className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm">Tax country code<input className="mt-1 w-full rounded-md border bg-background px-3 py-2" maxLength={2} placeholder="NG" value={privateProfile.taxCountryCode} onChange={(e) => setPrivateProfile({ ...privateProfile, taxCountryCode: e.target.value.toUpperCase() })}/></label>
      <label className="text-sm">Tax reference (optional)<input className="mt-1 w-full rounded-md border bg-background px-3 py-2" maxLength={120} value={privateProfile.taxReference} onChange={(e) => setPrivateProfile({ ...privateProfile, taxReference: e.target.value })}/></label>
      <label className="text-sm">Bank name<input className="mt-1 w-full rounded-md border bg-background px-3 py-2" maxLength={120} value={privateProfile.bankName} onChange={(e) => setPrivateProfile({ ...privateProfile, bankName: e.target.value })}/></label>
      <label className="text-sm">Account holder name<input className="mt-1 w-full rounded-md border bg-background px-3 py-2" maxLength={150} value={privateProfile.accountName} onChange={(e) => setPrivateProfile({ ...privateProfile, accountName: e.target.value })}/></label>
      <label className="text-sm">Account number<input className="mt-1 w-full rounded-md border bg-background px-3 py-2" inputMode="numeric" maxLength={10} value={privateProfile.accountNumber} onChange={(e) => setPrivateProfile({ ...privateProfile, accountNumber: e.target.value.replace(/\D/g, "") })}/></label>
      <div className="flex items-end gap-3"><Button disabled={privateBusy} onClick={() => void savePrivateProfile()}>{privateBusy && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}Save secure details</Button>{privateMessage && <p role="status" className="text-xs text-muted-foreground">{privateMessage}</p>}</div>
      <p className="text-xs text-muted-foreground sm:col-span-2">Do not enter BVN, card details or online banking credentials. Payment is never sent automatically.</p>
    </CardContent></Card>
    {!items.length && <Card><CardContent className="py-12 text-center"><Handshake className="mx-auto mb-3 h-9 w-9 text-muted-foreground"/><p className="font-medium">No engagement invitations</p><p className="mt-1 text-sm text-muted-foreground">Private invitations will appear here if MartPoint selects your profile.</p></CardContent></Card>}
    {items.map((item) => {
      const proposal = item.creator_engagement_proposal_revisions.find((r) => r.revision === item.current_revision)?.proposal
      const canRespond = ["ISSUED", "UNDER_NEGOTIATION"].includes(item.status) && (!item.expires_at || new Date(item.expires_at) > new Date())
      return <Card key={item.id}>
        <CardHeader><div className="flex flex-wrap justify-between gap-3"><div><CardTitle className="text-lg">{item.title}</CardTitle><p className="mt-1 text-xs text-muted-foreground">Proposal revision {item.current_revision} · {item.status.replaceAll("_", " ")}{item.expires_at ? ` · Expires ${new Date(item.expires_at).toLocaleDateString("en-GB")}` : ""}</p></div></div></CardHeader>
        <CardContent className="space-y-4">
          {!proposal ? <p className="text-sm text-muted-foreground">Proposal details are unavailable.</p> : <>
            <p className="text-sm">{proposal.objective}</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-md border p-3 text-sm"><CalendarDays className="mb-2 h-4 w-4 text-muted-foreground"/><p className="font-medium">Term</p><p className="text-muted-foreground">{proposal.startsOn} – {proposal.endsOn}</p></div>
              <div className="rounded-md border p-3 text-sm"><CircleDollarSign className="mb-2 h-4 w-4 text-muted-foreground"/><p className="font-medium">Compensation</p><p className="text-muted-foreground">{proposal.compensation.model.replaceAll("_", " ")} · {naira(proposal.compensation.fixedAmountMinor)}</p></div>
              <div className="rounded-md border p-3 text-sm"><Handshake className="mb-2 h-4 w-4 text-muted-foreground"/><p className="font-medium">Content rights</p><p className="text-muted-foreground">{proposal.contentRights.organic ? "Organic" : ""}{proposal.contentRights.paidAdvertising ? " · Paid advertising" : ""} · {proposal.contentRights.durationMonths} months</p></div>
            </div>
            <div><h3 className="mb-2 text-sm font-semibold">Deliverables</h3>{proposal.deliverables.length ? <ul className="space-y-2">{proposal.deliverables.map((d, i) => <li key={`${d.title}-${i}`} className="rounded-md border p-3 text-sm"><p className="font-medium">{d.title}</p><p className="text-muted-foreground">{d.originalAssetQuantity} original asset(s); {d.publicationQuantity} placement(s) · {d.platform.join(", ") || "platform to agree"}{d.feeMinor != null ? ` · ${naira(d.feeMinor)}` : ""}</p></li>)}</ul> : <p className="text-sm text-muted-foreground">No deliverables listed.</p>}</div>
            {!!proposal.kpis.length && <div><h3 className="mb-2 text-sm font-semibold">Performance indicators</h3><ul className="space-y-1 text-sm">{proposal.kpis.map((k, i) => <li key={`${k.metric}-${i}`}>{k.metric}: {k.target ?? "To agree"} / {k.period}{k.affectsPayment ? " · may affect payment under the proposal" : ""}</li>)}</ul></div>}
            {proposal.additionalTerms && <div><h3 className="mb-1 text-sm font-semibold">Additional terms</h3><p className="whitespace-pre-wrap text-sm text-muted-foreground">{proposal.additionalTerms}</p></div>}
          </>}
          {canRespond && proposal && <div className="flex flex-wrap gap-2 border-t pt-4">
            <Button disabled={busy === item.id} onClick={() => void respond(item, "ACCEPT")}>Accept proposal</Button>
            <Button variant="outline" disabled={busy === item.id} onClick={() => beginCounter(item, proposal)}>Request changes</Button>
            <Button variant="ghost" disabled={busy === item.id} onClick={() => void respond(item, "DECLINE")}>Decline</Button>
          </div>}
          {counter?.id === item.id && <div className="space-y-3 rounded-md border bg-muted/30 p-4">
            <h3 className="font-semibold">Request a proposal change</h3><p className="text-xs text-muted-foreground">Submitting creates a new proposal revision and sends it back for internal review.</p>
            <label className="block text-sm">Requested fixed amount (NGN)<input className="mt-1 w-full rounded-md border bg-background px-3 py-2" type="number" min="0" step="0.01" value={counterAmount} onChange={(e) => setCounterAmount(e.target.value)} /></label>
            <label className="block text-sm">Requested terms / explanation<textarea className="mt-1 w-full rounded-md border bg-background px-3 py-2" rows={3} maxLength={8000} value={counterNote} onChange={(e) => setCounterNote(e.target.value)} /></label>
            <div className="flex gap-2"><Button disabled={busy === item.id} onClick={() => submitCounter(item)}>Send change request</Button><Button variant="outline" onClick={() => setCounter(null)}>Cancel</Button></div>
          </div>}
        </CardContent>
      </Card>
    })}
    {engagements.map((engagement) => {
      const invite = Array.isArray(engagement.creator_engagement_invitations) ? engagement.creator_engagement_invitations[0] : engagement.creator_engagement_invitations
      const agreements = Array.isArray(engagement.creator_engagement_agreements) ? engagement.creator_engagement_agreements : engagement.creator_engagement_agreements ? [engagement.creator_engagement_agreements] : []
      return <Card key={engagement.id}>
        <CardHeader><CardTitle className="text-lg">{invite?.title || "Creator engagement"}</CardTitle><p className="text-sm text-muted-foreground">{engagement.status.replaceAll("_", " ")} · {engagement.starts_on} – {engagement.ends_on}</p></CardHeader>
        <CardContent className="space-y-3">{agreements.map((agreement) => <div key={agreement.id} className="rounded-md border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="font-semibold">Agreement {agreement.agreement_reference}</p><p className="text-xs text-muted-foreground">{agreement.status.replaceAll("_", " ")} · version {agreement.current_version}</p></div>
            {(["PENDING_EXECUTION", "EXECUTED"].includes(agreement.status)) && <a className="text-sm text-retail hover:underline" href={`/api/creator/engagements/agreements/${agreement.id}/document`} target="_blank" rel="noreferrer">View agreement PDF</a>}
          </div>
          {agreement.status === "PENDING_EXECUTION" && <div className="mt-4 space-y-2 border-t pt-3">
            <label className="flex items-start gap-2 text-sm"><input className="mt-1" type="checkbox" checked={!!acknowledgements[agreement.id]?.authority} onChange={(e) => setAcknowledgements((s) => ({ ...s, [agreement.id]: { authority: e.target.checked, reviewed: !!s[agreement.id]?.reviewed, terms: !!s[agreement.id]?.terms } }))}/>I confirm I am authorised to enter this commercial agreement.</label>
            <label className="flex items-start gap-2 text-sm"><input className="mt-1" type="checkbox" checked={!!acknowledgements[agreement.id]?.reviewed} onChange={(e) => setAcknowledgements((s) => ({ ...s, [agreement.id]: { authority: !!s[agreement.id]?.authority, reviewed: e.target.checked, terms: !!s[agreement.id]?.terms } }))}/>I reviewed the agreement PDF and confirm it is the document I intend to accept.</label>
            <label className="flex items-start gap-2 text-sm"><input className="mt-1" type="checkbox" checked={!!acknowledgements[agreement.id]?.terms} onChange={(e) => setAcknowledgements((s) => ({ ...s, [agreement.id]: { authority: !!s[agreement.id]?.authority, reviewed: !!s[agreement.id]?.reviewed, terms: e.target.checked } }))}/>I agree to all agreement clauses and schedules, including the independent commercial relationship.</label>
            <Button disabled={busy === agreement.id || !acknowledgements[agreement.id]?.authority || !acknowledgements[agreement.id]?.reviewed || !acknowledgements[agreement.id]?.terms} onClick={() => void acceptAgreement(agreement.id)}>{busy === agreement.id && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}Accept exact agreement</Button>
          </div>}
          {agreement.status === "EXECUTED" && <p className="mt-3 text-sm text-green-700">Accepted on {agreement.executed_at ? new Date(agreement.executed_at).toLocaleString("en-GB") : "recorded"}. Download your executed agreement using the PDF link above.</p>}
        </div>)}{!!engagement.creator_content_usage_rights?.length && <div className="space-y-2 border-t pt-3"><h3 className="text-sm font-semibold">Content usage rights</h3>{engagement.creator_content_usage_rights.map((right) => <div key={right.id} className="rounded-md border p-3 text-sm"><p className="font-medium">{right.licence_type} · {right.status.replaceAll("_", " ")}</p><p className="text-muted-foreground">{right.organic_allowed ? "Organic use" : "No organic use"}{right.paid_ads_allowed ? " · Paid advertising" : ""} · {right.platforms.join(", ") || "Platforms as agreed"} · {right.territory}{right.expires_on ? ` · expires ${right.expires_on}` : " · no expiry date"}</p></div>)}</div>}{!!engagement.creator_engagement_terminations?.length && <div className="space-y-2 border-t pt-3"><h3 className="text-sm font-semibold">Termination notices</h3>{engagement.creator_engagement_terminations.map((notice) => <div key={notice.id} className="rounded-md border p-3 text-sm"><p className="font-medium">{notice.grounds.replaceAll("_", " ")} · {notice.status.replaceAll("_", " ")} · effective {notice.effective_date}</p><p className="text-muted-foreground">{notice.reason}</p></div>)}</div>}{!!engagement.creator_engagement_scorecards?.length && <div className="space-y-2 border-t pt-3"><h3 className="text-sm font-semibold">Performance scorecards</h3>{engagement.creator_engagement_scorecards.map((scorecard) => <div key={scorecard.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm"><div><p className="font-medium">{scorecard.period_start} – {scorecard.period_end} · {scorecard.score ?? "—"}/100 · {scorecard.classification?.replaceAll("_", " ")}</p><p className="text-muted-foreground">{scorecard.results?.notes || "Reviewed performance summary"}</p></div>{!scorecard.agreed_at && <Button size="sm" variant="outline" disabled={busy === scorecard.id} onClick={() => void agreeScorecard(scorecard.id)}>Acknowledge review</Button>}{scorecard.agreed_at && <span className="text-xs text-muted-foreground">Acknowledged</span>}</div>)}</div>}{(engagementKpis.length > 0 || metricReports.some((report) => report.engagement_id === engagement.id)) && <MetricReportForm engagementId={engagement.id} kpis={engagementKpis} reports={metricReports} onSaved={() => void load()}/>}{!!engagement.creator_engagement_payment_schedules?.length && <div className="space-y-2 border-t pt-3"><h3 className="text-sm font-semibold">Contracted payment milestones</h3>{engagement.creator_engagement_payment_schedules.map((schedule) => <div key={schedule.id} className="rounded-md border p-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><div><p className="font-medium">{schedule.description}</p><p className="text-muted-foreground">{naira(schedule.amount_minor)} · {schedule.status.replaceAll("_", " ")}{schedule.due_on ? ` · due ${schedule.due_on}` : ""}</p></div>{["EARNED", "PARTIALLY_PAID"].includes(schedule.status) && <Button size="sm" variant="outline" onClick={() => setPaymentRequest({ schedule, amount: String((schedule.amount_minor - schedule.paid_amount_minor) / 100), invoice: null })}>Submit invoice</Button>}</div>{paymentRequest?.schedule.id === schedule.id && <div className="mt-3 grid gap-2 sm:grid-cols-3"><label>Amount (NGN)<input className="mt-1 w-full rounded border bg-background px-3 py-2" type="number" min="0.01" step="0.01" value={paymentRequest.amount} onChange={(e) => setPaymentRequest({ ...paymentRequest, amount: e.target.value })}/></label><label>PDF invoice<input className="mt-1 block w-full rounded border bg-background px-3 py-2" type="file" accept="application/pdf" onChange={(e) => setPaymentRequest({ ...paymentRequest, invoice: e.target.files?.[0] || null })}/></label><div className="flex items-end gap-2"><Button size="sm" disabled={busy === schedule.id || !paymentRequest.invoice} onClick={() => void requestPayment()}>{busy === schedule.id ? "Submitting…" : "Send for review"}</Button><Button size="sm" variant="ghost" onClick={() => setPaymentRequest(null)}>Cancel</Button></div></div>}</div>)}</div>}</CardContent>
      </Card>
    })}
    {!!deliverables.length && <section className="space-y-3"><h2 className="text-lg font-semibold">Deliverables and submissions</h2>{deliverables.map((deliverable) => <DeliverableCard key={deliverable.id} deliverable={deliverable} onSubmitted={() => void load()} />)}</section>}
  </div>
}
