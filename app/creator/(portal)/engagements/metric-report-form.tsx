"use client"

import { useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"

type Kpi = { id: string; metric_name: string; definition: { period?: string; unit?: string; verificationRequired?: boolean } | null }
type Report = { id: string; engagement_id: string; period_start: string; period_end: string; target_value: number | null; actual_value: number | null; verification_status: string; creator_engagement_kpis: { metric_name: string } | { metric_name: string }[] | null }

export function MetricReportForm({ engagementId, kpis, reports, onSaved }: { engagementId: string; kpis: Kpi[]; reports: Report[]; onSaved: () => void }) {
  const today = new Date().toISOString().slice(0, 10)
  const [kpiId, setKpiId] = useState("")
  const [periodStart, setPeriodStart] = useState(today)
  const [periodEnd, setPeriodEnd] = useState(today)
  const [actualValue, setActualValue] = useState("")
  const [evidenceUrl, setEvidenceUrl] = useState("")
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")
  const ownReports = reports.filter((report) => report.engagement_id === engagementId)

  async function submit() {
    setBusy(true); setError(""); setMessage("")
    try {
      const response = await fetch("/api/creator/engagements/metrics", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ engagementId, kpiId, periodStart, periodEnd, actualValue: actualValue === "" ? null : Number(actualValue), evidence: evidenceUrl ? [{ label: "Supporting evidence", url: evidenceUrl }] : [] }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Could not submit metric report")
      setMessage("Metric report submitted as self-reported. MartPoint will verify or dispute it separately.")
      setActualValue(""); setEvidenceUrl(""); onSaved()
    } catch (e) { setError(e instanceof Error ? e.message : "Could not submit metric report") }
    finally { setBusy(false) }
  }

  return <Card><CardHeader><CardTitle className="text-base">KPI reporting</CardTitle><p className="text-xs text-muted-foreground">Submit actual results and supporting links. Your report is labelled self-reported until a reviewer verifies it.</p></CardHeader><CardContent className="space-y-3">
    {ownReports.map((report) => { const kpi = Array.isArray(report.creator_engagement_kpis) ? report.creator_engagement_kpis[0] : report.creator_engagement_kpis; return <div key={report.id} className="rounded-md border p-3 text-sm"><p className="font-medium">{kpi?.metric_name || "KPI"} · {report.period_start}–{report.period_end}</p><p className="text-muted-foreground">Target {report.target_value ?? "not set"} · actual {report.actual_value ?? "not reported"} · {report.verification_status.toLowerCase().replaceAll("_", " ")}</p></div> })}
    {kpis.length ? <div className="grid gap-2 sm:grid-cols-2"><label className="text-sm">Metric<select className="mt-1 w-full rounded border bg-background p-2" value={kpiId} onChange={(e) => setKpiId(e.target.value)}><option value="">Choose KPI</option>{kpis.map((kpi) => <option key={kpi.id} value={kpi.id}>{kpi.metric_name}{kpi.definition?.unit ? ` (${kpi.definition.unit})` : ""}</option>)}</select></label><label className="text-sm">Actual value<input className="mt-1 w-full rounded border bg-background p-2" type="number" min={0} step="any" value={actualValue} onChange={(e) => setActualValue(e.target.value)}/></label><label className="text-sm">Period start<input className="mt-1 w-full rounded border bg-background p-2" type="date" value={periodStart} onChange={(e) => setPeriodStart(e.target.value)}/></label><label className="text-sm">Period end<input className="mt-1 w-full rounded border bg-background p-2" type="date" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)}/></label><label className="text-sm sm:col-span-2">Evidence URL {kpis.find((item) => item.id === kpiId)?.definition?.verificationRequired ? "(required, HTTPS)" : "(HTTPS)"}<input className="mt-1 w-full rounded border bg-background p-2" type="url" placeholder="https://…" value={evidenceUrl} onChange={(e) => setEvidenceUrl(e.target.value)}/></label><div><Button size="sm" disabled={busy || !kpiId || !periodStart || !periodEnd || (!!kpis.find((item) => item.id === kpiId)?.definition?.verificationRequired && !evidenceUrl) || (actualValue !== "" && (!Number.isFinite(Number(actualValue)) || Number(actualValue) < 0))} onClick={() => void submit()}>{busy ? "Submitting…" : "Submit KPI report"}</Button></div></div> : <p className="text-sm text-muted-foreground">No KPI definitions are currently available for reporting.</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}{message && <p role="status" className="text-xs text-muted-foreground">{message}</p>}
  </CardContent></Card>
}
