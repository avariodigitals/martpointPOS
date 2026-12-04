"use client"

import { useState } from "react"
import { Loader2 } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"

type Deliverable = { id: string; title: string; brief: string; deliverable_type: string; platforms: string[]; original_asset_quantity: number; publication_quantity: number; submission_due_at: string | null; publication_due_at: string | null; acceptance_criteria: string[]; revision_limit: number; status: string; status_reason: string | null; creator_engagement_submissions: { revision: number; original_asset_urls: string[]; publication_urls: string[]; creator_notes: string | null; submitted_at: string }[] }

export function DeliverableCard({ deliverable, onSubmitted }: { deliverable: Deliverable; onSubmitted: () => void }) {
  const [assetUrls, setAssetUrls] = useState("")
  const [publicationUrls, setPublicationUrls] = useState("")
  const [notes, setNotes] = useState("")
  const [files, setFiles] = useState<FileList | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const submissions = deliverable.creator_engagement_submissions || []
  const canSubmit = ["ASSIGNED", "REVISION_REQUIRED"].includes(deliverable.status)
  async function submit() {
    setBusy(true); setError("")
    try {
      const form = new FormData()
      form.set("originalAssetUrls", JSON.stringify(assetUrls.split(/\n|,/).map((v) => v.trim()).filter(Boolean)))
      form.set("publicationUrls", JSON.stringify(publicationUrls.split(/\n|,/).map((v) => v.trim()).filter(Boolean)))
      form.set("creatorNotes", notes)
      Array.from(files || []).forEach((file) => form.append("evidence", file))
      const response = await fetch(`/api/creator/engagements/deliverables/${deliverable.id}/submit`, { method: "POST", body: form })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Could not submit deliverable")
      setAssetUrls(""); setPublicationUrls(""); setNotes(""); setFiles(null)
      onSubmitted()
    } catch (e) { setError(e instanceof Error ? e.message : "Could not submit deliverable") }
    finally { setBusy(false) }
  }
  return <Card>
    <CardHeader><div className="flex flex-wrap justify-between gap-2"><CardTitle className="text-base">{deliverable.title}</CardTitle><span className="text-xs text-muted-foreground">{deliverable.status.replaceAll("_", " ")}</span></div><p className="text-xs text-muted-foreground">{deliverable.deliverable_type} · {deliverable.original_asset_quantity} original asset(s) · {deliverable.publication_quantity} placement(s) · {deliverable.platforms.join(", ")}</p></CardHeader>
    <CardContent className="space-y-3"><p className="whitespace-pre-wrap text-sm">{deliverable.brief}</p>
      {!!deliverable.acceptance_criteria?.length && <div><p className="text-xs font-semibold">Acceptance criteria</p><ul className="list-disc pl-5 text-xs text-muted-foreground">{deliverable.acceptance_criteria.map((item, index) => <li key={index}>{item}</li>)}</ul></div>}
      {deliverable.status_reason && <p className="rounded bg-amber-50 p-2 text-sm text-amber-900">Reviewer: {deliverable.status_reason}</p>}
      {!!submissions.length && <div className="space-y-2 border-t pt-3"><p className="text-xs font-semibold">Submission history</p>{submissions.map((submission) => <div key={submission.revision} className="text-xs text-muted-foreground">Revision {submission.revision} · {new Date(submission.submitted_at).toLocaleString("en-GB")} · {submission.original_asset_urls.length} original link(s), {submission.publication_urls.length} publication link(s)</div>)}</div>}
      {canSubmit && <div className="space-y-3 border-t pt-3">
        <label className="block text-sm">Original asset URL(s)<textarea className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm" rows={2} placeholder="One HTTPS link per original asset" value={assetUrls} onChange={(e) => setAssetUrls(e.target.value)}/></label>
        <label className="block text-sm">Publication URL(s)<textarea className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm" rows={2} placeholder="One HTTPS link per publication placement" value={publicationUrls} onChange={(e) => setPublicationUrls(e.target.value)}/></label>
        <label className="block text-sm">Supporting evidence files<input className="mt-1 block w-full text-sm" type="file" multiple accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(e) => setFiles(e.target.files)}/><span className="text-xs text-muted-foreground">PDF and image evidence, up to 5 MB per file.</span></label>
        <label className="block text-sm">Notes<textarea className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm" rows={2} maxLength={4000} value={notes} onChange={(e) => setNotes(e.target.value)}/></label>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button disabled={busy} onClick={() => void submit()}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}Submit for review</Button>
      </div>}
    </CardContent>
  </Card>
}
