"use client"

import { useCallback, useEffect, useState } from "react"
import { Loader2, Plus, ExternalLink } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import EngagementOperations from "./operations"
import { MetricReview } from "./metric-review"

type Deliverable = { id: string; title: string; brief: string; status: string; contract_deliverable_index: number; fee_minor: number | null; submission_due_at: string | null; creator_engagement_submissions: { id: string; revision: number; original_asset_urls: string[]; publication_urls: string[]; creator_notes: string | null; submitted_at: string }[] }
type CampaignLink = { id: string; destination_url: string; utm_campaign: string; status: string; expires_at: string | null; attribution?: { CLICK: number; LEAD: number; DEMO: number; SIGNUP: number; CUSTOMER: number } }
type ScorecardTemplate = { id: string; name: string; version: number; metrics: { key: string; label: string; weight: number }[] }

const initialForm = { contractIndex: 1, brief: "", submissionDueAt: "", publicationDueAt: "", durationSeconds: "", cta: "", trackingLink: "" }

export default function EngagementDelivery({ engagementId }: { engagementId: string }) {
  const [deliverables, setDeliverables] = useState<Deliverable[]>([])
  const [campaignLinks, setCampaignLinks] = useState<CampaignLink[]>([])
  const [scorecards, setScorecards] = useState<{ id: string; period_start: string; period_end: string; score: number; classification: string; agreed_at: string | null }[]>([])
  const [scorecardTemplate, setScorecardTemplate] = useState<ScorecardTemplate | null>(null)
  const [scoreValues, setScoreValues] = useState<Record<string, number | undefined>>({})
  const [scorePeriod, setScorePeriod] = useState({ start: new Date().toISOString().slice(0, 10), end: new Date().toISOString().slice(0, 10) })
  const [campaignForm, setCampaignForm] = useState({ destinationUrl: "https://martpoint.com.ng/", utmCampaign: "creator-engagement", attributionWindowDays: 30 })
  const [form, setForm] = useState(initialForm)
  const [reviewReasons, setReviewReasons] = useState<Record<string, string>>({})
  const [evidence, setEvidence] = useState<Record<string, { url: string }[]>>({})
  const [busy, setBusy] = useState("")
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")
  const load = useCallback(async () => {
    const [response, linkResponse, scoreResponse] = await Promise.all([fetch(`/api/admin/creators/engagements/${engagementId}/deliverables`, { cache: "no-store" }), fetch(`/api/admin/creators/engagements/${engagementId}/campaign-links`, { cache: "no-store" }), fetch(`/api/admin/creators/engagements/${engagementId}/scorecards`, { cache: "no-store" })])
    const [data, linkData, scoreData] = await Promise.all([response.json(), linkResponse.json(), scoreResponse.json()])
    if (!response.ok) throw new Error(data.error || "Could not load deliverables")
    setDeliverables(data.deliverables || []); if (linkResponse.ok) setCampaignLinks(linkData.links || []); if (scoreResponse.ok) { setScorecards(scoreData.scorecards || []); setScorecardTemplate(scoreData.templates?.[0] || null) }
  }, [engagementId])
  useEffect(() => { void Promise.resolve().then(load).catch((e) => setError(e.message)) }, [load])

  async function assign() {
    setBusy("assign"); setError(""); setMessage("")
    const dateTime = (value: string) => value ? new Date(`${value}T23:59:00`).toISOString() : null
    try {
      const response = await fetch(`/api/admin/creators/engagements/${engagementId}/deliverables`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        contractIndex: form.contractIndex, brief: form.brief, submissionDueAt: dateTime(form.submissionDueAt), publicationDueAt: dateTime(form.publicationDueAt),
        durationSeconds: form.durationSeconds ? Number(form.durationSeconds) : null, cta: form.cta || null, trackingLink: form.trackingLink || null, reviewerUserId: null,
      }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Could not assign deliverable")
      setMessage("Contracted deliverable assigned to the creator."); setForm(initialForm); await load()
    } catch (e) { setError(e instanceof Error ? e.message : "Could not assign deliverable") }
    finally { setBusy("") }
  }

  async function review(deliverable: Deliverable, decision: "APPROVED" | "REVISION_REQUIRED" | "REJECTED" | "DISPUTED") {
    setBusy(deliverable.id); setError(""); setMessage("")
    try {
      const response = await fetch(`/api/admin/creators/engagements/deliverables/${deliverable.id}/review`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision, reason: reviewReasons[deliverable.id] || "Reviewed against the agreed acceptance criteria.", rubric: {} }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Could not save review")
      setMessage(`Review saved: ${decision.replaceAll("_", " ")}.`); await load()
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save review") }
    finally { setBusy("") }
  }

  async function loadEvidence(submissionId: string) {
    const response = await fetch(`/api/admin/creators/engagements/submissions/${submissionId}/evidence`, { cache: "no-store" })
    if (response.ok) { const data = await response.json(); setEvidence((s) => ({ ...s, [submissionId]: data.evidence || [] })) }
  }

  async function createCampaignLink() {
    setBusy("campaign"); setError("")
    try { const response = await fetch(`/api/admin/creators/engagements/${engagementId}/campaign-links`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(campaignForm) }); const data = await response.json(); if (!response.ok) throw new Error(data.error || "Could not create link"); setMessage("Tracked campaign link created."); await load() } catch (e) { setError(e instanceof Error ? e.message : "Could not create link") } finally { setBusy("") }
  }

  async function transition(deliverable: Deliverable, status: "SCHEDULED" | "PUBLISHED" | "DELIVERED" | "VERIFIED" | "COMPLETED") {
    const reason = window.prompt(`Reason/evidence for ${status.toLowerCase().replaceAll("_", " ")}:`)
    if (!reason || reason.trim().length < 5) return
    const evidence = status === "VERIFIED" ? (window.prompt("Paste publication/evidence HTTPS URL(s), comma separated:") || "").split(",").map((value) => value.trim()).filter(Boolean) : []
    if (status === "VERIFIED" && !evidence.length) return
    setBusy(deliverable.id); setError("")
    try { const response = await fetch(`/api/admin/creators/engagements/deliverables/${deliverable.id}/transition`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status, reason, evidence }) }); const data = await response.json(); if (!response.ok) throw new Error(data.error || "Could not update deliverable status"); setMessage(`Deliverable updated to ${status.replaceAll("_", " ")}.`); await load() } catch (e) { setError(e instanceof Error ? e.message : "Could not update deliverable status") } finally { setBusy("") }
  }

  async function submitScorecard() {
    if (!scorecardTemplate) return
    setBusy("scorecard"); setError("")
    try { const scores = Object.fromEntries(Object.entries(scoreValues).filter((entry): entry is [string, number] => entry[1] != null)); const response = await fetch(`/api/admin/creators/engagements/${engagementId}/scorecards`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ periodStart: scorePeriod.start, periodEnd: scorePeriod.end, scores, notes: "Reviewed against the approved scorecard rubric." }) }); const data = await response.json(); if (!response.ok) throw new Error(data.error || "Could not save scorecard"); setMessage(`Scorecard recorded: ${data.scorecard.score}/100 (${data.scorecard.classification}).`); await load() } catch (e) { setError(e instanceof Error ? e.message : "Could not save scorecard") } finally { setBusy("") }
  }

  return <div className="mx-auto max-w-5xl space-y-5">
    <div><h1 className="text-2xl font-bold">Engagement delivery</h1><p className="text-sm text-muted-foreground">Assign only deliverables listed in the executed agreement.</p></div>
    {error && <p role="alert" className="rounded border border-destructive/30 p-3 text-sm text-destructive">{error}</p>}{message && <p role="status" className="rounded border border-green-300 p-3 text-sm text-green-800">{message}</p>}
    <Card><CardHeader><CardTitle className="text-base">Assign contracted deliverable</CardTitle></CardHeader><CardContent className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm">Contract deliverable number<input className="mt-1 w-full rounded border bg-background p-2" type="number" min={1} value={form.contractIndex} onChange={(e) => setForm({ ...form, contractIndex: Number(e.target.value) })}/></label>
      <label className="text-sm">Brief<textarea className="mt-1 w-full rounded border bg-background p-2" rows={3} value={form.brief} onChange={(e) => setForm({ ...form, brief: e.target.value })}/></label>
      <label className="text-sm">Submission deadline<input className="mt-1 w-full rounded border bg-background p-2" type="date" value={form.submissionDueAt} onChange={(e) => setForm({ ...form, submissionDueAt: e.target.value })}/></label>
      <label className="text-sm">Publication deadline<input className="mt-1 w-full rounded border bg-background p-2" type="date" value={form.publicationDueAt} onChange={(e) => setForm({ ...form, publicationDueAt: e.target.value })}/></label>
      <label className="text-sm">Content duration (seconds)<input className="mt-1 w-full rounded border bg-background p-2" type="number" min={1} value={form.durationSeconds} onChange={(e) => setForm({ ...form, durationSeconds: e.target.value })}/></label>
      <label className="text-sm">Call to action<input className="mt-1 w-full rounded border bg-background p-2" value={form.cta} onChange={(e) => setForm({ ...form, cta: e.target.value })}/></label>
      <label className="text-sm sm:col-span-2">Approved tracking link<input className="mt-1 w-full rounded border bg-background p-2" type="url" value={form.trackingLink} onChange={(e) => setForm({ ...form, trackingLink: e.target.value })}/></label>
      <div><Button disabled={busy === "assign" || form.brief.trim().length < 10} onClick={() => void assign()}>{busy === "assign" && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}<Plus className="mr-1 h-4 w-4"/>Assign</Button></div>
    </CardContent></Card>
    <Card><CardHeader><CardTitle className="text-base">Campaign tracking links</CardTitle><p className="text-sm text-muted-foreground">Links use the existing Creator Network referral capture and UTM attribution.</p></CardHeader><CardContent className="space-y-3"><div className="grid gap-2 sm:grid-cols-3"><label className="text-sm">MartPoint destination<input className="mt-1 w-full rounded border bg-background p-2" type="url" value={campaignForm.destinationUrl} onChange={(e) => setCampaignForm({ ...campaignForm, destinationUrl: e.target.value })}/></label><label className="text-sm">Campaign name<input className="mt-1 w-full rounded border bg-background p-2" value={campaignForm.utmCampaign} onChange={(e) => setCampaignForm({ ...campaignForm, utmCampaign: e.target.value })}/></label><label className="text-sm">Attribution window (days)<input className="mt-1 w-full rounded border bg-background p-2" type="number" min={1} max={365} value={campaignForm.attributionWindowDays} onChange={(e) => setCampaignForm({ ...campaignForm, attributionWindowDays: Number(e.target.value) })}/></label></div><Button size="sm" disabled={!!busy} onClick={() => void createCampaignLink()}>{busy === "campaign" ? "Creating…" : "Create tracked link"}</Button>{campaignLinks.map((link) => <div className="rounded border p-3 text-sm" key={link.id}><p className="font-medium">{link.utm_campaign} · {link.status}</p><p className="mb-1 text-xs text-muted-foreground">Clicks {link.attribution?.CLICK || 0} · leads {link.attribution?.LEAD || 0} · demos {link.attribution?.DEMO || 0} · customers {link.attribution?.CUSTOMER || 0}</p><a className="break-all text-retail underline" href={link.destination_url} target="_blank" rel="noreferrer">{link.destination_url}</a></div>)}</CardContent></Card>
    <Card><CardHeader><CardTitle className="text-base">Performance scorecards</CardTitle><p className="text-sm text-muted-foreground">Score metrics with an approved template; results are versioned and visible to the creator. Leave unmeasured items blank; the system will not turn missing data into zero.</p></CardHeader><CardContent className="space-y-3">{scorecardTemplate ? <><p className="text-xs text-muted-foreground">{scorecardTemplate.name} · v{scorecardTemplate.version}</p><div className="grid gap-2 sm:grid-cols-2"><label className="text-sm">Period start<input className="mt-1 w-full rounded border bg-background p-2" type="date" value={scorePeriod.start} onChange={(e) => setScorePeriod({ ...scorePeriod, start: e.target.value })}/></label><label className="text-sm">Period end<input className="mt-1 w-full rounded border bg-background p-2" type="date" value={scorePeriod.end} onChange={(e) => setScorePeriod({ ...scorePeriod, end: e.target.value })}/></label>{scorecardTemplate.metrics.map((metric) => <label className="text-sm" key={metric.key}>{metric.label} · {metric.weight}%<input className="mt-1 w-full rounded border bg-background p-2" type="number" min={0} max={100} placeholder="Not scored" value={scoreValues[metric.key] ?? ""} onChange={(e) => setScoreValues({ ...scoreValues, [metric.key]: e.target.value === "" ? undefined : Number(e.target.value) })}/></label>)}</div><Button size="sm" disabled={!!busy || !scorePeriod.start || !scorePeriod.end || scorecardTemplate.metrics.some((m) => scoreValues[m.key] == null)} onClick={() => void submitScorecard()}>{busy === "scorecard" ? "Saving…" : "Record reviewed scorecard"}</Button></> : <p className="text-sm text-muted-foreground">No approved scorecard template applies. Review drafts under Creator scorecard templates.</p>}{scorecards.map((score) => <div key={score.id} className="rounded border p-3 text-sm">{score.period_start} – {score.period_end} · {score.score}/100 · {score.classification.replaceAll("_", " ")} {score.agreed_at ? "· creator acknowledged" : "· awaiting acknowledgement"}</div>)}</CardContent></Card>
    {deliverables.map((deliverable) => <Card key={deliverable.id}><CardHeader><div className="flex flex-wrap justify-between gap-2"><CardTitle className="text-base">{deliverable.title}</CardTitle><span className="text-xs">{deliverable.status.replaceAll("_", " ")}</span></div><p className="text-sm text-muted-foreground">Contract item {deliverable.contract_deliverable_index}{deliverable.fee_minor != null ? ` · ₦${(deliverable.fee_minor / 100).toLocaleString("en-NG")}` : ""}</p></CardHeader>
      <CardContent className="space-y-3">{deliverable.brief && <p className="whitespace-pre-wrap text-sm">{deliverable.brief}</p>}
        {(deliverable.creator_engagement_submissions || []).map((submission) => <div key={submission.id} className="rounded border p-3"><p className="text-sm font-medium">Revision {submission.revision} · {new Date(submission.submitted_at).toLocaleString("en-GB")}</p><div className="mt-2 space-y-1 text-xs">{submission.original_asset_urls.map((url, i) => <p key={`o${i}`}>Asset {i + 1}: <a className="text-retail underline" href={url} target="_blank" rel="noreferrer">{url}</a></p>)}{submission.publication_urls.map((url, i) => <p key={`p${i}`}>Publication {i + 1}: <a className="text-retail underline" href={url} target="_blank" rel="noreferrer">{url}</a></p>)}</div>{submission.creator_notes && <p className="mt-2 text-sm">{submission.creator_notes}</p>}
          <Button className="mt-2" size="sm" variant="outline" onClick={() => void loadEvidence(submission.id)}>Load private evidence</Button>{evidence[submission.id]?.map((item, i) => <a key={i} className="ml-3 text-sm text-retail underline" href={item.url} target="_blank" rel="noreferrer"><ExternalLink className="mr-1 inline h-3 w-3"/>Evidence {i + 1}</a>)}
        </div>)}
        {["SUBMITTED", "UNDER_REVIEW"].includes(deliverable.status) && <div className="space-y-2 border-t pt-3"><textarea className="w-full rounded border bg-background p-2 text-sm" rows={2} placeholder="Review rationale (required for revision, rejection or dispute)" value={reviewReasons[deliverable.id] || ""} onChange={(e) => setReviewReasons((s) => ({ ...s, [deliverable.id]: e.target.value }))}/><div className="flex flex-wrap gap-2">{(["APPROVED", "REVISION_REQUIRED", "REJECTED", "DISPUTED"] as const).map((decision) => <Button key={decision} size="sm" variant={decision === "APPROVED" ? "default" : "outline"} disabled={!!busy || (decision !== "APPROVED" && (reviewReasons[deliverable.id] || "").trim().length < 5)} onClick={() => void review(deliverable, decision)}>{decision.replaceAll("_", " ")}</Button>)}</div></div>}
        {({ APPROVED: ["SCHEDULED", "DELIVERED"], SCHEDULED: ["PUBLISHED", "DELIVERED"], PUBLISHED: ["VERIFIED"], DELIVERED: ["VERIFIED"], VERIFIED: ["COMPLETED"] } as Record<string, string[]>)[deliverable.status]?.map((next) => <Button key={next} size="sm" variant="outline" disabled={!!busy} onClick={() => void transition(deliverable, next as "SCHEDULED" | "PUBLISHED" | "DELIVERED" | "VERIFIED" | "COMPLETED")}>{next === "VERIFIED" ? "Verify publication" : next === "COMPLETED" ? "Complete" : next.replaceAll("_", " ")}</Button>)}
      </CardContent></Card>)}
    {!deliverables.length && <p className="py-5 text-center text-sm text-muted-foreground">No deliverables assigned yet.</p>}
    <MetricReview engagementId={engagementId}/>
    <EngagementOperations engagementId={engagementId}/>
  </div>
}
