"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import {
  Loader2, ArrowLeft, FileText, Download, Save, UserCheck, X, Check,
  AlertTriangle, ShieldCheck, RefreshCw, Send, CheckCircle, XCircle,
  Clock, AlertCircle, Pencil, CalendarDays, ClipboardCheck, Sparkles, FileSignature, type LucideIcon,
} from "lucide-react"
import { LocationFields } from "@/components/location-fields"
import { AgreementForm } from "./agreement-form"
import { InstrumentsPanel } from "./instruments-panel"
import { ApplicationAssessments } from "@/components/admin/partner-assessments/application-assessments"
import type { AssessmentGate } from "@/lib/partner-assessments"
import { enumLabel } from "@/lib/utils"

const TYPE_LABELS: Record<string, string> = {
  REFERRAL: "Referral Partner", CHANNEL: "Channel Partner", IMPLEMENTATION: "Implementation Partner",
  CHANNEL_IMPLEMENTATION: "Channel + Implementation", TECHNOLOGY: "Technology Partner", PAYMENT: "Payment Partner",
}

const AI_REC_LABEL: Record<string, string> = {
  STRONG_CANDIDATE: "Strong Candidate",
  REVIEW: "Needs Review",
  FURTHER_VERIFICATION: "Further Verification Required",
}

const COMPLIANCE_DOCUMENT_TYPES = [
  "Certificate of Incorporation",
  "Tax Clearance Certificate",
  "Identification Document",
  "Proof of Address",
  "Bank Account Confirmation",
  "Business Registration",
  "CAC Certificate",
  "Partner Agreement",
]

const STATUS_COLORS: Record<string, string> = {
  ACTIVE: "bg-green-100 text-green-800",
  APPROVED: "bg-green-100 text-green-800",
  REJECTED: "bg-red-50 text-red-700",
  COMPLIANCE_REQUIRED: "bg-amber-50 text-amber-700",
  MORE_INFORMATION_REQUIRED: "bg-amber-50 text-amber-700",
}

interface ComplianceDocRow {
  id: string
  document_type: string
  verification_status: string
  storage_path: string | null
  original_filename: string | null
  mime_type: string | null
  file_size: number | null
  required: boolean
  uploaded_at: string | null
  signedUrl: string | null
  latestToken: { hash: string; expiresAt: string; usedAt: string | null } | null
  notes: string | null
  submittedFields?: Record<string, string>
}

interface DocRow {
  id: string
  document_type: string
  storage_path: string
  original_filename: string
  mime_type: string
  file_size: number
  verification_status: string
  signedUrl: string | null
  uploaded_at: string
}

interface HistoryRow {
  previous_status: string | null
  new_status: string
  reason: string | null
  created_at: string
  changed_by_name: string | null
  event_type: string
}

interface AiReview {
  id: string
  status: string
  total_score: number | null
  recommendation: string | null
  score_completeness: number | null
  score_capability: number | null
  score_partner_type_fit: number | null
  score_market_reach: number | null
  score_communication: number | null
  score_trust_risk: number | null
  strengths: string[]
  concerns: string[]
  suggested_questions: string[]
  suggested_partner_type: string | null
  industry_fit_summary: string | null
  data_notes: string | null
  error_message: string | null
  created_at: string
}

interface AppDetail {
  id: string
  reference_number: string
  applicant_type: string
  requested_partner_type: string
  full_name: string
  business_name: string
  email: string
  phone: string
  whatsapp: string
  country: string
  state: string
  city: string
  business_address: string
  website: string
  linkedin: string
  social_profile: string
  registration_number: string
  year_established: string
  team_size: string
  estimated_customer_base: string
  industries_served: string[]
  geographic_coverage: string[]
  current_products_services: string
  reason_for_applying: string
  relevant_experience: string
  expected_monthly_opportunities: string | null
  additional_answers: Record<string, string>
  status: string
  submitted_at: string
  reviewed_at: string | null
  internal_notes: string
  risk_compliance_notes: string
  rejection_message_public: string
  information_request_message: string
  created_at: string
  reviewed_by_name?: string | null
}

type TabKey = "overview" | "timeline" | "meetings" | "questions" | "assessments" | "compliance" | "activation" | "actions"

const TABS: { key: TabKey; label: string; icon: LucideIcon }[] = [
  { key: "overview", label: "Overview", icon: FileText },
  { key: "timeline", label: "Timeline", icon: Clock },
  { key: "meetings", label: "Meetings", icon: CalendarDays },
  { key: "questions", label: "Questions", icon: FileText },
  { key: "assessments", label: "Assessments", icon: ClipboardCheck },
  { key: "compliance", label: "Compliance Docs", icon: ShieldCheck },
  { key: "activation", label: "Activation & Agreements", icon: FileSignature },
  { key: "actions", label: "Actions & Notes", icon: UserCheck },
]

/** Editable application fields shown in Overview edit mode. */
const EDITABLE_FIELDS: { key: string; label: string; textarea?: boolean }[] = [
  { key: "full_name", label: "Contact Name" },
  { key: "business_name", label: "Business Name" },
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone" },
  { key: "whatsapp", label: "WhatsApp" },
  { key: "country", label: "Country" },
  { key: "state", label: "State" },
  { key: "city", label: "City" },
  { key: "business_address", label: "Business Address" },
  { key: "website", label: "Website" },
  { key: "linkedin", label: "LinkedIn" },
  { key: "social_profile", label: "Social Profile" },
  { key: "registration_number", label: "Registration #" },
  { key: "year_established", label: "Year Established" },
  { key: "team_size", label: "Team Size" },
  { key: "estimated_customer_base", label: "Customer Base" },
  { key: "expected_monthly_opportunities", label: "Expected Opportunities" },
  { key: "current_products_services", label: "Current Products/Services", textarea: true },
  { key: "reason_for_applying", label: "Reason for Applying", textarea: true },
  { key: "relevant_experience", label: "Relevant Experience", textarea: true },
]

export function ApplicationDetail({ id }: { id: string }) {
  const [loading, setLoading] = useState(true)
  const [app, setApp] = useState<AppDetail | null>(null)
  const [docs, setDocs] = useState<DocRow[]>([])
  const [complianceDocs, setComplianceDocs] = useState<ComplianceDocRow[]>([])
  const [history, setHistory] = useState<HistoryRow[]>([])
  const [aiReviews, setAiReviews] = useState<AiReview[]>([])
  const [error, setError] = useState("")
  const [tab, setTab] = useState<TabKey>("overview")

  const [editMode, setEditMode] = useState(false)
  const [editForm, setEditForm] = useState<Record<string, string>>({})
  const [savingEdit, setSavingEdit] = useState(false)

  const [noteDraft, setNoteDraft] = useState("")
  const [savingNotes, setSavingNotes] = useState(false)
  const [meetingTitle, setMeetingTitle] = useState("Partner application discussion")
  const [meetingAt, setMeetingAt] = useState("")
  const [meetingDuration, setMeetingDuration] = useState(30)
  const [meetingLink, setMeetingLink] = useState("")
  const [meetingCreateMeet, setMeetingCreateMeet] = useState(true)
  const [meetingMessage, setMeetingMessage] = useState("")
  const [sendingMeeting, setSendingMeeting] = useState(false)
  const [questionRounds, setQuestionRounds] = useState<{ id: string; title: string; fields: { name: string; label: string }[]; responses: Record<string, unknown>; status: string; created_at: string; submitted_at: string | null }[]>([])
  const [meetingRows, setMeetingRows] = useState<{ id: string; title: string; scheduled_at: string; duration_minutes: number; meeting_link: string | null; status: string; email_sent: boolean; team_notified: boolean; meet_error: string | null; summary: string | null; action_items: string[] | null; transcript: string | null; transcript_url: string | null; recording_url: string | null; notes_provider: string | null; created_by_name: string | null; created_at: string }[]>([])
  const [meetingBusyId, setMeetingBusyId] = useState<string | null>(null)
  const [rescheduleId, setRescheduleId] = useState<string | null>(null)
  const [rescheduleAt, setRescheduleAt] = useState("")
  const [questionTitle, setQuestionTitle] = useState("Additional Questions")
  const [questionDraft, setQuestionDraft] = useState("")
  const [sendingQuestions, setSendingQuestions] = useState(false)

  const [actionStatus, setActionStatus] = useState("")
  const [reason, setReason] = useState("")

  const openPartnerDocument = async (documentId: string) => {
    const res = await fetch(`/api/admin/partners/applications/${id}/documents/${documentId}`, { cache: "no-store" })
    const data = await res.json().catch(() => ({}))
    if (res.ok && data.signedUrl) window.open(data.signedUrl, "_blank", "noopener,noreferrer")
    else setActionMsg(data.error || "Could not open document")
  }
  const [infoMessage, setInfoMessage] = useState("")
  const [rejectionPublic, setRejectionPublic] = useState("")
  const [acting, setActing] = useState(false)
  const [actionMsg, setActionMsg] = useState("")
  const [aiBusy, setAiBusy] = useState(false)
  // Returned when the approval gate blocks a status change; drives the override box.
  const [blockedGate, setBlockedGate] = useState<AssessmentGate | null>(null)
  const [assessmentOverride, setAssessmentOverride] = useState("")

  const [selectedDocTypes, setSelectedDocTypes] = useState<string[]>([])
  const [customDocType, setCustomDocType] = useState("")
  const [requestingDocs, setRequestingDocs] = useState(false)

  const [reviewDocId, setReviewDocId] = useState<string | null>(null)
  const [reviewStatus, setReviewStatus] = useState("VERIFIED")
  const [reviewNotes, setReviewNotes] = useState("")
  const [reviewing, setReviewing] = useState(false)

  const [activatePublic, setActivatePublic] = useState(false)
  const [activateEmail, setActivateEmail] = useState("")
  const [activatePhone, setActivatePhone] = useState("")
  const [activateWebsite, setActivateWebsite] = useState("")
  const [activateDisplay, setActivateDisplay] = useState("")
  const [activating, setActivating] = useState(false)
  const [referralReadiness, setReferralReadiness] = useState<{ ready: boolean; missing: string[] } | null>(null)

  // Recreated only when the application id changes, so the mount effect below
  // can depend on it without re-running on every render.
  // The React compiler flags stable state setters in this intentionally narrow
  // callback even though the callback is correctly scoped to the application.
  // eslint-disable-next-line react-hooks/preserve-manual-memoization
  const fetchDetail = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/admin/partners/applications/${id}`)
      const data = await res.json()
      if (data.application) {
        setApp({ ...data.application, reviewed_by_name: data.reviewedByName || null })
        setRejectionPublic(data.application.rejection_message_public || "")
        setInfoMessage(data.application.information_request_message || "")
        setActivateEmail(data.application.email || "")
        setActivatePhone(data.application.phone || "")
        setActivateWebsite(data.application.website || "")
        setActivateDisplay(data.application.business_name || data.application.full_name || "")
      } else {
        setError(data.error || "Failed to load")
      }
      setDocs(data.documents || [])
      setComplianceDocs(data.complianceDocuments || [])
      setSelectedDocTypes(data.requiredComplianceDocuments || [])
      setHistory(data.history || [])
      setAiReviews(data.aiReviews || [])
      const questionsRes = await fetch(`/api/admin/partners/applications/${id}/questions`)
      const questionsData = await questionsRes.json()
      setQuestionRounds(questionsData.rounds || [])
      const meetingsRes = await fetch(`/api/admin/partners/applications/${id}/meetings`)
      const meetingsData = await meetingsRes.json()
      setMeetingRows(meetingsData.meetings || [])
    } catch {
      setError("Failed to load application")
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchDetail()
  }, [fetchDetail])

  async function runAiReview() {
    setAiBusy(true)
    setActionMsg("")
    try {
      const res = await fetch(`/api/admin/partners/applications/${id}/ai-review`, { method: "POST" })
      const data = await res.json()
      setActionMsg(res.ok ? "AI assessment completed." : data.error || "AI review failed")
      if (res.ok) await fetchDetail()
    } finally {
      setAiBusy(false)
      setTimeout(() => setActionMsg(""), 5000)
    }
  }

  function startEdit() {
    if (!app) return
    const form: Record<string, string> = {}
    for (const f of EDITABLE_FIELDS) {
      const v = app[f.key as keyof AppDetail]
      form[f.key] = typeof v === "string" ? v : v == null ? "" : String(v)
    }
    setEditForm(form)
    setEditMode(true)
  }

  async function saveEdit() {
    setSavingEdit(true)
    setActionMsg("")
    try {
      const res = await fetch(`/api/admin/partners/applications/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editForm),
      })
      const data = await res.json()
      if (data.success) {
        setApp(data.application)
        setEditMode(false)
        setActionMsg("Application updated.")
      } else {
        setActionMsg(data.error || "Failed to save")
      }
    } finally {
      setSavingEdit(false)
      setTimeout(() => setActionMsg(""), 3000)
    }
  }

  async function saveNotes() {
    if (!noteDraft.trim()) { setActionMsg("Enter a note first."); return }
    setSavingNotes(true)
    try {
      const res = await fetch(`/api/admin/partners/applications/${id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventType: "NOTE_ADDED", note: noteDraft }),
      })
      const data = await res.json()
      if (data.success) {
        setNoteDraft("")
        setActionMsg("Note added to the timeline.")
        fetchDetail()
      }
      else setActionMsg(data.error || "Failed to save notes")
    } finally {
      setSavingNotes(false)
      setTimeout(() => setActionMsg(""), 2500)
    }
  }

  async function inviteToMeeting() {
    if (!meetingAt) { setActionMsg("Choose a meeting date and time."); return }
    setSendingMeeting(true)
    setActionMsg("")
    try {
      const res = await fetch(`/api/admin/partners/applications/${id}/meetings`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: meetingTitle, scheduledAt: new Date(meetingAt).toISOString(), durationMinutes: meetingDuration, meetingLink, message: meetingMessage, createMeet: meetingCreateMeet }),
      })
      const data = await res.json()
      if (!res.ok || !data.success) { setActionMsg(data.error || "Could not send meeting invitation."); return }
      if (data.meetError) {
        setActionMsg(`Invitation sent, but the Google Meet link could not be created (${data.meetError}).`)
      } else if (data.emailSent) {
        setActionMsg(data.meetingLink ? "Meeting invitation with a Google Meet link sent and added to the timeline." : "Meeting invitation sent and added to the timeline.")
      } else {
        setActionMsg("Meeting added to the timeline, but the invitation email could not be sent.")
      }
      if (data.teamNotified === false) setActionMsg((prev) => `${prev} Team notification could not be sent.`)
      setMeetingAt("")
      setMeetingMessage("")
      setMeetingLink("")
      fetchDetail()
    } finally {
      setSendingMeeting(false)
    }
  }

  async function cancelMeetingRow(meetingId: string) {
    if (!confirm("Cancel this meeting? The Google Calendar event will be removed and the applicant will be emailed.")) return
    setMeetingBusyId(meetingId)
    setActionMsg("")
    try {
      const res = await fetch(`/api/admin/partners/applications/${id}/meetings`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel", meetingId }),
      })
      const data = await res.json()
      if (!res.ok || !data.success) { setActionMsg(data.error || "Could not cancel the meeting."); return }
      setActionMsg(data.emailSent ? "Meeting cancelled and the applicant was notified." : "Meeting cancelled.")
      fetchDetail()
    } finally {
      setMeetingBusyId(null)
      setTimeout(() => setActionMsg(""), 3000)
    }
  }

  async function submitReschedule(meetingId: string) {
    if (!rescheduleAt) { setActionMsg("Pick a new date and time."); return }
    setMeetingBusyId(meetingId)
    setActionMsg("")
    try {
      const res = await fetch(`/api/admin/partners/applications/${id}/meetings`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reschedule", meetingId, scheduledAt: new Date(rescheduleAt).toISOString() }),
      })
      const data = await res.json()
      if (!res.ok || !data.success) { setActionMsg(data.error || "Could not reschedule the meeting."); return }
      setActionMsg(data.meetError ? `Meeting rescheduled, but the Meet link could not be regenerated (${data.meetError}).` : "Meeting rescheduled and the applicant was emailed an update.")
      setRescheduleId(null)
      setRescheduleAt("")
      fetchDetail()
    } finally {
      setMeetingBusyId(null)
      setTimeout(() => setActionMsg(""), 4000)
    }
  }

  async function sendQuestions() {
    const lines = questionDraft.split("\n").map((line) => line.trim()).filter(Boolean)
    if (!lines.length) { setActionMsg("Add at least one question."); return }
    setSendingQuestions(true); setActionMsg("")
    try {
      const fields = lines.map((label, index) => ({ name: `question_${Date.now()}_${index}`, label, type: "textarea", required: true }))
      const res = await fetch(`/api/admin/partners/applications/${id}/questions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: questionTitle, fields }) })
      const data = await res.json()
      if (!res.ok || !data.success) { setActionMsg(data.error || "Could not send questions."); return }
      setActionMsg(data.emailSent ? "Questions sent to the applicant and added to the timeline." : `Question link created but email delivery failed: ${data.url}`)
      setQuestionDraft(""); fetchDetail()
    } finally { setSendingQuestions(false) }
  }

  async function markQuestionsReviewed(roundId: string) {
    const res = await fetch(`/api/admin/partners/applications/${id}/questions`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ roundId }) })
    const data = await res.json()
    if (data.success) fetchDetail()
    else setActionMsg(data.error || "Could not mark responses reviewed")
  }

  async function performAction() {
    if (!actionStatus) { setActionMsg("Choose an action"); return }
    if (actionStatus === "REJECTED" && !reason) { setActionMsg("Internal reason required for rejection"); return }
    setActing(true)
    setActionMsg("")
    try {
      const body: Record<string, unknown> = { status: actionStatus, reason }
      if (actionStatus === "MORE_INFORMATION_REQUIRED") body.informationRequestMessage = infoMessage
      if (actionStatus === "REJECTED") body.rejectionMessagePublic = rejectionPublic
      if (assessmentOverride.trim()) body.assessmentOverride = assessmentOverride.trim()
      const res = await fetch(`/api/admin/partners/applications/${id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
      const data = await res.json()
      if (data.success) {
        setActionMsg(`Status updated to ${data.statusLabel}.`)
        setReason("")
        setAssessmentOverride("")
        setBlockedGate(null)
        fetchDetail()
      } else if (res.status === 409 && data.assessmentGate) {
        setBlockedGate(data.assessmentGate as AssessmentGate)
        setActionMsg(data.error || "Blocked by the assessment requirement")
      } else {
        setActionMsg(data.error || "Action failed")
      }
    } finally {
      setActing(false)
      setTimeout(() => setActionMsg(""), 3000)
    }
  }

  async function requestComplianceDocuments() {
    const documentTypes = [...selectedDocTypes]
    if (customDocType.trim()) documentTypes.push(customDocType.trim())
    if (documentTypes.length === 0) {
      setActionMsg("Select at least one compliance document type")
      return
    }
    setRequestingDocs(true)
    setActionMsg("")
    try {
      const res = await fetch(`/api/admin/partners/applications/${id}/compliance`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentTypes }),
      })
      const data = await res.json()
      if (data.success) {
        setActionMsg("Compliance documents requested — application moved to Compliance Required and upload links emailed.")
        setCustomDocType("")
        fetchDetail()
      } else {
        setActionMsg(data.error || "Failed to request documents")
      }
    } finally {
      setRequestingDocs(false)
      setTimeout(() => setActionMsg(""), 4000)
    }
  }

  async function reviewComplianceDoc(docId: string) {
    setReviewing(true)
    setActionMsg("")
    try {
      const res = await fetch(`/api/admin/partners/applications/${id}/compliance`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ docId, status: reviewStatus, notes: reviewNotes }),
      })
      const data = await res.json()
      if (data.success) {
        setActionMsg(`Document marked ${enumLabel(reviewStatus.toLowerCase())}.`)
        setReviewDocId(null)
        setReviewNotes("")
        fetchDetail()
      } else {
        setActionMsg(data.error || "Failed to update document")
      }
    } finally {
      setReviewing(false)
      setTimeout(() => setActionMsg(""), 3000)
    }
  }

  async function resendUploadLink(docId: string) {
    setActionMsg("")
    try {
      const res = await fetch(`/api/admin/partners/applications/${id}/compliance`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ docId }),
      })
      const data = await res.json()
      if (data.success) {
        setActionMsg("Upload link resent.")
        fetchDetail()
      } else {
        setActionMsg(data.error || "Failed to resend link")
      }
    } finally {
      setTimeout(() => setActionMsg(""), 3000)
    }
  }

  async function activatePartner() {
    setActivating(true)
    setActionMsg("")
    try {
      const res = await fetch(`/api/admin/partners/applications/${id}/activate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          publicProfileEnabled: activatePublic,
          publicEmail: activateEmail,
          publicPhone: activatePhone,
          website: activateWebsite,
          displayName: activateDisplay,
        }),
      })
      const data = await res.json()
      if (data.success) {
        setActionMsg(`Partner activated! Partner ID: ${data.partner.partner_id}. ${data.invitation?.sent ? "Portal invitation emailed to the applicant." : data.invitation?.reason || "Open the partner Users tab to manage their portal invitation."}`)
        fetchDetail()
      } else {
        setActionMsg(data.error || "Activation failed")
      }
    } finally {
      setActivating(false)
    }
  }

  function toggleDocType(t: string) {
    setSelectedDocTypes((prev) =>
      prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]
    )
  }

  function complianceScore() {
    const required = complianceDocs.filter((d) => d.required)
    if (required.length === 0) return { total: 0, verified: 0, percent: 100, complete: true, missing: [] as ComplianceDocRow[] }
    const verified = required.filter((d) => d.verification_status === "VERIFIED" || d.verification_status === "APPROVED")
    const missing = required.filter((d) => d.verification_status !== "VERIFIED" && d.verification_status !== "APPROVED")
    return {
      total: required.length,
      verified: verified.length,
      percent: Math.round((verified.length / required.length) * 100),
      complete: missing.length === 0,
      missing,
    }
  }

  function statusBadge(status: string) {
    const color =
      status === "VERIFIED" || status === "APPROVED" ? "bg-green-100 text-green-800" :
      status === "REJECTED" || status === "EXPIRED" ? "bg-red-50 text-red-700" :
      status === "SUBMITTED" || status === "UNDER_REVIEW" ? "bg-blue-50 text-blue-700" :
      "bg-amber-50 text-amber-700"
    return <span className={`text-[10px] uppercase px-1.5 py-0.5 rounded-full font-medium ${color}`}>{enumLabel(status)}</span>
  }

  if (loading) {
    return <div className="flex justify-center py-20"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
  }
  if (error || !app) {
    return <div className="text-center py-20"><p className="text-red-500">{error || "Not found"}</p><Link href="/admin/partners" className="text-sm text-retail mt-2 inline-block">Back to partners</Link></div>
  }

  const score = complianceScore()
  const canActivate = ["APPROVED", "AGREEMENT_PENDING", "TRAINING", "CERTIFICATION_PENDING", "ACTIVE"].includes(app.status) && score.complete && (app.requested_partner_type !== "REFERRAL" || referralReadiness?.ready === true)
  const latestAi = aiReviews[0]

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/partners" className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="w-4 h-4 mr-1" /> Back to Partners</Link>
        <div className="flex items-center justify-between mt-2">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">{app.reference_number}</h2>
            <p className="text-muted-foreground text-sm">{app.full_name} · {app.business_name || "Individual"}</p>
          </div>
          <span className={`text-xs uppercase px-2 py-1 rounded font-medium ${STATUS_COLORS[app.status] || "bg-blue-50 text-blue-700"}`}>{enumLabel(app.status)}</span>
        </div>
      </div>

      {actionMsg && <p className={`text-sm ${/failed|cannot|missing|blocked|could not|error/i.test(actionMsg) ? "text-red-500" : "text-green-600"}`}>{actionMsg}</p>}

      {/* Tab bar */}
      <div className="flex flex-wrap gap-1 border-b border-border">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-t-md border-b-2 -mb-px transition-colors ${
              tab === t.key
                ? "border-retail text-retail"
                : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/40"
            }`}
          >
            <t.icon className="w-4 h-4" />
            {t.label}
            {t.key === "compliance" && complianceDocs.length > 0 && (
              <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px]">{score.verified}/{score.total}</span>
            )}
          </button>
        ))}
      </div>

      {/* ─────────── Overview ─────────── */}
      {tab === "overview" && (
        <div className="space-y-6">
          <div className="flex items-center justify-end gap-2">
            {editMode ? (
              <>
                <Button size="sm" variant="outline" onClick={() => setEditMode(false)} disabled={savingEdit}>
                  <X className="w-3.5 h-3.5 mr-1" /> Cancel
                </Button>
                <Button size="sm" onClick={saveEdit} disabled={savingEdit}>
                  {savingEdit ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : <Save className="w-3.5 h-3.5 mr-1" />}
                  Save Changes
                </Button>
              </>
            ) : (
              <Button size="sm" variant="outline" onClick={startEdit}>
                <Pencil className="w-3.5 h-3.5 mr-1" /> Edit Application
              </Button>
            )}
          </div>

          {editMode ? (
            <Card>
              <CardHeader><CardTitle className="text-sm font-medium">Edit Application Details</CardTitle></CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {EDITABLE_FIELDS.map((f) => {
                    if (f.key === "country") {
                      return (
                        <LocationFields
                          key={f.key}
                          country={editForm.country || ""}
                          state={editForm.state || ""}
                          city={editForm.city || ""}
                          onChange={(vals) => setEditForm((prev) => ({ ...prev, ...vals }))}
                          inputClassName="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                        />
                      )
                    }
                    if (f.key === "state" || f.key === "city") return null
                    return (
                    <div key={f.key} className={f.textarea ? "sm:col-span-2" : ""}>
                      <label className="block text-xs font-medium mb-1">{f.label}</label>
                      {f.textarea ? (
                        <textarea
                          rows={3}
                          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                          value={editForm[f.key] || ""}
                          onChange={(e) => setEditForm((prev) => ({ ...prev, [f.key]: e.target.value }))}
                        />
                      ) : (
                        <input
                          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                          value={editForm[f.key] || ""}
                          onChange={(e) => setEditForm((prev) => ({ ...prev, [f.key]: e.target.value }))}
                        />
                      )}
                    </div>
                    )
                  })}
                </div>
              </CardContent>
            </Card>
          ) : (
            <>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card>
                <CardHeader><CardTitle className="text-sm font-medium">Applicant Details</CardTitle></CardHeader>
                <CardContent className="space-y-1.5 text-sm">
                  <Row label="Type" value={app.applicant_type === "INDIVIDUAL" ? "Individual" : "Company"} />
                  <Row label="Name" value={app.full_name} />
                  <Row label="Business" value={app.business_name || "—"} />
                  <Row label="Email" value={app.email} />
                  <Row label="Phone" value={app.phone} />
                  <Row label="WhatsApp" value={app.whatsapp || "—"} />
                  <Row label="Location" value={[app.city, app.state, app.country].filter(Boolean).join(", ") || "—"} />
                  <Row label="Address" value={app.business_address || "—"} />
                  <Row label="Website" value={app.website || "—"} />
                  <Row label="LinkedIn" value={app.linkedin || "—"} />
                  <Row label="Social" value={app.social_profile || "—"} />
                </CardContent>
              </Card>

              <Card>
                <CardHeader><CardTitle className="text-sm font-medium">Business Capability</CardTitle></CardHeader>
                <CardContent className="space-y-1.5 text-sm">
                  <Row label="Registration #" value={app.registration_number || "—"} />
                  <Row label="Year established" value={app.year_established || "—"} />
                  <Row label="Team size" value={app.team_size || "—"} />
                  <Row label="Customer base" value={app.estimated_customer_base || "—"} />
                  <Row label="Industries" value={(app.industries_served || []).join(", ") || "—"} />
                  <Row label="Coverage" value={(app.geographic_coverage || []).join(", ") || "—"} />
                  <div className="pt-2"><span className="text-muted-foreground">Current products/services:</span><p className="mt-1 whitespace-pre-wrap">{app.current_products_services || "—"}</p></div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader><CardTitle className="text-sm font-medium">Partnership Information</CardTitle></CardHeader>
                <CardContent className="space-y-1.5 text-sm">
                  <Row label="Requested type" value={TYPE_LABELS[app.requested_partner_type] || app.requested_partner_type} />
                  <Row label="Expected opportunities" value={app.expected_monthly_opportunities || "—"} />
                  <div className="pt-2"><span className="text-muted-foreground">Why MartPoint:</span><p className="mt-1 whitespace-pre-wrap">{app.reason_for_applying}</p></div>
                  <div className="pt-2"><span className="text-muted-foreground">Relevant experience:</span><p className="mt-1 whitespace-pre-wrap">{app.relevant_experience || "—"}</p></div>
                  {Object.keys(app.additional_answers || {}).length > 0 && (
                    <div className="pt-2">
                      <span className="text-muted-foreground">Additional answers:</span>
                      <ul className="mt-1 space-y-1">
                        {Object.entries(app.additional_answers).map(([k, v]) => <li key={k}><span className="text-xs text-muted-foreground">{k}:</span> {v}</li>)}
                      </ul>
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader><CardTitle className="text-sm font-medium flex items-center gap-2"><FileText className="w-4 h-4" /> Uploaded Documents</CardTitle></CardHeader>
                <CardContent>
                  {docs.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No documents uploaded.</p>
                  ) : (
                    <div className="space-y-2">
                      {docs.map((d) => (
                        <div key={d.id} className="flex items-center justify-between p-3 rounded-md border border-border bg-muted/10">
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium truncate">{d.original_filename}</p>
                            <p className="text-xs text-muted-foreground">{d.document_type} · {(d.file_size / 1024).toFixed(0)} KB · {d.verification_status}</p>
                          </div>
                          {d.signedUrl ? (
                            <Button size="sm" variant="outline" onClick={() => void openPartnerDocument(d.id)}><Download className="w-3.5 h-3.5 mr-1" /> View</Button>
                          ) : <span className="text-xs text-muted-foreground">unavailable</span>}
                        </div>
                      ))}
                    </div>
                  )}
                  <p className="text-xs text-muted-foreground mt-2">A fresh secure download link is generated each time you open a document.</p>
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader><CardTitle className="text-sm font-medium flex items-center gap-2"><Sparkles className="w-4 h-4 text-retail" /> AI Assessment</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                {!latestAi || latestAi.status !== "COMPLETED" ? (
                  <p className="text-sm text-muted-foreground">
                    {latestAi?.status === "FAILED" ? `Last run failed: ${latestAi.error_message || "error"}` : "No assessment yet."}
                  </p>
                ) : (
                  <>
                    <div className="flex items-center justify-between">
                      <p className="text-3xl font-bold">{latestAi.total_score}<span className="text-sm text-muted-foreground">/100</span></p>
                      <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold">
                        {AI_REC_LABEL[latestAi.recommendation || ""] || latestAi.recommendation}
                      </span>
                    </div>
                    <div className="space-y-2">
                      <AiScoreBar label="Application completeness" score={latestAi.score_completeness} max={10} />
                      <AiScoreBar label="Business capability" score={latestAi.score_capability} max={20} />
                      <AiScoreBar label="Partner type fit" score={latestAi.score_partner_type_fit} max={20} />
                      <AiScoreBar label="Market reach" score={latestAi.score_market_reach} max={15} />
                      <AiScoreBar label="Communication" score={latestAi.score_communication} max={15} />
                      <AiScoreBar label="Trust & risk" score={latestAi.score_trust_risk} max={20} />
                    </div>
                    {latestAi.suggested_partner_type && (
                      <p className="text-xs"><span className="text-muted-foreground">Suggested partner type:</span> {TYPE_LABELS[latestAi.suggested_partner_type] || latestAi.suggested_partner_type}</p>
                    )}
                    {latestAi.industry_fit_summary && <p className="text-xs text-muted-foreground">{latestAi.industry_fit_summary}</p>}
                    {latestAi.strengths?.length > 0 && (
                      <div>
                        <p className="text-xs font-semibold uppercase text-green-700 mb-1">Strengths</p>
                        <ul className="text-xs space-y-1 list-disc pl-4">{latestAi.strengths.map((s, i) => <li key={i}>{s}</li>)}</ul>
                      </div>
                    )}
                    {latestAi.concerns?.length > 0 && (
                      <div>
                        <p className="text-xs font-semibold uppercase text-amber-700 mb-1">Concerns</p>
                        <ul className="text-xs space-y-1 list-disc pl-4">{latestAi.concerns.map((s, i) => <li key={i}>{s}</li>)}</ul>
                      </div>
                    )}
                    {latestAi.suggested_questions?.length > 0 && (
                      <div>
                        <p className="text-xs font-semibold uppercase text-muted-foreground mb-1">Suggested discovery-call questions</p>
                        <ul className="text-xs space-y-1 list-disc pl-4">{latestAi.suggested_questions.map((s, i) => <li key={i}>{s}</li>)}</ul>
                      </div>
                    )}
                    {latestAi.data_notes && <p className="text-xs text-muted-foreground border-t pt-2">{latestAi.data_notes}</p>}
                  </>
                )}
                <Button size="sm" variant="outline" className="w-full" disabled={aiBusy} onClick={runAiReview}>
                  {aiBusy ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Sparkles className="w-4 h-4 mr-2" />}
                  {latestAi ? "Re-run AI Assessment" : "Run AI Assessment"}
                </Button>
                <p className="text-[11px] text-muted-foreground">AI recommends — the final decision is always yours.</p>
              </CardContent>
            </Card>
            </>
          )}
        </div>
      )}

      {/* ─────────── Timeline ─────────── */}
      {tab === "timeline" && (
        <Card>
          <CardHeader><CardTitle className="text-sm font-medium">Application Timeline</CardTitle></CardHeader>
          <CardContent>
            {history.length === 0 ? <p className="text-sm text-muted-foreground">No history yet.</p> : (
              <ol className="relative border-l border-border ml-2 space-y-4">
                {history.map((h, i) => {
                  const eventType = h.event_type || "STATUS_CHANGE"
                  const dotColor =
                    eventType === "NOTE_ADDED" ? "bg-blue-500" :
                    eventType === "DOCUMENT_REVIEW" ? "bg-amber-500" :
                    eventType === "DOCUMENT_SUBMITTED" ? "bg-purple-500" :
                    eventType === "MEETING_CANCELLED" ? "bg-red-500" :
                    eventType === "MEETING_RESCHEDULED" ? "bg-amber-500" :
                    "bg-retail"
                  const label =
                    eventType === "NOTE_ADDED" ? "Internal note added" :
                    eventType === "APPLICATION_EDITED" ? "Application details edited" :
                    eventType === "MEETING_INVITED" ? "Meeting invitation sent" :
                    eventType === "MEETING_EMAIL_FAILED" ? "Meeting scheduled; invitation email failed" :
                    eventType === "MEETING_CANCELLED" ? "Meeting cancelled" :
                    eventType === "MEETING_RESCHEDULED" ? "Meeting rescheduled" :
                    eventType === "QUESTIONS_SENT" ? "Additional questions sent" :
                    eventType === "QUESTIONS_SUBMITTED" ? "Applicant answered additional questions" :
                    eventType === "QUESTIONS_REVIEWED" ? "Additional answers reviewed" :
                    eventType === "DOCUMENT_REVIEW" ? "Compliance document reviewed" :
                    eventType === "DOCUMENT_SUBMITTED" ? "Compliance document submitted" :
                    enumLabel(h.new_status || "")
                  return (
                    <li key={i} className="ml-5">
                      <span className={`absolute -left-1.5 mt-1.5 w-3 h-3 rounded-full ${dotColor} ring-4 ring-background`} />
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="font-medium text-sm">{label}</span>
                        {eventType === "STATUS_CHANGE" && h.previous_status && h.previous_status !== h.new_status && (
                          <span className="text-xs text-muted-foreground">from {enumLabel(h.previous_status)}</span>
                        )}
                        {h.changed_by_name && <span className="text-xs text-muted-foreground">by {h.changed_by_name}</span>}
                        <span className="text-xs text-muted-foreground ml-auto">{new Date(h.created_at).toLocaleString()}</span>
                      </div>
                      {h.reason && <p className="text-xs text-muted-foreground mt-0.5 whitespace-pre-wrap">{h.reason}</p>}
                    </li>
                  )
                })}
              </ol>
            )}
            <p className="text-xs text-muted-foreground mt-4">Submitted {new Date(app.submitted_at).toLocaleString()}{app.reviewed_at ? ` · last reviewed ${new Date(app.reviewed_at).toLocaleString()}${app.reviewed_by_name ? ` by ${app.reviewed_by_name}` : ""}` : ""}</p>
          </CardContent>
        </Card>
      )}

      {/* ─────────── Compliance Docs ─────────── */}
      {tab === "questions" && (
        <div className="space-y-6">
          <Card><CardHeader><CardTitle className="text-sm font-medium">Ask Additional Questions</CardTitle></CardHeader><CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">Send the applicant a private link to answer questions. Their responses return here under the same round.</p>
            <div><label className="block text-xs font-medium mb-1">Round title</label><input className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={questionTitle} onChange={(e) => setQuestionTitle(e.target.value)} maxLength={200} /></div>
            <div><label className="block text-xs font-medium mb-1">Questions (one per line)</label><textarea className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" rows={6} value={questionDraft} onChange={(e) => setQuestionDraft(e.target.value)} placeholder={"What regions do you currently serve?\nHow many implementation staff are available?"} /></div>
            <Button onClick={sendQuestions} disabled={sendingQuestions || !questionDraft.trim()}>{sendingQuestions ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Send Questions</Button>
            {actionMsg && <p role="status" className="text-sm text-muted-foreground break-all">{actionMsg}</p>}
          </CardContent></Card>
          <Card><CardHeader><CardTitle className="text-sm font-medium">Question History</CardTitle></CardHeader><CardContent className="space-y-4">
            {questionRounds.length === 0 ? <p className="text-sm text-muted-foreground">No additional questions have been sent.</p> : questionRounds.map((round) => <div key={round.id} className="rounded-md border border-border p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2"><p className="font-medium">{round.title}</p><span className="rounded-full bg-muted px-2 py-0.5 text-xs">{round.status}</span><span className="ml-auto text-xs text-muted-foreground">{new Date(round.created_at).toLocaleString()}</span></div>
              <ol className="list-decimal pl-5 space-y-2 text-sm">{round.fields.map((field) => <li key={field.name}><p>{field.label}</p>{round.responses?.[field.name] !== undefined && <p className="whitespace-pre-wrap text-muted-foreground">{Array.isArray(round.responses[field.name]) ? (round.responses[field.name] as unknown[]).join(", ") : String(round.responses[field.name])}</p>}</li>)}</ol>
              {round.status === "Submitted" && <Button size="sm" variant="outline" onClick={() => markQuestionsReviewed(round.id)}>Mark Reviewed</Button>}
            </div>)}
          </CardContent></Card>
        </div>
      )}

      {/* ─────────── Compliance Docs ─────────── */}
      {tab === "meetings" && (
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle className="text-sm font-medium flex items-center gap-2"><CalendarDays className="w-4 h-4" /> Invite Applicant to a Meeting</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground">An email invitation with a calendar attachment will be sent to {app.email} in West Africa Time.</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2"><label className="block text-xs font-medium mb-1">Meeting title</label><input className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={meetingTitle} onChange={(e) => setMeetingTitle(e.target.value)} maxLength={200} /></div>
                <div><label className="block text-xs font-medium mb-1">Date and time (your local time)</label><input type="datetime-local" className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={meetingAt} onChange={(e) => setMeetingAt(e.target.value)} /></div>
                <div><label className="block text-xs font-medium mb-1">Duration</label><select className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={meetingDuration} onChange={(e) => setMeetingDuration(Number(e.target.value))}><option value={15}>15 minutes</option><option value={30}>30 minutes</option><option value={45}>45 minutes</option><option value={60}>60 minutes</option><option value={90}>90 minutes</option></select></div>
                <div className="sm:col-span-2"><label className="block text-xs font-medium mb-1">Meeting link (optional)</label><input type="url" className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={meetingLink} onChange={(e) => setMeetingLink(e.target.value)} placeholder="Auto-generated if left blank, or paste your own https://meet.google.com/…" /></div>
                <div className="sm:col-span-2 flex items-start gap-2 rounded-md border border-border bg-muted/20 p-3">
                  <input id="partner-meeting-create-meet" type="checkbox" className="mt-0.5" checked={meetingCreateMeet} onChange={(e) => setMeetingCreateMeet(e.target.checked)} />
                  <label htmlFor="partner-meeting-create-meet" className="text-sm">
                    <span className="font-medium">Auto-generate a Google Meet link</span>
                    <span className="block text-xs text-muted-foreground">Requires Google to be connected in Admin → Settings. When a link is typed above, it is used instead.</span>
                  </label>
                </div>
                <div className="sm:col-span-2"><label className="block text-xs font-medium mb-1">Message (optional)</label><textarea className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" rows={3} maxLength={3000} value={meetingMessage} onChange={(e) => setMeetingMessage(e.target.value)} placeholder="Add an agenda or context for the applicant…" /></div>
              </div>
              <Button onClick={inviteToMeeting} disabled={sendingMeeting || !meetingAt || !meetingTitle.trim()}>{sendingMeeting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Send Invitation</Button>
              {actionMsg && <p role="status" className="text-sm text-muted-foreground">{actionMsg}</p>}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-sm font-medium">Scheduled Meetings</CardTitle></CardHeader>
            <CardContent>
              {meetingRows.length === 0 ? <p className="text-sm text-muted-foreground">No meetings scheduled yet.</p> : (
                <div className="space-y-3">{meetingRows.map((m) => (
                  <div key={m.id} className="rounded-md border border-border p-3">
                    <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      <span>{m.title}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] uppercase font-medium ${m.status === "CANCELLED" ? "bg-red-50 text-red-700" : m.status === "COMPLETED" ? "bg-green-100 text-green-800" : "bg-blue-50 text-blue-700"}`}>{enumLabel(m.status)}</span>
                      <span className="ml-auto text-xs text-muted-foreground">{new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" }).format(new Date(m.scheduled_at))} WAT</span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{m.duration_minutes} minutes{m.created_by_name ? ` · by ${m.created_by_name}` : ""}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
                      {m.meeting_link ? <a href={m.meeting_link} target="_blank" rel="noopener noreferrer" className="text-retail hover:underline">Join Google Meet</a> : <span className="text-muted-foreground">No Meet link{m.meet_error ? ` — ${m.meet_error}` : ""}</span>}
                      <span className="text-muted-foreground">{m.email_sent ? "Invitation emailed" : "Invitation email failed"}</span>
                      <span className="text-muted-foreground">{m.team_notified ? "Team notified" : "Team not notified"}</span>
                    </div>
                    {(m.summary || m.action_items?.length || m.transcript || m.transcript_url || m.recording_url) && (
                      <div className="mt-3 rounded-md bg-muted/30 p-3 text-sm">
                        <p className="font-medium">Meeting notes{m.notes_provider ? ` · ${m.notes_provider}` : ""}</p>
                        {m.summary && <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{m.summary}</p>}
                        {m.action_items?.length ? <ul className="mt-2 list-disc pl-5 text-muted-foreground">{m.action_items.map((item) => <li key={item}>{item}</li>)}</ul> : null}
                        {m.transcript && <details className="mt-2"><summary className="cursor-pointer text-retail">Transcript</summary><pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap text-xs text-muted-foreground">{m.transcript}</pre></details>}
                        <div className="mt-2 flex gap-3 text-xs">{m.transcript_url && <a href={m.transcript_url} target="_blank" rel="noopener noreferrer" className="text-retail hover:underline">Transcript link</a>}{m.recording_url && <a href={m.recording_url} target="_blank" rel="noopener noreferrer" className="text-retail hover:underline">Recording</a>}</div>
                      </div>
                    )}
                    {m.status !== "CANCELLED" && m.status !== "COMPLETED" && (
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        {rescheduleId === m.id ? (
                          <>
                            <input type="datetime-local" className="rounded-md border border-input bg-background px-2 py-1 text-xs" value={rescheduleAt} onChange={(e) => setRescheduleAt(e.target.value)} />
                            <Button size="sm" disabled={meetingBusyId === m.id || !rescheduleAt} onClick={() => submitReschedule(m.id)}>
                              {meetingBusyId === m.id ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : <RefreshCw className="w-3.5 h-3.5 mr-1" />} Save
                            </Button>
                            <Button size="sm" variant="outline" disabled={meetingBusyId === m.id} onClick={() => { setRescheduleId(null); setRescheduleAt("") }}>Cancel</Button>
                          </>
                        ) : (
                          <>
                            <Button size="sm" variant="outline" disabled={meetingBusyId === m.id} onClick={() => { setRescheduleId(m.id); setRescheduleAt("") }}>
                              <RefreshCw className="w-3.5 h-3.5 mr-1" /> Reschedule
                            </Button>
                            <Button size="sm" variant="outline" className="text-red-600 hover:text-red-700" disabled={meetingBusyId === m.id} onClick={() => cancelMeetingRow(m.id)}>
                              {meetingBusyId === m.id ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : <XCircle className="w-3.5 h-3.5 mr-1" />} Cancel meeting
                            </Button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                ))}</div>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-sm font-medium">Meeting History</CardTitle></CardHeader>
            <CardContent>
              {history.filter((h) => h.event_type === "MEETING_INVITED" || h.event_type === "MEETING_EMAIL_FAILED").length === 0 ? <p className="text-sm text-muted-foreground">No meeting invitations yet.</p> : (
                <div className="space-y-3">{history.filter((h) => h.event_type === "MEETING_INVITED" || h.event_type === "MEETING_EMAIL_FAILED").map((h, i) => <div key={`${h.created_at}-${i}`} className="rounded-md border border-border p-3"><div className="flex flex-wrap gap-2 text-sm font-medium"><span>{h.event_type === "MEETING_INVITED" ? "Invitation sent" : "Email failed"}</span><span className="ml-auto text-xs text-muted-foreground">{new Date(h.created_at).toLocaleString()}</span></div><p className="mt-2 text-sm whitespace-pre-wrap">{h.reason}</p><p className="mt-1 text-xs text-muted-foreground">{h.changed_by_name ? `By ${h.changed_by_name}` : ""}</p></div>)}</div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* ─────────── Assessments ─────────── */}
      {tab === "assessments" && <ApplicationAssessments applicationId={id} />}

      {/* ─────────── Compliance Docs ─────────── */}
      {tab === "compliance" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium flex items-center gap-2"><ShieldCheck className="w-4 h-4" /> Compliance Documents</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            {app.status === "COMPLIANCE_REQUIRED" && (
              <div className="flex items-start gap-2 rounded-md bg-amber-50 text-amber-800 p-3 text-sm">
                <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>This application is awaiting compliance documents from the applicant (status: Compliance Required).</span>
              </div>
            )}

            {/* Score */}
            {score.total > 0 && (
              <div className="rounded-md border border-border p-4">
                <div className="flex items-center justify-between text-sm mb-2">
                  <span className="font-medium">Compliance Score</span>
                  <span className={`font-semibold ${score.complete ? "text-green-700" : "text-amber-700"}`}>{score.percent}% ({score.verified}/{score.total})</span>
                </div>
                <div className="h-2 bg-muted rounded-full overflow-hidden">
                  <div className={`h-full ${score.complete ? "bg-green-600" : "bg-amber-500"}`} style={{ width: `${score.percent}%` }} />
                </div>
                <p className="text-xs text-muted-foreground mt-2">
                  {score.complete
                    ? "All required compliance documents are verified and approved. Review Activation & Agreements for the remaining activation checks."
                    : `Missing or pending documents: ${score.missing.map((d) => d.document_type).join(", ")}.`}
                </p>
              </div>
            )}

            {/* Request checklist */}
            <div className="space-y-3">
              <p className="text-sm font-medium">Request compliance documents</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {COMPLIANCE_DOCUMENT_TYPES.map((t) => (
                  <label key={t} className="flex items-center gap-2 text-sm p-2 rounded-md border border-border hover:bg-muted/30 cursor-pointer">
                    <input type="checkbox" className="rounded border-border" checked={selectedDocTypes.includes(t)} onChange={() => toggleDocType(t)} />
                    {t}
                  </label>
                ))}
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Other document type</label>
                <input
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={customDocType}
                  onChange={(e) => setCustomDocType(e.target.value)}
                  placeholder="Custom document name"
                />
              </div>
              <Button onClick={requestComplianceDocuments} disabled={requestingDocs} size="sm">
                {requestingDocs ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-2" /> : <Send className="w-3.5 h-3.5 mr-2" />}
                Request Selected Documents
              </Button>
              <p className="text-xs text-muted-foreground">Requesting documents moves the application to &quot;Compliance Required&quot; and emails one-time upload links to the applicant.</p>
            </div>

            {/* Compliance documents list */}
            <div className="space-y-2">
              {complianceDocs.length === 0 ? (
                <p className="text-sm text-muted-foreground">No compliance documents requested yet.</p>
              ) : (
                complianceDocs.map((d) => (
                  <div key={d.id} className="rounded-md border border-border p-3 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2">
                        {d.verification_status === "VERIFIED" || d.verification_status === "APPROVED" ? <CheckCircle className="w-4 h-4 text-green-600" /> :
                         d.verification_status === "REJECTED" ? <XCircle className="w-4 h-4 text-red-600" /> :
                         d.verification_status === "SUBMITTED" || d.verification_status === "UNDER_REVIEW" ? <Clock className="w-4 h-4 text-blue-600" /> :
                         <AlertCircle className="w-4 h-4 text-amber-600" />}
                        <span className="font-medium text-sm">{d.document_type}</span>
                      </div>
                      {statusBadge(d.verification_status)}
                    </div>

                    <div className="text-xs text-muted-foreground">
                      {d.original_filename ? `${d.original_filename} · ${d.file_size ? (d.file_size / 1024).toFixed(0) + " KB" : ""} · ` : ""}
                      {d.uploaded_at ? new Date(d.uploaded_at).toLocaleString() : "Not submitted"}
                      {d.latestToken ? ` · link ${d.latestToken.usedAt ? "used" : "active"}` : ""}
                    </div>

                    {d.signedUrl && (
                      <a href={d.signedUrl} target="_blank" rel="noopener noreferrer" className="inline-flex">
                        <Button size="sm" variant="outline"><Download className="w-3.5 h-3.5 mr-1" /> View File</Button>
                      </a>
                    )}

                    {d.submittedFields && Object.keys(d.submittedFields).length > 0 && (
                      <div className="rounded-md bg-muted/30 p-3 text-sm space-y-1">
                        <p className="font-medium">Submitted bank details</p>
                        <p>Bank: {d.submittedFields.bankName || "—"}</p>
                        <p>Account holder: {d.submittedFields.accountName || "—"}</p>
                        <p>Account number: {d.submittedFields.accountNumber || "—"}</p>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {d.verification_status !== "VERIFIED" && d.verification_status !== "APPROVED" && (
                        <Button size="sm" variant="outline" onClick={() => resendUploadLink(d.id)}><RefreshCw className="w-3.5 h-3.5 mr-1" /> Resend Link</Button>
                      )}
                      {(d.verification_status === "SUBMITTED" || d.verification_status === "UNDER_REVIEW" || d.verification_status === "REJECTED") && (
                        <Button size="sm" variant="outline" onClick={() => { setReviewDocId(d.id); setReviewStatus("VERIFIED"); setReviewNotes(d.notes || "") }}><Check className="w-3.5 h-3.5 mr-1" /> Review</Button>
                      )}
                    </div>

                    {reviewDocId === d.id && (
                      <div className="rounded-md bg-muted/30 p-3 space-y-2">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <select className="rounded-md border border-input bg-background px-3 py-2 text-sm" value={reviewStatus} onChange={(e) => setReviewStatus(e.target.value)}>
                            <option value="VERIFIED">Verified &amp; Approved</option>
                            <option value="APPROVED">Approved</option>
                            <option value="REJECTED">Rejected</option>
                            <option value="UNDER_REVIEW">Under Review</option>
                          </select>
                          <input className="sm:col-span-2 rounded-md border border-input bg-background px-3 py-2 text-sm" value={reviewNotes} onChange={(e) => setReviewNotes(e.target.value)} placeholder="Review notes" />
                        </div>
                        <div className="flex gap-2">
                          <Button size="sm" onClick={() => reviewComplianceDoc(d.id)} disabled={reviewing}>{reviewing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />} Save Review</Button>
                          <Button size="sm" variant="outline" onClick={() => setReviewDocId(null)}><X className="w-3.5 h-3.5" /> Cancel</Button>
                        </div>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* ─────────── Activation & Agreements ─────────── */}
      {tab === "activation" && (
        <div className="space-y-6">
          {app.requested_partner_type === "REFERRAL" && <InstrumentsPanel applicationId={id} onReadinessChange={setReferralReadiness} />}

          {["APPROVED", "AGREEMENT_PENDING", "TRAINING", "CERTIFICATION_PENDING", "ACTIVE"].includes(app.status) && (
            <AgreementForm applicationId={id} onGenerated={fetchDetail} />
          )}

          {["APPROVED", "AGREEMENT_PENDING", "TRAINING", "CERTIFICATION_PENDING", "ACTIVE"].includes(app.status) && (
            <Card>
              <CardHeader><CardTitle className="text-sm font-medium flex items-center gap-2"><UserCheck className="w-4 h-4" /> Partner Activation</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                <div className={`flex items-start gap-2 rounded-md p-3 text-sm ${canActivate ? "bg-green-50 text-green-800" : "bg-amber-50 text-amber-800"}`}>
                  <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>
                    {!score.complete
                      ? `Activation is blocked until all required compliance documents are verified/approved (${score.verified}/${score.total}).`
                      : app.requested_partner_type === "REFERRAL" && !referralReadiness
                        ? "Checking activation requirements…"
                        : app.requested_partner_type === "REFERRAL" && !referralReadiness?.ready
                          ? `Complete the Activation readiness steps above: ${referralReadiness?.missing.join(", ")}.`
                          : "All required activation checks are complete. You can activate this partner."}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div><label className="block text-xs font-medium mb-1">Display name</label><input className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={activateDisplay} onChange={(e) => setActivateDisplay(e.target.value)} /></div>
                  <div><label className="block text-xs font-medium mb-1">Public email</label><input className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={activateEmail} onChange={(e) => setActivateEmail(e.target.value)} /></div>
                  <div><label className="block text-xs font-medium mb-1">Public phone</label><input className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={activatePhone} onChange={(e) => setActivatePhone(e.target.value)} /></div>
                  <div><label className="block text-xs font-medium mb-1">Website</label><input className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={activateWebsite} onChange={(e) => setActivateWebsite(e.target.value)} /></div>
                </div>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={activatePublic} onChange={(e) => setActivatePublic(e.target.checked)} className="w-4 h-4 rounded border-border" />
                  Show this partner in the public directory
                </label>
                <Button onClick={activatePartner} disabled={activating || !canActivate}>
                  {activating ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserCheck className="w-4 h-4" />} Activate Partner
                </Button>
              </CardContent>
            </Card>
          )}

          {!app.requested_partner_type || (app.requested_partner_type === "REFERRAL" && !["APPROVED", "AGREEMENT_PENDING", "TRAINING", "CERTIFICATION_PENDING", "ACTIVE"].includes(app.status)) ? (
            <p className="text-sm text-muted-foreground">Activation readiness and agreement controls become available after approval.</p>
          ) : null}
        </div>
      )}

      {/* ─────────── Actions & Notes ─────────── */}
      {tab === "actions" && (
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle className="text-sm font-medium">Add Internal Timeline Note</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div>
                <label className="block text-xs font-medium mb-1">Internal note (visible to authorized partner admins only; never shown to applicant)</label>
                <textarea className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" rows={3} maxLength={5000} value={noteDraft} onChange={(e) => setNoteDraft(e.target.value)} placeholder="Record a call, decision, follow-up, or review note…" />
              </div>
              <Button size="sm" onClick={saveNotes} disabled={savingNotes || !noteDraft.trim()}>{savingNotes ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />} Add Note</Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-sm font-medium">Admin Actions</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Action</label>
                  <select className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={actionStatus} onChange={(e) => { setActionStatus(e.target.value); setBlockedGate(null) }}>
                    <option value="">Select action…</option>
                    <option value="UNDER_REVIEW">Mark Under Review</option>
                    <option value="MORE_INFORMATION_REQUIRED">Request Information</option>
                    <option value="COMPLIANCE_REQUIRED">Compliance Documents Required</option>
                    <option value="DISCOVERY_CALL">Move to Discovery</option>
                    <option value="APPROVED_CONDITIONAL">Conditional Approval</option>
                    <option value="APPROVED">Approve</option>
                    <option value="REJECTED">Reject</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Internal reason {actionStatus === "REJECTED" && "(required)"}</label>
                  <input className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Internal note (not shown to applicant)" />
                </div>
              </div>

              {(actionStatus === "MORE_INFORMATION_REQUIRED" || actionStatus === "COMPLIANCE_REQUIRED") && (
                <div>
                  <label className="block text-xs font-medium mb-1">Message to applicant</label>
                  <textarea className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" rows={3} value={infoMessage} onChange={(e) => setInfoMessage(e.target.value)} />
                </div>
              )}
              {actionStatus === "REJECTED" && (
                <div>
                  <label className="block text-xs font-medium mb-1">Applicant-facing rejection message</label>
                  <textarea className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" rows={3} value={rejectionPublic} onChange={(e) => setRejectionPublic(e.target.value)} />
                </div>
              )}

              {blockedGate && (
                <div className="rounded-md border border-amber-300 bg-amber-50 p-3 space-y-2">
                  <p className="text-xs font-medium text-amber-900">
                    {actionStatus === "APPROVED" ? "Approval" : "Conditional approval"} is blocked by the product knowledge assessment
                  </p>
                  <div className="text-xs text-amber-900 space-y-1">
                    {blockedGate.blocking.map((line) => <p key={line}>· {line}</p>)}
                  </div>
                  <textarea
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    rows={2}
                    value={assessmentOverride}
                    onChange={(e) => setAssessmentOverride(e.target.value)}
                    placeholder="Override reason (required, saved to the applicant's history)"
                  />
                </div>
              )}

              <Button onClick={performAction} disabled={acting || !actionStatus || (blockedGate !== null && !assessmentOverride.trim())}>
                {acting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Apply Action
              </Button>
            </CardContent>
          </Card>

        </div>
      )}
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return <div className="flex gap-2"><span className="text-muted-foreground w-32 shrink-0">{label}:</span><span className="font-medium">{value}</span></div>
}

function AiScoreBar({ label, score, max }: { label: string; score: number | null; max: number }) {
  const v = score ?? 0
  return (
    <div>
      <div className="flex justify-between text-xs mb-1">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium">{v}/{max}</span>
      </div>
      <div className="h-1.5 rounded-full bg-muted">
        <div className="h-full rounded-full bg-retail" style={{ width: `${(v / max) * 100}%` }} />
      </div>
    </div>
  )
}
