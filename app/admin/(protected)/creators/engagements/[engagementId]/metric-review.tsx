"use client"

import { useCallback, useEffect, useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"

type MetricReport = { id: string; period_start: string; period_end: string; target_value: number | null; actual_value: number | null; verification_status: string; evidence: unknown; creator_engagement_kpis: { metric_name: string } | { metric_name: string }[] | null }

export function MetricReview({ engagementId }: { engagementId: string }) {
  const [reports, setReports] = useState<MetricReport[]>([])
  const [error, setError] = useState("")
  const [busy, setBusy] = useState("")
  const load = useCallback(async () => {
    const response = await fetch(`/api/admin/creators/engagements/${engagementId}/metrics`, { cache: "no-store" })
    const data = await response.json()
    if (!response.ok) throw new Error(data.error || "Could not load metric reports")
    setReports(data.reports || [])
  }, [engagementId])
  useEffect(() => { void Promise.resolve().then(load).catch((e) => setError(e.message)) }, [load])

  async function review(report: MetricReport, decision: "VERIFIED" | "DISPUTED") {
    const reason = window.prompt(`Rationale for marking this metric ${decision.toLowerCase()}:`)
    if (!reason || reason.trim().length < 5) return
    setBusy(report.id); setError("")
    try {
      const response = await fetch(`/api/admin/creators/engagements/metrics/${report.id}/review`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision, reason }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Could not review metric")
      await load()
    } catch (e) { setError(e instanceof Error ? e.message : "Could not review metric") }
    finally { setBusy("") }
  }

  return <Card><CardHeader><CardTitle className="text-base">KPI report verification</CardTitle><p className="text-xs text-muted-foreground">Self-reported and verified values remain distinct. Review evidence before changing a report status.</p></CardHeader><CardContent className="space-y-2">{reports.map((report) => { const metric = Array.isArray(report.creator_engagement_kpis) ? report.creator_engagement_kpis[0] : report.creator_engagement_kpis; const evidence = report.evidence && typeof report.evidence === "object" && "items" in report.evidence ? (report.evidence as { items?: { label: string; url: string }[] }).items || [] : Array.isArray(report.evidence) ? report.evidence as { label: string; url: string }[] : []; return <div className="flex flex-wrap items-center justify-between gap-2 rounded border p-3 text-sm" key={report.id}><div><p className="font-medium">{metric?.metric_name || "KPI"} · {report.period_start}–{report.period_end}</p><p className="text-muted-foreground">Target {report.target_value ?? "not set"} · actual {report.actual_value ?? "not reported"} · {report.verification_status.toLowerCase().replaceAll("_", " ")}</p>{evidence.map((item, index) => <a className="mr-3 text-retail underline" key={index} href={item.url} target="_blank" rel="noreferrer">{item.label || `Evidence ${index + 1}`}</a>)}</div>{report.verification_status === "SELF_REPORTED" && <div className="flex gap-2"><Button size="sm" disabled={!!busy} onClick={() => void review(report, "VERIFIED")}>Verify</Button><Button size="sm" variant="outline" disabled={!!busy} onClick={() => void review(report, "DISPUTED")}>Dispute</Button></div>}</div> })}{!reports.length && <p className="text-sm text-muted-foreground">No KPI reports have been submitted.</p>}{error && <p role="alert" className="text-sm text-destructive">{error}</p>}</CardContent></Card>
}
