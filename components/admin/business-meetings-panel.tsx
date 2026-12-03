"use client"

import { useEffect, useState, type FormEvent } from "react"
import { CalendarDays, Check, Loader2, Plus, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

interface BusinessMeeting {
  id: string
  title: string
  scheduled_at: string
  duration_minutes: number
  timezone: string
  meeting_link: string | null
  provider: string | null
  status: "SCHEDULED" | "COMPLETED" | "CANCELLED" | "NO_SHOW"
  notes: string | null
  email_sent: boolean
}

function localDateTimeAfterOneHour() {
  const date = new Date(Date.now() + 60 * 60 * 1000)
  date.setMinutes(Math.ceil(date.getMinutes() / 15) * 15, 0, 0)
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset())
  return date.toISOString().slice(0, 16)
}

export function BusinessMeetingsPanel({ businessId }: { businessId: string }) {
  const [meetings, setMeetings] = useState<BusinessMeeting[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")
  const [showForm, setShowForm] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)
  const [form, setForm] = useState({
    title: "Business meeting",
    scheduledAt: localDateTimeAfterOneHour(),
    durationMinutes: 30,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Africa/Lagos",
    provider: "",
    meetingLink: "",
    notes: "",
  })

  useEffect(() => {
    const controller = new AbortController()
    fetch(`/api/admin/businesses/${businessId}/meetings`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || "Could not load meetings")
        setMeetings((data.meetings || []) as BusinessMeeting[])
      })
      .catch((cause) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load meetings")
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [businessId, refreshKey])

  const schedule = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSaving(true)
    setError("")
    setMessage("")
    try {
      const response = await fetch(`/api/admin/businesses/${businessId}/meetings`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, scheduledAt: new Date(form.scheduledAt).toISOString() }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Could not schedule meeting")
      setMessage(data.emailSent ? "Meeting scheduled and notice emailed to the business contact." : "Meeting scheduled. The business contact email could not be sent.")
      setShowForm(false)
      setForm((current) => ({ ...current, scheduledAt: localDateTimeAfterOneHour(), notes: "", meetingLink: "" }))
      setLoading(true)
      setRefreshKey((key) => key + 1)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not schedule meeting")
    } finally {
      setSaving(false)
    }
  }

  const setStatus = async (meetingId: string, status: "COMPLETED" | "CANCELLED") => {
    setUpdatingId(meetingId)
    setError("")
    setMessage("")
    try {
      const response = await fetch(`/api/admin/businesses/${businessId}/meetings?meetingId=${encodeURIComponent(meetingId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Could not update meeting")
      setLoading(true)
      setRefreshKey((key) => key + 1)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update meeting")
    } finally {
      setUpdatingId(null)
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-sm font-medium"><CalendarDays className="h-4 w-4" /> Business meetings</CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">Meetings are shared with the Admin calendar and stored on this business record.</p>
          </div>
          <Button size="sm" onClick={() => { setError(""); setMessage(""); setShowForm((open) => !open) }}>
            {showForm ? <X className="mr-1.5 h-3.5 w-3.5" /> : <Plus className="mr-1.5 h-3.5 w-3.5" />}
            {showForm ? "Close" : "Schedule meeting"}
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {error && <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
          {message && <p className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}
          {showForm && (
            <form onSubmit={schedule} className="space-y-4 rounded-lg border p-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="space-y-1.5 text-sm font-medium">Meeting title
                  <input required maxLength={200} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-normal" value={form.title} onChange={(e) => setForm((current) => ({ ...current, title: e.target.value }))} />
                </label>
                <label className="space-y-1.5 text-sm font-medium">Date and time
                  <input required type="datetime-local" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-normal" value={form.scheduledAt} onChange={(e) => setForm((current) => ({ ...current, scheduledAt: e.target.value }))} />
                </label>
                <label className="space-y-1.5 text-sm font-medium">Duration (minutes)
                  <input required type="number" min={10} max={240} step={5} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-normal" value={form.durationMinutes} onChange={(e) => setForm((current) => ({ ...current, durationMinutes: Number(e.target.value) }))} />
                </label>
                <label className="space-y-1.5 text-sm font-medium">Time zone
                  <input required className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-normal" value={form.timezone} onChange={(e) => setForm((current) => ({ ...current, timezone: e.target.value }))} />
                </label>
                <label className="space-y-1.5 text-sm font-medium">Provider or location
                  <input maxLength={100} placeholder="Google Meet, phone, on-site…" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-normal" value={form.provider} onChange={(e) => setForm((current) => ({ ...current, provider: e.target.value }))} />
                </label>
                <label className="space-y-1.5 text-sm font-medium">Meeting link
                  <input type="url" maxLength={2000} placeholder="Optional https:// link" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-normal" value={form.meetingLink} onChange={(e) => setForm((current) => ({ ...current, meetingLink: e.target.value }))} />
                </label>
              </div>
              <label className="block space-y-1.5 text-sm font-medium">Notes for the business contact
                <textarea maxLength={5000} rows={3} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm font-normal" value={form.notes} onChange={(e) => setForm((current) => ({ ...current, notes: e.target.value }))} />
              </label>
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-muted-foreground">The business contact receives an email notice when you schedule.</p>
                <Button type="submit" disabled={saving}>{saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CalendarDays className="mr-2 h-4 w-4" />}Schedule</Button>
              </div>
            </form>
          )}

          {loading ? <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
            : meetings.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">No meetings have been scheduled for this business.</p>
              : <div className="space-y-3">
                {meetings.map((meeting) => (
                  <div key={meeting.id} className="rounded-lg border p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-medium">{meeting.title}</p>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {new Date(meeting.scheduled_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: meeting.timezone })} · {meeting.duration_minutes} min · {meeting.timezone}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">{meeting.status.replaceAll("_", " ")} · {meeting.email_sent ? "Notice emailed" : "Email not confirmed"}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        {meeting.meeting_link && <a className="text-sm text-retail hover:underline" href={meeting.meeting_link} target="_blank" rel="noreferrer">Open meeting link</a>}
                        {meeting.status === "SCHEDULED" && <>
                          <Button size="sm" variant="outline" disabled={updatingId === meeting.id} onClick={() => void setStatus(meeting.id, "COMPLETED")}><Check className="mr-1 h-3.5 w-3.5" />Complete</Button>
                          <Button size="sm" variant="outline" disabled={updatingId === meeting.id} onClick={() => void setStatus(meeting.id, "CANCELLED")}>Cancel</Button>
                        </>}
                      </div>
                    </div>
                    {meeting.notes && <p className="mt-3 whitespace-pre-wrap border-t pt-3 text-sm text-muted-foreground">{meeting.notes}</p>}
                  </div>
                ))}
              </div>}
        </CardContent>
      </Card>
    </div>
  )
}
