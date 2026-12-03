"use client"

import { useEffect, useMemo, useState, type FormEvent } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { SearchableSelect } from "@/components/ui/searchable-select"
import { Loader2, ChevronLeft, ChevronRight, Video, Calendar, Clock, FileText, Users, Building2, Plus, X } from "lucide-react"
import { isValidTimeZone, ymdInTz } from "@/lib/scheduling"

interface CalendarMeeting {
  id: string
  source: "lead" | "partner" | "business"
  leadId: string
  businessId?: string
  customerToken: string
  title: string
  scheduledAt: string
  durationMinutes: number
  timezone: string
  meetingLink: string | null
  provider: string | null
  status: "PENDING" | "SCHEDULED" | "COMPLETED" | "CANCELLED" | "NO_SHOW"
  notes: string | null
  summary: string | null
  actionItems: string[] | null
  transcriptUrl: string | null
  recordingUrl: string | null
  notesProvider: string | null
  leadFullName: string
  leadBusinessName: string
  leadEmail: string
  leadPhone: string
}

interface BusinessOption {
  id: string
  businessName: string
  primaryContactName: string
  primaryEmail: string
}

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

function formatMonthYear(d: Date) {
  return d.toLocaleDateString("en-GB", { month: "long", year: "numeric" })
}

const VIEWER_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone

/** Calendar cell key — the cell is a local midnight Date, so read its own calendar day. */
function dateKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

/** Meeting key — the day the meeting falls on *in its own timezone*, matching the
 *  time shown beside it. Never UTC-truncate: that shifts late-evening meetings a day. */
function meetingDateKey(scheduledAt: string, tz?: string) {
  return ymdInTz(new Date(scheduledAt), tz && isValidTimeZone(tz) ? tz : VIEWER_TZ)
}

function defaultMeetingDateTime() {
  const local = new Date(Date.now() + 60 * 60 * 1000)
  local.setMinutes(Math.ceil(local.getMinutes() / 15) * 15, 0, 0)
  local.setMinutes(local.getMinutes() - local.getTimezoneOffset())
  return local.toISOString().slice(0, 16)
}

export default function AdminCalendarPage() {
  const [today] = useState(() => new Date())
  const [viewDate, setViewDate] = useState(new Date(today.getFullYear(), today.getMonth(), 1))
  const [meetings, setMeetings] = useState<CalendarMeeting[]>([])
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState<Date | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const [scheduleOpen, setScheduleOpen] = useState(false)
  const [businesses, setBusinesses] = useState<BusinessOption[]>([])
  const [businessesLoading, setBusinessesLoading] = useState(false)
  const [savingMeeting, setSavingMeeting] = useState(false)
  const [scheduleError, setScheduleError] = useState("")
  const [scheduleMessage, setScheduleMessage] = useState("")
  const [scheduleForm, setScheduleForm] = useState({
    businessId: "",
    title: "Business meeting",
    scheduledAt: defaultMeetingDateTime(),
    durationMinutes: 30,
    timezone: isValidTimeZone(VIEWER_TZ) ? VIEWER_TZ : "Africa/Lagos",
    meetingLink: "",
    provider: "",
    notes: "",
  })

  useEffect(() => {
    const start = new Date(viewDate.getFullYear(), viewDate.getMonth(), 1)
    const end = new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 0, 23, 59, 59)
    // Meetings are bucketed by their own timezone, so widen the absolute window by a
    // day on each side to keep events near the month edges.
    const pad = (d: Date, days: number) => new Date(d.getTime() + days * 86_400_000)
    fetch(`/api/admin/calendar?from=${pad(start, -1).toISOString()}&to=${pad(end, 1).toISOString()}`)
      .then((res) => res.json())
      .then((data) => {
        setMeetings(data.meetings || [])
      })
      .catch(() => setMeetings([]))
      .finally(() => setLoading(false))
  }, [viewDate, refreshKey])

  const openSchedule = () => {
    setScheduleError("")
    setScheduleMessage("")
    setScheduleForm((form) => ({ ...form, scheduledAt: defaultMeetingDateTime() }))
    setScheduleOpen(true)
    if (!businesses.length && !businessesLoading) {
      setBusinessesLoading(true)
      fetch("/api/admin/businesses", { cache: "no-store" })
        .then(async (res) => {
          const data = await res.json()
          if (!res.ok) throw new Error(data.error || "Could not load businesses")
          setBusinesses((data.businesses || []) as BusinessOption[])
        })
        .catch((error) => setScheduleError(error instanceof Error ? error.message : "Could not load businesses"))
        .finally(() => setBusinessesLoading(false))
    }
  }

  const scheduleBusinessMeeting = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSavingMeeting(true)
    setScheduleError("")
    setScheduleMessage("")
    const business = businesses.find((item) => item.id === scheduleForm.businessId)
    if (!business) {
      setScheduleError("Select a business first")
      setSavingMeeting(false)
      return
    }
    try {
      const response = await fetch(`/api/admin/businesses/${business.id}/meetings`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: scheduleForm.title,
          scheduledAt: new Date(scheduleForm.scheduledAt).toISOString(),
          durationMinutes: scheduleForm.durationMinutes,
          timezone: scheduleForm.timezone,
          meetingLink: scheduleForm.meetingLink,
          provider: scheduleForm.provider,
          notes: scheduleForm.notes,
        }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Could not schedule meeting")
      setRefreshKey((key) => key + 1)
      setScheduleMessage(data.emailSent
        ? `Meeting scheduled and emailed to ${business.primaryContactName || business.businessName}.`
        : `Meeting scheduled for ${business.businessName}; the contact email could not be sent.`)
      setScheduleForm((form) => ({ ...form, businessId: "", notes: "", meetingLink: "" }))
    } catch (error) {
      setScheduleError(error instanceof Error ? error.message : "Could not schedule meeting")
    } finally {
      setSavingMeeting(false)
    }
  }

  const calendarGrid = useMemo(() => {
    const year = viewDate.getFullYear()
    const month = viewDate.getMonth()
    const daysInMonth = new Date(year, month + 1, 0).getDate()
    const firstDay = new Date(year, month, 1).getDay()
    const startOffset = (firstDay + 6) % 7
    const days: { date: Date; current: boolean }[] = []
    for (let i = 0; i < startOffset; i++) {
      const d = new Date(year, month, 1 - startOffset + i)
      days.push({ date: d, current: false })
    }
    for (let i = 1; i <= daysInMonth; i++) {
      days.push({ date: new Date(year, month, i), current: true })
    }
    const remainder = (7 - (days.length % 7)) % 7
    for (let i = 1; i <= remainder; i++) {
      days.push({ date: new Date(year, month + 1, i), current: false })
    }
    return days
  }, [viewDate])

  const meetingsByDate = useMemo(() => {
    const map = new Map<string, CalendarMeeting[]>()
    for (const m of meetings) {
      const key = meetingDateKey(m.scheduledAt, m.timezone)
      if (!map.has(key)) map.set(key, [])
      map.get(key)?.push(m)
    }
    return map
  }, [meetings])

  const selectedMeetings = selected ? meetingsByDate.get(dateKey(selected)) || [] : []

  const nextMonth = () => {
    setLoading(true)
    setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 1))
  }
  const prevMonth = () => {
    setLoading(true)
    setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() - 1, 1))
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Calendar className="w-5 h-5" />
            Meeting Calendar
          </h2>
          <p className="text-muted-foreground">Track lead demos, business meetings and partner meetings.</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Button size="sm" onClick={openSchedule}><Plus className="mr-1.5 h-4 w-4" /> Schedule business meeting</Button>
          <Button variant="outline" size="sm" onClick={prevMonth}>
            <ChevronLeft className="w-4 h-4" />
          </Button>
          <span className="text-sm font-semibold min-w-[140px] text-center">{formatMonthYear(viewDate)}</span>
          <Button variant="outline" size="sm" onClick={nextMonth}>
            <ChevronRight className="w-4 h-4" />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardContent className="p-4">
            {loading ? (
              <div className="flex items-center justify-center py-20">
                <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
              </div>
            ) : (
              <div className="grid grid-cols-7 gap-1">
                {DAY_NAMES.map((d) => (
                  <div key={d} className="text-center text-xs font-semibold text-muted-foreground py-2">
                    {d}
                  </div>
                ))}
                {calendarGrid.map(({ date, current }, idx) => {
                  const key = dateKey(date)
                  const dayMeetings = meetingsByDate.get(key) || []
                  const isSelected = selected ? dateKey(selected) === key : false
                  return (
                    <button
                      key={idx}
                      onClick={() => setSelected(date)}
                      className={`min-h-[80px] rounded-lg border p-2 text-left transition-colors ${
                        current ? "bg-background" : "bg-muted/40 text-muted-foreground"
                      } ${isSelected ? "border-retail ring-1 ring-retail" : "border-border hover:border-retail/40"}`}
                    >
                      <span className="text-sm font-medium">{date.getDate()}</span>
                      {dayMeetings.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {dayMeetings.map((m) => (
                            <span
                              key={m.id}
                              className={`block w-2 h-2 rounded-full ${m.source === "partner" ? "bg-amber-500" : "bg-retail"}`}
                              title={`${m.source === "partner" ? "Partner meeting" : m.leadFullName} — ${m.title}`}
                            />
                          ))}
                        </div>
                      )}
                    </button>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">
              {selected ? selected.toLocaleDateString("en-GB", { dateStyle: "long" }) : "Select a day"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {selectedMeetings.length === 0 ? (
              <p className="text-sm text-muted-foreground py-6 text-center">No meetings on this day.</p>
            ) : (
              selectedMeetings.map((m) => (
                <div key={m.id} className="rounded-lg border border-border p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-medium text-sm">{m.title}</p>
                    <div className="flex items-center gap-1 shrink-0">
                      {m.source !== "lead" && (
                        <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 font-medium flex items-center gap-1">
                          {m.source === "partner" ? <Users className="w-3 h-3" /> : <Building2 className="w-3 h-3" />}
                          {m.source === "partner" ? "Partner" : "Business"}
                        </span>
                      )}
                      <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-muted font-medium">
                        {m.status}
                      </span>
                    </div>
                  </div>
                  {m.source === "partner" ? (
                    <a
                      href={`/admin/partners/applications/${m.leadId}`}
                      className="block text-xs text-muted-foreground hover:text-retail hover:underline w-fit"
                    >
                      {m.leadFullName}
                      {m.leadBusinessName ? ` · ${m.leadBusinessName}` : ""}
                    </a>
                  ) : m.source === "business" ? (
                    <a href={`/admin/businesses/${m.businessId || m.leadId}`} className="block text-xs text-muted-foreground hover:text-retail hover:underline w-fit">
                      {m.leadFullName} · {m.leadBusinessName}
                    </a>
                  ) : (
                    <p className="text-xs text-muted-foreground">{m.leadFullName} · {m.leadBusinessName}</p>
                  )}
                  <div className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Clock className="w-3 h-3" />
                    {new Date(m.scheduledAt).toLocaleTimeString("en-GB", { timeStyle: "short", timeZone: m.timezone })}
                    <span className="ml-1">({m.durationMinutes}m)</span>
                    {m.timezone && m.timezone !== VIEWER_TZ && <span className="ml-1">· {m.timezone}</span>}
                  </div>
                  {m.meetingLink ? (
                    <a
                      href={m.meetingLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-retail hover:underline"
                    >
                      <Video className="w-3 h-3" />
                      {m.provider || "Join"}
                    </a>
                  ) : null}
                  {(m.summary || m.actionItems?.length || m.transcriptUrl || m.recordingUrl) && (
                    <div className="rounded-md bg-muted/40 p-2 space-y-1.5">
                      <p className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground flex items-center gap-1">
                        <FileText className="w-3 h-3" />
                        Notes{m.notesProvider && m.notesProvider !== "manual" ? ` · ${m.notesProvider}` : ""}
                      </p>
                      {m.summary && <p className="text-xs whitespace-pre-wrap">{m.summary}</p>}
                      {m.actionItems && m.actionItems.length > 0 && (
                        <ul className="text-xs list-disc pl-4 space-y-0.5">
                          {m.actionItems.map((a, i) => (
                            <li key={i}>{a}</li>
                          ))}
                        </ul>
                      )}
                      <div className="flex items-center gap-3 text-xs">
                        {m.transcriptUrl && (
                          <a href={m.transcriptUrl} target="_blank" rel="noopener noreferrer" className="text-retail hover:underline">
                            Transcript
                          </a>
                        )}
                        {m.recordingUrl && (
                          <a href={m.recordingUrl} target="_blank" rel="noopener noreferrer" className="text-retail hover:underline">
                            Recording
                          </a>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {scheduleOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !savingMeeting) setScheduleOpen(false)
        }}>
          <Card className="w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-xl" role="dialog" aria-modal="true" aria-labelledby="schedule-business-meeting-title">
            <CardHeader className="flex flex-row items-center justify-between gap-4">
              <div>
                <CardTitle id="schedule-business-meeting-title">Schedule a business meeting</CardTitle>
                <p className="mt-1 text-sm text-muted-foreground">The meeting will appear on this calendar and the business record.</p>
              </div>
              <Button type="button" variant="ghost" size="icon" aria-label="Close" onClick={() => setScheduleOpen(false)} disabled={savingMeeting}><X className="h-4 w-4" /></Button>
            </CardHeader>
            <CardContent>
              {scheduleError && <p className="mb-4 rounded-md bg-destructive/10 p-3 text-sm text-destructive">{scheduleError}</p>}
              {scheduleMessage && <p className="mb-4 rounded-md bg-emerald-50 p-3 text-sm text-emerald-800">{scheduleMessage}</p>}
              <form className="space-y-4" onSubmit={scheduleBusinessMeeting}>
                <label className="block space-y-1.5 text-sm font-medium">
                  Business
                  <SearchableSelect aria-label="Business" className="h-10 rounded-md border border-input bg-background px-3 text-sm" required value={scheduleForm.businessId} onChange={(event) => setScheduleForm((form) => ({ ...form, businessId: event.target.value }))}>
                    <option value="">{businessesLoading ? "Loading businesses…" : "Select a business"}</option>
                    {businesses.map((business) => <option key={business.id} value={business.id}>{business.businessName} · {business.primaryContactName}</option>)}
                  </SearchableSelect>
                </label>
                <label className="block space-y-1.5 text-sm font-medium">
                  Meeting title
                  <input required maxLength={200} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={scheduleForm.title} onChange={(event) => setScheduleForm((form) => ({ ...form, title: event.target.value }))} />
                </label>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block space-y-1.5 text-sm font-medium">
                    Date and time
                    <input required type="datetime-local" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={scheduleForm.scheduledAt} onChange={(event) => setScheduleForm((form) => ({ ...form, scheduledAt: event.target.value }))} />
                  </label>
                  <label className="block space-y-1.5 text-sm font-medium">
                    Duration
                    <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={scheduleForm.durationMinutes} onChange={(event) => setScheduleForm((form) => ({ ...form, durationMinutes: Number(event.target.value) }))}>
                      {[15, 30, 45, 60, 90, 120].map((minutes) => <option key={minutes} value={minutes}>{minutes} minutes</option>)}
                    </select>
                  </label>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block space-y-1.5 text-sm font-medium">
                    Time zone
                    <input required className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={scheduleForm.timezone} onChange={(event) => setScheduleForm((form) => ({ ...form, timezone: event.target.value }))} />
                  </label>
                  <label className="block space-y-1.5 text-sm font-medium">
                    Meeting provider
                    <input maxLength={100} placeholder="e.g. Google Meet or On-site" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={scheduleForm.provider} onChange={(event) => setScheduleForm((form) => ({ ...form, provider: event.target.value }))} />
                  </label>
                </div>
                <label className="block space-y-1.5 text-sm font-medium">
                  Meeting link
                  <input type="url" maxLength={2000} placeholder="Optional https:// link" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={scheduleForm.meetingLink} onChange={(event) => setScheduleForm((form) => ({ ...form, meetingLink: event.target.value }))} />
                </label>
                <label className="block space-y-1.5 text-sm font-medium">
                  Notes for the business contact
                  <textarea maxLength={5000} rows={3} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={scheduleForm.notes} onChange={(event) => setScheduleForm((form) => ({ ...form, notes: event.target.value }))} />
                </label>
                <p className="text-xs text-muted-foreground">A meeting notice is emailed to the business contact after scheduling.</p>
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setScheduleOpen(false)} disabled={savingMeeting}>Close</Button>
                  <Button type="submit" disabled={savingMeeting || businessesLoading || businesses.length === 0}>
                    {savingMeeting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Calendar className="mr-2 h-4 w-4" />}
                    Schedule meeting
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}
