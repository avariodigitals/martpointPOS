"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Loader2, ArrowLeft, Users, Shield, FileText, Network, Activity, Settings, Check, X, Target, Wrench, Coins, BarChart3, Download, Plus, UploadCloud, Trash2, BookOpen, BadgeCheck } from "lucide-react"
import { PARTNER_USER_ROLES, PARTNER_ROLE_LABELS, type PartnerUserRole, ORG_CAPABILITY_LABELS, type PartnerOrgCapability, relevantPartnerTabs } from "@/lib/partner-permissions"
import { referralAdminCan } from "@/lib/referral-permissions"
import { PARTNER_BADGE_TIERS, PARTNER_BADGE_TIER_LABELS, type PartnerBadgeTier } from "@/lib/partner-badges"
import { GRADED_PARTNER_TYPE_LABEL, partnerTypesFor, type GradedPartnerType } from "@/lib/partner-performance-grading"
import { LocationFields } from "@/components/location-fields"
import { AgreementForm } from "../applications/[id]/agreement-form"
import { PartnerAssignments } from "@/components/admin/partner-assessments/partner-assignments"
import { PartnerStandingPanel } from "./standing-panel"
import { enumLabel, roleLabel } from "@/lib/utils"
import { SupportTicketsPanel } from "@/components/admin/support-tickets-panel"
import { PartnerEmailTab } from "@/components/admin/partner-email-tab"

const CAPABILITIES = Object.keys(ORG_CAPABILITY_LABELS) as PartnerOrgCapability[]

const TAB_LABELS: Record<string, string> = {
  overview: "Overview",
  email: "Email",
  users: "Users",
  capabilities: "Capabilities",
  leads: "Leads",
  customers: "Customers",
  onboarding: "Onboarding",
  workorders: "Work Orders",
  support: "Support",
  compliance: "Compliance",
  assessments: "Assessments",
  guides: "Guides",
  docs: "Docs",
  commissions: "Commissions",
  performance: "Performance",
  activity: "Activity",
}

/** Categories for private per-partner documents (Docs tab). */
const DOC_CATEGORIES = [
  "Agreement", "Policy", "Certificate", "QR Code", "Partner Logo",
  "Badge", "Branded Materials", "Certification", "Templates", "Learning Materials",
]

export function PartnerDetail({ partnerId, role }: { partnerId: string; role: string }) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const tab = searchParams.get("tab") || "overview"
  function setTab(nextTab: string) {
    const query = new URLSearchParams(searchParams.toString())
    query.set("tab", nextTab)
    router.replace(`?${query.toString()}`, { scroll: false })
  }
  const [loading, setLoading] = useState(true)
  const [partner, setPartner] = useState<Record<string, unknown> | null>(null)
  const [capabilities, setCapabilities] = useState<string[]>([])
  const [users, setUsers] = useState<Record<string, unknown>[]>([])
  const [invitationBusy, setInvitationBusy] = useState(false)
  const [invitations, setInvitations] = useState<Record<string, unknown>[]>([])
  const [documents, setDocuments] = useState<Record<string, unknown>[]>([])
  const [assignments, setAssignments] = useState<Record<string, unknown>[]>([])
  const [activity, setActivity] = useState<Record<string, unknown>[]>([])
  const [pendingRequests, setPendingRequests] = useState<Record<string, unknown>[]>([])
  const [d360, setD360] = useState<Record<string, unknown> | null>(null)
  const [loading360, setLoading360] = useState(false)
  const [message, setMessage] = useState("")
  const [complianceScoreData, setComplianceScoreData] = useState<Record<string, unknown> | null>(null)
  const [reviewDocId, setReviewDocId] = useState<string | null>(null)
  const [reviewStatus, setReviewStatus] = useState("VERIFIED")
  const [reviewNotes, setReviewNotes] = useState("")
  const [reviewing, setReviewing] = useState(false)
  const [sharedResources, setSharedResources] = useState<Record<string, unknown>[]>([])
  const [personalDocs, setPersonalDocs] = useState<Record<string, unknown>[]>([])
  const [showDocForm, setShowDocForm] = useState(false)
  const [docForm, setDocForm] = useState({ title: "", description: "", category: "", externalUrl: "", storagePath: "" })
  const [docFile, setDocFile] = useState<File | null>(null)
  const [docUploading, setDocUploading] = useState(false)
  const [docSaving, setDocSaving] = useState(false)
  const [badgeKit, setBadgeKit] = useState<{ tier: string | null; issuedAt: string | null; stats: { impressions: number; clicks: number } } | null>(null)
  const [badgeTierSel, setBadgeTierSel] = useState<PartnerBadgeTier | "">("")
  const [badgePartnerType, setBadgePartnerType] = useState<GradedPartnerType | "">("")
  const [badgeSaving, setBadgeSaving] = useState(false)
  const [badgeLoadError, setBadgeLoadError] = useState("")
  const [genDocs, setGenDocs] = useState<Record<string, unknown>[]>([])
  const [genDocBusy, setGenDocBusy] = useState(false)
  const badgeTypes = partnerTypesFor(String(partner?.partner_type || ""))
  const [stmtPeriod, setStmtPeriod] = useState({ from: "", to: "" })
  const [workOrders, setWorkOrders] = useState<Record<string, unknown>[]>([])
  const [woBusy, setWoBusy] = useState(false)
  const [woForm, setWoForm] = useState({
    title: "", scope: "", assignmentId: "", feeTotal: "", dueAt: "", milestones: "",
    acceptanceCriteria: "", acceptanceReviewBusinessDays: "5", paymentConditions: "",
    completionEvidence: "", approvedAccessPermissions: "", martpointResponsibilities: "",
    partnerResponsibilities: "", defectCorrectionPeriod: "", approvedExpenses: "", taxTreatment: "",
    dataProtectionRequirements: "", insuranceRequirement: "", changeRequestProcedure: "",
  })
  const [certifications, setCertifications] = useState<Record<string, unknown>[]>([])
  const [certForm, setCertForm] = useState({ status: "CERTIFIED", score: "", assessor: "", restrictions: "", expiresAt: "" })
  const [quoteRequests, setQuoteRequests] = useState<Record<string, unknown>[]>([])
  const [quoteDecisions, setQuoteDecisions] = useState<Record<string, { ref: string; reason: string }>>({})
  const [quotePlans, setQuotePlans] = useState<{ id: string; name: string; code?: string }[]>([])
  const [quoteRepairs, setQuoteRepairs] = useState<Record<string, { planId: string; quoteRef: string }>>({})
  const [editingDetails, setEditingDetails] = useState(false)

  // Forms
  const [invite, setInvite] = useState({ fullName: "", email: "", role: "PARTNER_MANAGER" as PartnerUserRole })
  const [userEmailEdits, setUserEmailEdits] = useState<Record<string, string>>({})
  const [capabilityToGrant, setCapabilityToGrant] = useState<PartnerOrgCapability>("REFERRALS")
  const [docType, setDocType] = useState("Certificate of Incorporation")
  const [businessQuery, setBusinessQuery] = useState("")
  const [businessResults, setBusinessResults] = useState<Record<string, unknown>[]>([])
  const [selectedBusiness, setSelectedBusiness] = useState<Record<string, unknown> | null>(null)
  const [relationshipType, setRelationshipType] = useState("REFERRED")
  const [accessLevel, setAccessLevel] = useState("VIEW_ONLY")
  const [movePartners, setMovePartners] = useState<Record<string, unknown>[]>([])
  const [moveTarget, setMoveTarget] = useState<Record<string, string>>({})

  useEffect(() => {
    fetchOverview()
    fetch360()
  }, [])

  async function fetch360() {
    setLoading360(true)
    try {
      const res = await fetch(`/api/admin/partners/${partnerId}/360`)
      const data = await res.json()
      if (!data.error) setD360(data)
    } finally {
      setLoading360(false)
    }
  }

  async function fetchOverview() {
    setLoading(true)
    try {
      const res = await fetch(`/api/admin/partners/${partnerId}`)
      const data = await res.json()
      if (data.partner) {
        setPartner(data.partner)
        setCapabilities(data.capabilities || [])
        setPendingRequests(data.pendingProfileUpdates || [])
      }
    } finally {
      setLoading(false)
    }
  }

  async function fetchUsers() {
    const res = await fetch(`/api/admin/partners/${partnerId}/users`)
    const data = await res.json()
    setUsers(data.users || [])
    setInvitations(data.invitations || [])
  }

  async function fetchCapabilities() {
    const res = await fetch(`/api/admin/partners/${partnerId}/capabilities`)
    const data = await res.json()
    setCapabilities(data.capabilities || [])
  }

  async function fetchCompliance() {
    const res = await fetch(`/api/admin/partners/${partnerId}/compliance`)
    const data = await res.json()
    setDocuments(data.documents || [])
    setComplianceScoreData(data.score || null)
  }

  async function fetchAssignments() {
    const res = await fetch(`/api/admin/partners/${partnerId}/assignments`)
    const data = await res.json()
    setAssignments(data.assignments || [])
  }

  async function fetchBusinessOptions(query = "") {
    const res = await fetch(`/api/admin/businesses${query ? `?search=${encodeURIComponent(query)}` : ""}`)
    const data = await res.json()
    setBusinessResults(data.businesses || [])
  }

  async function fetchMovePartners() {
    const res = await fetch("/api/admin/partners")
    const data = await res.json()
    setMovePartners((data.partners || []).filter((p: Record<string, unknown>) => p.id !== partnerId && p.status === "ACTIVE"))
  }

  async function fetchActivity() {
    const res = await fetch(`/api/admin/partners/${partnerId}/activity`)
    const data = await res.json()
    setActivity(data.activity || [])
  }

  async function fetchResources() {
    const res = await fetch(`/api/admin/partner-resources?partnerId=${partnerId}`)
    const data = await res.json()
    setSharedResources(data.shared || [])
    setPersonalDocs(data.personal || [])
  }

  async function fetchGeneratedDocs() {
    const res = await fetch(`/api/admin/partners/${partnerId}/documents`)
    const data = await res.json()
    setGenDocs(data.documents || [])
  }

  async function fetchWorkOrders() {
    const res = await fetch(`/api/admin/partners/${partnerId}/work-orders`)
    const data = await res.json()
    setWorkOrders(data.workOrders || [])
  }

  async function fetchCertifications() {
    const res = await fetch(`/api/admin/partners/${partnerId}/certifications`)
    const data = await res.json()
    setCertifications(data.certifications || [])
  }

  async function fetchQuoteRequests() {
    const [res, plansRes] = await Promise.all([
      fetch(`/api/admin/partner-quote-requests?partnerId=${partnerId}`),
      fetch("/api/admin/finance/catalog?type=plans&activeOnly=true"),
    ])
    const data = await res.json()
    const plansData = await plansRes.json()
    setQuoteRequests(data.requests || [])
    setQuotePlans((plansData.data?.plans || []).map((p: Record<string, unknown>) => ({ id: String(p.id), name: String(p.name), code: p.code ? String(p.code) : undefined })))
  }

  async function workOrderAction(body: Record<string, unknown>) {
    setWoBusy(true)
    setMessage("")
    try {
      const res = await fetch(`/api/admin/partners/${partnerId}/work-orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
      const data = await res.json()
      setMessage(data.success ? "Done." : data.error || "Action failed.")
      if (data.success) await fetchWorkOrders()
    } finally {
      setWoBusy(false)
    }
  }

  async function submitWorkOrder(e: React.FormEvent) {
    e.preventDefault()
    const assignment = assignments.find((a) => a.id === woForm.assignmentId)
    const milestones = woForm.milestones
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [title, dueDate, fee] = line.split("|").map((s) => s.trim())
        return { title, dueDate: dueDate || null, feeAmount: fee ? Number(fee) : null }
      })
    await workOrderAction({
      action: "create",
      title: woForm.title,
      scope: woForm.scope,
      assignmentId: woForm.assignmentId || null,
      businessId: (assignment?.business_id as string) || null,
      feeTotal: woForm.feeTotal === "" ? null : Number(woForm.feeTotal),
      dueAt: woForm.dueAt || null,
      acceptanceCriteria: woForm.acceptanceCriteria,
      terms: {
        acceptanceReviewBusinessDays: woForm.acceptanceReviewBusinessDays,
        paymentConditions: woForm.paymentConditions,
        completionEvidence: woForm.completionEvidence,
        approvedAccessPermissions: woForm.approvedAccessPermissions,
        martpointResponsibilities: woForm.martpointResponsibilities,
        partnerResponsibilities: woForm.partnerResponsibilities,
        defectCorrectionPeriod: woForm.defectCorrectionPeriod,
        approvedExpenses: woForm.approvedExpenses,
        taxTreatment: woForm.taxTreatment,
        dataProtectionRequirements: woForm.dataProtectionRequirements,
        insuranceRequirement: woForm.insuranceRequirement,
        changeRequestProcedure: woForm.changeRequestProcedure,
        acceptanceAuthority: "MartPoint Partner Operations",
      },
      milestones,
    })
    setWoForm({
      title: "", scope: "", assignmentId: "", feeTotal: "", dueAt: "", milestones: "",
      acceptanceCriteria: "", acceptanceReviewBusinessDays: "5", paymentConditions: "",
      completionEvidence: "", approvedAccessPermissions: "", martpointResponsibilities: "",
      partnerResponsibilities: "", defectCorrectionPeriod: "", approvedExpenses: "",
      dataProtectionRequirements: "", insuranceRequirement: "", changeRequestProcedure: "", taxTreatment: "",
    })
  }

  async function decideQuoteRequest(id: string, decision: string) {
    const d = quoteDecisions[id] || { ref: "", reason: "" }
    const res = await fetch("/api/admin/partner-quote-requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quoteRequestId: id, decision, issuedQuoteRef: d.ref || null, decisionReason: d.reason || null }),
    })
    const data = await res.json()
    setMessage(data.success ? "Quote request updated." : data.error || "Failed.")
    if (data.success) fetchQuoteRequests()
  }

  async function repairQuoteRequest(id: string) {
    const repair = quoteRepairs[id]
    if (!repair?.planId) {
      setMessage("Select the plan used for this quote first.")
      return
    }
    const res = await fetch("/api/admin/partner-quote-requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "repair", quoteRequestId: id, planId: repair.planId, quoteRef: repair.quoteRef || null }),
    })
    const data = await res.json()
    setMessage(data.success ? "Legacy quote repaired and linked." : data.error || "Could not repair quote.")
    if (data.success) fetchQuoteRequests()
  }

  async function saveCertification(e: React.FormEvent) {
    e.preventDefault()
    const res = await fetch(`/api/admin/partners/${partnerId}/certifications`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status: certForm.status,
        score: certForm.score === "" ? null : Number(certForm.score),
        assessor: certForm.assessor || null,
        restrictions: certForm.restrictions || null,
        expiresAt: certForm.expiresAt || null,
      }),
    })
    const data = await res.json()
    setMessage(data.success ? "Certification recorded." : data.error || "Failed.")
    if (data.success) fetchCertifications()
  }

  async function generateDoc(type: string, extra: Record<string, unknown> = {}) {
    setGenDocBusy(true)
    try {
      const res = await fetch(`/api/admin/partners/${partnerId}/documents`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, ...extra }),
      })
      const data = await res.json()
      if (!data.success) setMessage(data.error || "Document generation failed.")
      await fetchGeneratedDocs()
    } finally {
      setGenDocBusy(false)
    }
  }

  useEffect(() => {
    if (tab === "users") fetchUsers()
    if (tab === "capabilities") fetchCapabilities()
    if (tab === "compliance") fetchCompliance()
    if (tab === "customers") { fetchAssignments(); fetchBusinessOptions(); fetchMovePartners() }
    if (tab === "activity") fetchActivity()
    if (tab === "guides" || tab === "docs") fetchResources()
    if (tab === "docs") fetchBadgeKit()
    if (tab === "docs") fetchGeneratedDocs()
    if (tab === "workorders") { fetchWorkOrders(); fetchAssignments() }
    if (tab === "capabilities") fetchCertifications()
    if (tab === "leads") fetchQuoteRequests()
    if (["leads", "onboarding", "support", "commissions", "performance"].includes(tab)) fetch360()
  }, [tab])

  async function updatePartner(e: React.FormEvent) {
    e.preventDefault()
    setMessage("")
    const body: Record<string, unknown> = {
      display_name: (partner?.display_name as string) || "",
      public_email: partner?.public_email,
      public_phone: partner?.public_phone,
      public_address: partner?.public_address,
      service_areas: partner?.service_areas,
      website: partner?.website,
      city: partner?.city,
      state: partner?.state,
      country: partner?.country,
    }
    const res = await fetch(`/api/admin/partners/${partnerId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
    const data = await res.json()
    setMessage(data.success ? "Partner updated." : data.error || "Update failed.")
    if (data.success) { setEditingDetails(false); fetchOverview() }
  }

  async function manageInvitation(invitationId: string, method: "PATCH" | "DELETE") {
    if (invitationBusy) return
    setInvitationBusy(true)
    setMessage("")
    try {
      const response = await fetch(`/api/admin/partners/${partnerId}/invitations/${invitationId}`, { method })
      const result = await response.json()
      setMessage(!response.ok ? result.error || "Invitation action failed." : method === "DELETE" ? "Invitation revoked." : result.emailSent ? "Invitation resent by email." : "Invitation refreshed, but email delivery failed. Check Email Logs and retry.")
      await fetchUsers()
    } catch { setMessage("Invitation action failed. Please retry.") }
    finally { setInvitationBusy(false) }
  }

  async function inviteUser(e: React.FormEvent) {
    e.preventDefault()
    const res = await fetch(`/api/admin/partners/${partnerId}/users`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(invite),
    })
    const data = await res.json()
    setMessage(data.success ? (data.emailSent ? "Invitation sent." : "Invitation created, but email failed. Use Resend below after checking Email Logs.") : data.error || "Failed to invite user.")
    if (data.success) { setInvite({ fullName: "", email: "", role: "PARTNER_MANAGER" }); fetchUsers() }
  }

  async function updatePartnerUserEmail(userId: string, currentEmail: string) {
    const email = (userEmailEdits[userId] ?? currentEmail).trim()
    const res = await fetch(`/api/admin/partners/${partnerId}/users/${userId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    })
    const data = await res.json()
    setMessage(data.success ? "Partner login email updated." : data.error || "Failed to update login email.")
    if (data.success) fetchUsers()
  }

  async function grantCapability() {
    const res = await fetch(`/api/admin/partners/${partnerId}/capabilities`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ capability: capabilityToGrant }),
    })
    const data = await res.json()
    setMessage(data.success ? "Capability granted." : data.error || "Failed.")
    if (data.success) fetchCapabilities()
  }

  async function revokeCapability(cap: string) {
    const res = await fetch(`/api/admin/partners/${partnerId}/capabilities?capability=${encodeURIComponent(cap)}`, { method: "DELETE" })
    const data = await res.json()
    setMessage(data.success ? "Capability revoked." : data.error || "Failed.")
    if (data.success) fetchCapabilities()
  }

  async function requestDocument() {
    const res = await fetch(`/api/admin/partners/${partnerId}/compliance`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ documentType: docType }),
    })
    const data = await res.json()
    setMessage(data.success ? "Document requested." : data.error || "Failed.")
    if (data.success) fetchCompliance()
  }

  async function reviewComplianceDoc(docId: string) {
    setReviewing(true)
    setMessage("")
    try {
      const res = await fetch(`/api/admin/partners/${partnerId}/compliance`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ docId, status: reviewStatus, notes: reviewNotes }),
      })
      const data = await res.json()
      if (data.success) {
        setMessage(`Document marked ${enumLabel(reviewStatus.toLowerCase())}.`)
        setReviewDocId(null)
        setReviewNotes("")
        fetchCompliance()
      } else {
        setMessage(data.error || "Failed.")
      }
    } finally {
      setReviewing(false)
    }
  }

  async function searchBusinesses() {
    await fetchBusinessOptions(businessQuery.trim())
  }

  async function assignBusiness(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedBusiness) return
    const res = await fetch(`/api/admin/partners/${partnerId}/assignments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        businessId: selectedBusiness.id,
        relationshipType,
        accessLevel,
      }),
    })
    const data = await res.json()
    setMessage(data.success ? "Assignment created." : data.error || "Failed.")
    if (data.success) { setSelectedBusiness(null); setBusinessQuery(""); setBusinessResults([]); fetchAssignments() }
  }

  async function revokeAssignment(assignmentId: string) {
    const res = await fetch(`/api/admin/partners/${partnerId}/assignments?assignmentId=${assignmentId}`, { method: "DELETE" })
    const data = await res.json()
    if (data.success) { setMessage("Assignment revoked."); fetchAssignments() }
    else setMessage(data.error || "Failed.")
  }

  async function changeAssignmentStatus(assignmentId: string, action: "suspend" | "restore") {
    const res = await fetch(`/api/admin/partners/${partnerId}/assignments`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assignmentId, action }),
    })
    const data = await res.json()
    setMessage(data.success ? (action === "suspend" ? "Customer access suspended." : "Customer access restored.") : data.error || "Failed.")
    if (data.success) fetchAssignments()
  }

  async function moveAssignment(assignmentId: string) {
    const targetPartnerId = moveTarget[assignmentId]
    const res = await fetch(`/api/admin/partners/${partnerId}/assignments`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assignmentId, action: "move", targetPartnerId: targetPartnerId || null }),
    })
    const data = await res.json()
    setMessage(data.success ? (targetPartnerId ? "Customer moved to the selected partner." : "Customer moved back to MartPoint.") : data.error || "Failed.")
    if (data.success) { setMoveTarget({ ...moveTarget, [assignmentId]: "" }); fetchAssignments() }
  }

  async function approveRequest(requestId: string, action: "approve" | "reject") {
    const res = await fetch(`/api/admin/partners/${partnerId}/profile-updates`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requestId, action }),
    })
    const data = await res.json()
    if (data.success) { setMessage(`Request ${action}d.`); fetchOverview() }
    else setMessage(data.error || "Failed.")
  }

  async function uploadDocFile() {
    if (!docFile) return
    setDocUploading(true)
    setMessage("")
    try {
      const fd = new FormData()
      fd.append("file", docFile)
      const res = await fetch("/api/admin/partner-resources/upload", { method: "POST", body: fd })
      const data = await res.json()
      if (res.ok) {
        setDocForm((prev) => ({ ...prev, storagePath: data.storagePath }))
        setMessage("File uploaded. You can now share the document.")
      } else {
        setMessage(data.error || "Upload failed.")
      }
    } finally {
      setDocUploading(false)
    }
  }

  async function shareDoc(e: React.FormEvent) {
    e.preventDefault()
    if (!docForm.title || !docForm.category) {
      setMessage("Title and category are required.")
      return
    }
    if (!docForm.storagePath && !docForm.externalUrl) {
      setMessage("Upload a file or provide an external URL.")
      return
    }
    setDocSaving(true)
    setMessage("")
    try {
      const res = await fetch("/api/admin/partner-resources", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: docForm.title,
          description: docForm.description,
          category: docForm.category,
          visibility: "PARTNER",
          partnerId,
          storagePath: docForm.storagePath || undefined,
          externalUrl: docForm.externalUrl || undefined,
          active: true,
        }),
      })
      const data = await res.json()
      if (data.success) {
        setMessage("Document shared with this partner.")
        setDocForm({ title: "", description: "", category: "", externalUrl: "", storagePath: "" })
        setDocFile(null)
        setShowDocForm(false)
        fetchResources()
      } else {
        setMessage(data.error || "Failed to share document.")
      }
    } finally {
      setDocSaving(false)
    }
  }

  async function removeResource(id: string) {
    if (!confirm("Delete this document?")) return
    const res = await fetch(`/api/admin/partner-resources?id=${encodeURIComponent(id)}`, { method: "DELETE" })
    if (res.ok) { setMessage("Document deleted."); fetchResources() }
  }

  async function fetchBadgeKit() {
    setBadgeLoadError("")
    try {
      const res = await fetch(`/api/admin/partners/${partnerId}/badge-kit`)
      const data = await res.json()
      if (data.error) {
        setBadgeKit({ tier: null, issuedAt: null, stats: { impressions: 0, clicks: 0 } })
        setBadgeLoadError(data.error)
        return
      }
      setBadgeKit(data)
      if (data.badgeSchemaMissing) setBadgeLoadError("Badge kit database migration (045) has not been applied yet.")
      if (data.tier) setBadgeTierSel(data.tier as PartnerBadgeTier)
    } catch {
      setBadgeKit({ tier: null, issuedAt: null, stats: { impressions: 0, clicks: 0 } })
      setBadgeLoadError("Could not load badge kit status.")
    }
  }

  async function saveBadgeKit() {
    setBadgeSaving(true)
    setMessage("")
    try {
      const res = await fetch(`/api/admin/partners/${partnerId}/badge-kit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tier: badgeTierSel, partnerType: badgePartnerType || badgeTypes[0] }),
      })
      const data = await res.json()
      if (data.success) {
        setMessage("Badge kit issued — it now appears in the partner's documents and Badge Kit page.")
        fetchBadgeKit()
        fetchResources()
      } else {
        setMessage(data.error || "Failed to generate badge kit.")
      }
    } finally {
      setBadgeSaving(false)
    }
  }

  async function revokeBadgeKit() {
    if (!confirm("Revoke this partner's badge kit? The kit is removed from their documents and the Badge Kit page is disabled.")) return
    setBadgeSaving(true)
    try {
      const res = await fetch(`/api/admin/partners/${partnerId}/badge-kit`, { method: "DELETE" })
      if (res.ok) {
        setMessage("Badge kit revoked.")
        fetchBadgeKit()
        fetchResources()
      }
    } finally {
      setBadgeSaving(false)
    }
  }

  if (loading || !partner) {
    return <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
  }

  const visibleTabs = relevantPartnerTabs(capabilities as PartnerOrgCapability[])
  const perf = (d360?.performance as Record<string, unknown> | null) || null
  const complianceStatus = (perf?.complianceStatus as string) || "NOT_REQUIRED"
  const location = [partner.city, partner.state, partner.country].filter(Boolean).join(", ")

  function money(amount: unknown, currency = "NGN"): string {
    try {
      return new Intl.NumberFormat("en-NG", { style: "currency", currency, maximumFractionDigits: 0 }).format(Number(amount) || 0)
    } catch {
      return `${currency} ${Number(amount || 0).toLocaleString()}`
    }
  }

  function th(label: string, right = false) {
    return <th className={`px-3 py-2 font-medium ${right ? "text-right" : "text-left"}`}>{label}</th>
  }

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/partners" className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="w-4 h-4 mr-1" /> Back to Partners</Link>
        <div className="flex items-center justify-between mt-2">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">{(partner.business_name as string) || (partner.display_name as string)}</h2>
            <p className="text-muted-foreground text-sm font-mono">{partner.partner_id as string} · {partner.partner_type as string}</p>
          </div>
          <span className={`text-[10px] uppercase px-2 py-1 rounded font-medium ${(partner.status as string) === "ACTIVE" ? "bg-green-100 text-green-800" : "bg-amber-50 text-amber-700"}`}>{enumLabel(partner.status as string)}</span>
        </div>
      </div>

      {message && <p className={`text-sm ${message.includes(".") && !message.includes("Failed") && !message.includes("failed") ? "text-green-600" : "text-red-500"}`}>{message}</p>}

      <div className="flex gap-2 border-b border-border pb-2 flex-wrap">
        {visibleTabs.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-3 py-1.5 text-sm font-medium rounded-md ${tab === t ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}
          >
            {TAB_LABELS[t] || t}
          </button>
        ))}
      </div>

      {tab === "email" && <PartnerEmailTab key={partnerId} partnerId={partnerId} name={String(partner.business_name || partner.display_name || "partner")} />}

      {tab === "overview" && (
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle className="text-sm font-medium">Partner 360</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
                <div><p className="text-xs text-muted-foreground">Business Name</p><p className="font-medium">{(partner.business_name as string) || "—"}</p></div>
                <div><p className="text-xs text-muted-foreground">Partner ID</p><p className="font-mono">{(partner.partner_id as string) || "—"}</p></div>
                <div><p className="text-xs text-muted-foreground">Type</p><p>{(partner.partner_type as string) || "—"}</p></div>
                <div><p className="text-xs text-muted-foreground">Status</p><p>{(partner.status as string) || "—"}</p></div>
                <div><p className="text-xs text-muted-foreground">Partner Since</p><p>{partner.partner_since ? new Date(partner.partner_since as string).toLocaleDateString() : "—"}</p></div>
                <div><p className="text-xs text-muted-foreground">Location</p><p>{location || "—"}</p></div>
                <div>
                  <p className="text-xs text-muted-foreground">Capabilities</p>
                  <div className="flex flex-wrap gap-1 mt-0.5">
                    {capabilities.length === 0 ? <span>—</span> : capabilities.map((c) => (
                      <span key={c} className="text-[10px] uppercase px-1.5 py-0.5 rounded-full bg-retail-soft text-retail">{ORG_CAPABILITY_LABELS[c as PartnerOrgCapability] || c}</span>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Compliance Status</p>
                  <span className={`text-[10px] uppercase px-1.5 py-0.5 rounded-full ${complianceStatus === "COMPLIANT" ? "bg-green-100 text-green-800" : complianceStatus === "ATTENTION" ? "bg-red-50 text-red-700" : complianceStatus === "PENDING" ? "bg-amber-50 text-amber-700" : "bg-gray-50 text-gray-500"}`}>
                    {enumLabel(complianceStatus)}
                  </span>
                </div>
              </div>

              <div className="border-t border-border pt-4">
                <p className="text-xs font-medium text-muted-foreground mb-2">Operational Summary</p>
                {loading360 && !perf ? (
                  <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
                ) : perf ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                    {(perf.hasLeadCapability as boolean) && (
                      <>
                        <div><p className="text-xs text-muted-foreground">Leads</p><p className="font-medium">{perf.leadsRegistered as number} ({perf.protectedLeads as number} protected)</p></div>
                        <div><p className="text-xs text-muted-foreground">Won Businesses</p><p className="font-medium">{perf.wonBusinesses as number}</p></div>
                      </>
                    )}
                    {(perf.hasCustomerCapability as boolean) && (
                      <div><p className="text-xs text-muted-foreground">Customers</p><p className="font-medium">{perf.assignedCustomers as number}</p></div>
                    )}
                    {(perf.hasImplementationCapability as boolean) && (
                      <div><p className="text-xs text-muted-foreground">Onboarding</p><p className="font-medium">{perf.onboardingCompleted as number}/{perf.onboardingTotal as number} completed</p></div>
                    )}
                    {(perf.hasSupportCapability as boolean) && (
                      <div><p className="text-xs text-muted-foreground">Support</p><p className="font-medium">{perf.supportTicketsHandled as number} tickets · {perf.escalations as number} escalations</p></div>
                    )}
                    {(perf.hasCommercialCapability as boolean) && (
                      <>
                        <div><p className="text-xs text-muted-foreground">Attributed Revenue</p><p className="font-medium">{money(perf.attributedRevenue, perf.currency as string)}</p></div>
                        <div><p className="text-xs text-muted-foreground">Commission</p><p className="font-medium">{money(perf.commissionEarned, perf.currency as string)} earned · {money(perf.commissionPaid, perf.currency as string)} paid</p></div>
                      </>
                    )}
                    <div><p className="text-xs text-muted-foreground">Outstanding Actions</p><p className="font-medium">{pendingRequests.length} profile request{pendingRequests.length === 1 ? "" : "s"}</p></div>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No performance data.</p>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-medium">Partner Details</CardTitle>
                {!editingDetails && (
                  <Button size="sm" variant="outline" onClick={() => setEditingDetails(true)}>
                    <Settings className="w-3.5 h-3.5 mr-1" /> Edit
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent>
              {editingDetails ? (
                <form onSubmit={updatePartner} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {[
                    { label: "Display Name", key: "display_name" },
                    { label: "Public Email", key: "public_email" },
                    { label: "Public Phone", key: "public_phone" },
                    { label: "Public Address", key: "public_address" },
                    { label: "Service Areas (comma-separated)", key: "service_areas" },
                    { label: "Website", key: "website" },
                  ].map((f) => (
                    <div key={f.key}>
                      <label className="block text-xs font-medium mb-1">{f.label}</label>
                      <input
                        value={(partner[f.key] as string) || ""}
                        onChange={(e) => setPartner({ ...partner, [f.key]: e.target.value })}
                        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      />
                    </div>
                  ))}
                  <LocationFields
                    country={(partner.country as string) || ""}
                    state={(partner.state as string) || ""}
                    city={(partner.city as string) || ""}
                    onChange={(vals) => setPartner((prev) => ({ ...prev, ...vals }))}
                    inputClassName="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  />
                  <div className="sm:col-span-2 flex gap-2">
                    <Button type="submit"><Check className="w-4 h-4 mr-2" /> Save Changes</Button>
                    <Button type="button" variant="outline" onClick={() => { setEditingDetails(false); fetchOverview() }}>Cancel</Button>
                  </div>
                </form>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-sm">
                  {[
                    { label: "Display Name", value: partner.display_name as string },
                    { label: "Public Email", value: partner.public_email as string },
                    { label: "Public Phone", value: partner.public_phone as string },
                    { label: "Public Address", value: partner.public_address as string },
                    { label: "Service Areas", value: partner.service_areas as string },
                    { label: "Website", value: partner.website as string },
                    { label: "Country", value: partner.country as string },
                    { label: "State", value: partner.state as string },
                    { label: "City", value: partner.city as string },
                  ].map((f) => (
                    <div key={f.label}>
                      <p className="text-xs text-muted-foreground">{f.label}</p>
                      <p className="font-medium break-words">{f.value || "—"}</p>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {pendingRequests.length > 0 && (
            <Card>
              <CardHeader><CardTitle className="text-sm font-medium">Pending Profile Update Requests</CardTitle></CardHeader>
              <CardContent>
                {pendingRequests.map((r) => (
                  <div key={r.id as string} className="flex items-center justify-between p-3 border-b border-border last:border-0">
                    <div className="text-sm">
                      <span className="font-medium">{new Date(r.created_at as string).toLocaleDateString()}</span>
                      <span className="text-muted-foreground ml-2">{Object.keys((r.changes as Record<string, unknown>) || {}).join(", ")}</span>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" onClick={() => approveRequest(r.id as string, "approve")}><Check className="w-3.5 h-3.5" /></Button>
                      <Button size="sm" variant="outline" onClick={() => approveRequest(r.id as string, "reject")}><X className="w-3.5 h-3.5" /></Button>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          <PartnerStandingPanel
            partnerId={partnerId}
            status={String(partner.status || "")}
            partnerType={String(partner.partner_type || "")}
            canDecide={referralAdminCan(role, "partner:suspend")}
            onChanged={() => { void fetchOverview() }}
          />
        </div>
      )}

      {tab === "users" && (
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle className="text-sm font-medium flex items-center gap-2"><Users className="w-4 h-4" /> Invite Partner User</CardTitle></CardHeader>
            <CardContent>
              <form onSubmit={inviteUser} className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <input placeholder="Full Name" value={invite.fullName} onChange={(e) => setInvite({ ...invite, fullName: e.target.value })} required className="rounded-md border border-input bg-background px-3 py-2 text-sm" />
                <input type="email" placeholder="Email" value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value })} required className="rounded-md border border-input bg-background px-3 py-2 text-sm" />
                <select value={invite.role} onChange={(e) => setInvite({ ...invite, role: e.target.value as PartnerUserRole })} className="rounded-md border border-input bg-background px-3 py-2 text-sm">
                  {PARTNER_USER_ROLES.map((r) => <option key={r} value={r}>{PARTNER_ROLE_LABELS[r]}</option>)}
                </select>
                <div className="sm:col-span-3"><Button type="submit">Send Invitation</Button></div>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-sm font-medium">Users</CardTitle></CardHeader>
            <CardContent>
              {(users || []).length === 0 ? <p className="text-sm text-muted-foreground">No users.</p> : (
                <div className="space-y-2">
                  {users.map((u: Record<string, unknown>) => (
                    <div key={u.id as string} className="flex items-center justify-between gap-4 text-sm p-2 border-b border-border last:border-0">
                      <div className="min-w-0 flex-1">
                        <p>{u.fullName as string} · {roleLabel(u.role as string)}</p>
                        <input
                          type="email"
                          value={userEmailEdits[u.id as string] ?? (u.email as string) ?? ""}
                          onChange={(e) => setUserEmailEdits((prev) => ({ ...prev, [u.id as string]: e.target.value }))}
                          className="mt-1 w-full max-w-sm rounded-md border border-input bg-background px-2 py-1 text-xs"
                          aria-label={`Login email for ${u.fullName as string}`}
                        />
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Button size="sm" variant="outline" onClick={() => updatePartnerUserEmail(u.id as string, u.email as string)}>Save email</Button>
                        <span className={`text-[10px] uppercase px-1.5 py-0.5 rounded-full ${u.status === "ACTIVE" ? "bg-green-50 text-green-700" : "bg-amber-50 text-amber-700"}`}>{enumLabel(u.status as string)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-sm font-medium">Invitations</CardTitle></CardHeader>
            <CardContent>
              {invitations.filter((i: Record<string, unknown>) => !(i.accepted_at as string) && !(i.revoked_at as string)).length === 0 ? <p className="text-sm text-muted-foreground">No pending invitations.</p> : (
                <div className="space-y-2">
                  {invitations.filter((i: Record<string, unknown>) => !(i.accepted_at as string) && !(i.revoked_at as string)).map((i: Record<string, unknown>) => (
                    <div key={i.id as string} className="flex items-center justify-between text-sm p-2 border-b border-border last:border-0">
                      <span>{(i.fullName as string) || (i.email as string)} · {roleLabel(i.role as string)} · Expires {new Date(i.expires_at as string).toLocaleDateString()}</span>
                      <div className="flex gap-2">
                        <Button size="sm" variant="outline" disabled={invitationBusy} onClick={() => void manageInvitation(String(i.id), "PATCH")}>Resend</Button>
                        <Button size="sm" variant="outline" disabled={invitationBusy} onClick={() => void manageInvitation(String(i.id), "DELETE")}>Revoke</Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "capabilities" && (
        <Card>
          <CardHeader><CardTitle className="text-sm font-medium flex items-center gap-2"><Shield className="w-4 h-4" /> Capabilities</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="flex gap-2">
              <select value={capabilityToGrant} onChange={(e) => setCapabilityToGrant(e.target.value as PartnerOrgCapability)} className="rounded-md border border-input bg-background px-3 py-2 text-sm">
                {CAPABILITIES.map((c) => <option key={c} value={c}>{ORG_CAPABILITY_LABELS[c]}</option>)}
              </select>
              <Button onClick={grantCapability}>Grant Capability</Button>
            </div>
            <div className="space-y-2">
              {capabilities.length === 0 ? <p className="text-sm text-muted-foreground">No capabilities granted.</p> : capabilities.map((c) => (
                <div key={c} className="flex items-center justify-between text-sm p-2 border-b border-border last:border-0">
                  <span>{ORG_CAPABILITY_LABELS[c as PartnerOrgCapability]}</span>
                  <Button size="sm" variant="outline" onClick={() => revokeCapability(c)}>Revoke</Button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {tab === "capabilities" && (
        <Card>
          <CardHeader><CardTitle className="text-sm font-medium flex items-center gap-2"><BadgeCheck className="w-4 h-4" /> Certifications</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={saveCertification} className="space-y-3">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <select value={certForm.status} onChange={(e) => setCertForm({ ...certForm, status: e.target.value })} className="rounded-md border border-input bg-background px-3 py-2 text-sm">
                  {["CANDIDATE", "TRAINING", "ASSESSMENT", "SUPERVISED", "CERTIFIED", "EXPIRED", "REVOKED"].map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                <input className="rounded-md border border-input bg-background px-3 py-2 text-sm" placeholder="Score %" value={certForm.score} onChange={(e) => setCertForm({ ...certForm, score: e.target.value })} />
                <input className="rounded-md border border-input bg-background px-3 py-2 text-sm" placeholder="Assessor" value={certForm.assessor} onChange={(e) => setCertForm({ ...certForm, assessor: e.target.value })} />
                <input className="rounded-md border border-input bg-background px-3 py-2 text-sm" type="date" value={certForm.expiresAt} onChange={(e) => setCertForm({ ...certForm, expiresAt: e.target.value })} />
              </div>
              <input className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" placeholder="Restrictions (optional)" value={certForm.restrictions} onChange={(e) => setCertForm({ ...certForm, restrictions: e.target.value })} />
              <Button size="sm" type="submit">Record certification</Button>
            </form>
            <div className="space-y-2">
              {certifications.length === 0 ? <p className="text-sm text-muted-foreground">No certification records.</p> : certifications.map((c) => (
                <div key={c.id as string} className="flex items-center justify-between text-sm p-2 border-b border-border last:border-0">
                  <span>
                    {c.programme as string}
                    <span className="text-muted-foreground">
                      {c.score != null ? ` · ${c.score}%` : ""}
                      {c.expires_at ? ` · expires ${new Date(c.expires_at as string).toLocaleDateString()}` : ""}
                      {c.restrictions ? ` · ${c.restrictions as string}` : ""}
                    </span>
                  </span>
                  <span className={`text-[10px] uppercase px-1.5 py-0.5 rounded-full ${c.status === "CERTIFIED" ? "bg-green-100 text-green-800" : c.status === "EXPIRED" || c.status === "REVOKED" ? "bg-red-50 text-red-700" : "bg-blue-50 text-blue-700"}`}>{enumLabel(c.status as string)}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {tab === "compliance" && (
        <Card>
          <CardHeader><CardTitle className="text-sm font-medium flex items-center gap-2"><FileText className="w-4 h-4" /> Compliance</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {complianceScoreData && (
              <div className="rounded-md border border-border p-4">
                <div className="flex items-center justify-between text-sm mb-2">
                  <span className="font-medium">{complianceScoreData.label as string}</span>
                  <span className={`font-semibold ${complianceScoreData.status === "COMPLIANT" ? "text-green-700" : complianceScoreData.status === "ATTENTION" ? "text-red-700" : "text-amber-700"}`}>
                    {((complianceScoreData.score as number | null) ?? 100)}%
                  </span>
                </div>
                <div className="h-2 bg-muted rounded-full overflow-hidden">
                  <div
                    className={`h-full ${complianceScoreData.status === "COMPLIANT" ? "bg-green-600" : complianceScoreData.status === "ATTENTION" ? "bg-red-500" : "bg-amber-500"}`}
                    style={{ width: `${((complianceScoreData.score as number | null) ?? 100)}%` }}
                  />
                </div>
                <p className="text-xs text-muted-foreground mt-2">{complianceScoreData.interpretation as string}</p>
              </div>
            )}

            <div className="flex gap-2">
              <input value={docType} onChange={(e) => setDocType(e.target.value)} placeholder="Document type" className="rounded-md border border-input bg-background px-3 py-2 text-sm" />
              <Button onClick={requestDocument}>Request Document</Button>
            </div>

            <div className="space-y-2">
              {documents.length === 0 ? <p className="text-sm text-muted-foreground">No documents.</p> : documents.map((d: Record<string, unknown>) => (
                <div key={(d.id as string)} className="rounded-md border border-border p-3 space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium">{(d.document_type as string)}</span>
                    <span className={`text-[10px] uppercase px-1.5 py-0.5 rounded-full font-medium ${(d.verification_status as string) === "VERIFIED" || (d.verification_status as string) === "APPROVED" ? "bg-green-100 text-green-700" : (d.verification_status as string) === "REJECTED" || (d.verification_status as string) === "EXPIRED" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700"}`}>
                      {enumLabel(String((d.verification_status as string)))}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">{(d.original_filename as string) || "—"} · {(d.uploaded_at as string) ? new Date((d.uploaded_at as string)).toLocaleString() : "Not submitted"}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    {(d.signedUrl as string | null) && (
                      <a href={((d.signedUrl as string | null) || "")} target="_blank" rel="noopener noreferrer">
                        <Button size="sm" variant="outline"><Download className="w-3.5 h-3.5 mr-1" /> View</Button>
                      </a>
                    )}
                    {(d.verification_status as string) !== "VERIFIED" && (d.verification_status as string) !== "APPROVED" && (d.verification_status as string) !== "REQUESTED" && (
                      <Button size="sm" variant="outline" onClick={() => { setReviewDocId((d.id as string)); setReviewStatus("VERIFIED"); setReviewNotes((d.notes as string | null) || "") }}>Review</Button>
                    )}
                  </div>
                  {reviewDocId === (d.id as string) && (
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
                        <Button size="sm" onClick={() => reviewComplianceDoc((d.id as string))} disabled={reviewing}>{reviewing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />} Save</Button>
                        <Button size="sm" variant="outline" onClick={() => setReviewDocId(null)}><X className="w-3.5 h-3.5" /> Cancel</Button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {tab === "assessments" && <PartnerAssignments partnerId={partnerId} />}

      {tab === "guides" && (
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-medium flex items-center gap-2"><BookOpen className="w-4 h-4" /> Guides & Shared Resources</CardTitle>
              <Link href="/admin/partners/resources"><Button size="sm" variant="outline">Manage Resources</Button></Link>
            </div>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground mb-4">Guides and materials visible to this partner based on visibility rules (all partners, partner type, or capabilities). Use Manage Resources to add or edit shared content.</p>
            {sharedResources.length === 0 ? <p className="text-sm text-muted-foreground">No shared guides visible to this partner.</p> : (
              <div className="space-y-2">
                {sharedResources.map((r) => (
                  <div key={r.id as string} className="flex items-start justify-between p-3 border-b border-border last:border-0 gap-3">
                    <div className="flex-1">
                      <p className="text-sm font-medium">{r.title as string}</p>
                      <p className="text-xs text-muted-foreground">{r.category as string} · {(r.visibility as string) || "ALL"}</p>
                      {!!r.description && <p className="text-xs text-muted-foreground mt-1">{r.description as string}</p>}
                    </div>
                    {!!r.signedUrl && (
                      <a href={r.signedUrl as string} target="_blank" rel="noopener noreferrer">
                        <Button size="sm" variant="outline"><Download className="w-3.5 h-3.5" /></Button>
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {tab === "docs" && (
        <div className="space-y-6">
        {(partner.application_id as string | null) ? (
          <AgreementForm applicationId={partner.application_id as string} onGenerated={fetchResources} />
        ) : (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium flex items-center gap-2"><FileText className="w-4 h-4" /> Partner Agreement</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">No application is linked to this partner, so an agreement cannot be generated from here.</p>
            </CardContent>
          </Card>
        )}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium flex items-center gap-2"><BadgeCheck className="w-4 h-4" /> Partner Badge Kit</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-muted-foreground">Issue an official verification badge. The kit — embeddable HTML snippets and PNG artwork for horizontal &amp; vertical badges — appears in the partner portal under Badge Kit and in Resources → Your documents.</p>
            {badgeLoadError && <p className="text-xs text-red-600">{badgeLoadError}</p>}
            {badgeKit === null ? (
              <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
            ) : (
              <>
                {badgeKit.tier ? (
                  <p className="text-sm">
                    <span className="font-medium">Issued: {PARTNER_BADGE_TIER_LABELS[badgeKit.tier as PartnerBadgeTier] || badgeKit.tier}</span>
                    {badgeKit.issuedAt && <span className="text-muted-foreground"> · {new Date(badgeKit.issuedAt).toLocaleDateString()}</span>}
                    <span className="text-muted-foreground"> · {badgeKit.stats.impressions} impressions · {badgeKit.stats.clicks} clicks</span>
                  </p>
                ) : (
                  <p className="text-sm text-muted-foreground">No badge issued yet.</p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <select aria-label="Partner Type for badge" value={badgePartnerType || badgeTypes[0] || ""} onChange={(e) => setBadgePartnerType(e.target.value as GradedPartnerType)} className="rounded-md border border-input bg-background px-3 py-2 text-sm">
                    <option value="" disabled>Select Partner Type</option>
                    {badgeTypes.map((type) => <option key={type} value={type}>{GRADED_PARTNER_TYPE_LABEL[type]}</option>)}
                  </select>
                  <select value={badgeTierSel} onChange={(e) => setBadgeTierSel(e.target.value as PartnerBadgeTier | "")} className="rounded-md border border-input bg-background px-3 py-2 text-sm">
                    <option value="">Select formally awarded grade</option>
                    {PARTNER_BADGE_TIERS.map((t) => <option key={t} value={t}>{PARTNER_BADGE_TIER_LABELS[t]}</option>)}
                  </select>
                  <Button size="sm" onClick={saveBadgeKit} disabled={badgeSaving || !badgeTierSel || !badgeTypes.length}>
                    {badgeSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : badgeKit.tier ? "Update Badge Kit" : "Generate Badge Kit"}
                  </Button>
                  {badgeKit.tier && <Button size="sm" variant="outline" onClick={revokeBadgeKit} disabled={badgeSaving}>Revoke</Button>}
                </div>
              </>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-medium flex items-center gap-2"><FileText className="w-4 h-4" /> Partner Documents</CardTitle>
              {!showDocForm && <Button size="sm" onClick={() => setShowDocForm(true)}><Plus className="w-4 h-4 mr-1" /> Share Document</Button>}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-xs text-muted-foreground">Private documents for this partner only — agreements, policies, certificates, QR codes, logos. They appear in the partner portal under Resources → Your documents.</p>

            {showDocForm && (
              <form onSubmit={shareDoc} className="rounded-md border border-border p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input placeholder="Title" value={docForm.title} onChange={(e) => setDocForm({ ...docForm, title: e.target.value })} required className="rounded-md border border-input bg-background px-3 py-2 text-sm" />
                  <select value={docForm.category} onChange={(e) => setDocForm({ ...docForm, category: e.target.value })} required className="rounded-md border border-input bg-background px-3 py-2 text-sm">
                    <option value="">Select category</option>
                    {DOC_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <textarea placeholder="Description (optional)" value={docForm.description} onChange={(e) => setDocForm({ ...docForm, description: e.target.value })} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" rows={2} />
                <input placeholder="External URL (optional — or upload a file below)" value={docForm.externalUrl} onChange={(e) => setDocForm({ ...docForm, externalUrl: e.target.value })} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" />
                <div className="rounded-md border border-border p-3 space-y-2">
                  <p className="text-xs font-medium">Upload file</p>
                  <div className="flex items-center gap-2">
                    <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.zip" onChange={(e) => setDocFile(e.target.files?.[0] || null)} className="text-sm flex-1" />
                    <Button type="button" size="sm" variant="outline" onClick={uploadDocFile} disabled={docUploading || !docFile}>
                      {docUploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UploadCloud className="w-3.5 h-3.5" />} Upload
                    </Button>
                  </div>
                  {docForm.storagePath && <p className="text-xs text-green-700">File uploaded: {docForm.storagePath}</p>}
                  <p className="text-xs text-muted-foreground">PDF, image, Word, ZIP. Max 10 MB.</p>
                </div>
                <div className="flex gap-2">
                  <Button type="submit" size="sm" disabled={docSaving}>{docSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Share Document"}</Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => setShowDocForm(false)}>Cancel</Button>
                </div>
              </form>
            )}

            {personalDocs.length === 0 ? <p className="text-sm text-muted-foreground">No documents shared with this partner yet.</p> : (
              <div className="space-y-2">
                {personalDocs.map((r) => (
                  <div key={r.id as string} className="flex items-start justify-between p-3 border-b border-border last:border-0 gap-3">
                    <div className="flex-1">
                      <p className="text-sm font-medium">{r.title as string}</p>
                      <p className="text-xs text-muted-foreground">{r.category as string}{r.active === false ? " · inactive" : ""}</p>
                      {!!r.description && <p className="text-xs text-muted-foreground mt-1">{r.description as string}</p>}
                    </div>
                    <div className="flex items-center gap-2">
                      {!!r.signedUrl && (
                        <a href={r.signedUrl as string} target="_blank" rel="noopener noreferrer">
                          <Button size="sm" variant="outline"><Download className="w-3.5 h-3.5" /></Button>
                        </a>
                      )}
                      <Button size="sm" variant="outline" onClick={() => removeResource(r.id as string)}><Trash2 className="w-3.5 h-3.5" /></Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium flex items-center gap-2"><FileText className="w-4 h-4" /> Generated Records</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-xs text-muted-foreground">
              The signed Partner Agreement is issued as one PDF containing only the approved Partner Type schedules.
              Implementation data-processing terms and approved Technology scope stay inside that agreement. Work
              Orders are issued for approved customer projects; statements and operational records are generated
              when those activities occur. Partners see issued records in their portal under Documents.
            </p>
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <p className="text-[11px] text-muted-foreground mb-1">Commission statement period (optional)</p>
                <div className="flex items-center gap-1">
                  <input type="date" value={stmtPeriod.from} onChange={(e) => setStmtPeriod({ ...stmtPeriod, from: e.target.value })} className="rounded-md border border-input bg-background px-2 py-1.5 text-xs" />
                  <span className="text-xs text-muted-foreground">to</span>
                  <input type="date" value={stmtPeriod.to} onChange={(e) => setStmtPeriod({ ...stmtPeriod, to: e.target.value })} className="rounded-md border border-input bg-background px-2 py-1.5 text-xs" />
                </div>
              </div>
              <Button size="sm" variant="outline" disabled={genDocBusy} onClick={() => generateDoc("COMMISSION_STATEMENT", { from: stmtPeriod.from || null, to: stmtPeriod.to || null })}>
                {genDocBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : null} Commission Statement
              </Button>
              <Button size="sm" variant="outline" disabled={genDocBusy} onClick={() => generateDoc("IMPLEMENTATION_FEE_STATEMENT")}>
                Fee Statement
              </Button>
              <Button size="sm" variant="outline" disabled={genDocBusy} onClick={() => generateDoc("ACTIVATION_CONFIRMATION")}>
                Reissue Activation Confirmation
              </Button>
            </div>
            {genDocs.length === 0 ? (
              <p className="text-sm text-muted-foreground">No generated records yet.</p>
            ) : (
              <div className="space-y-2">
                {genDocs.map((d) => (
                  <div key={d.id as string} className="flex items-start justify-between p-3 border-b border-border last:border-0 gap-3">
                    <div className="flex-1">
                      <p className="text-sm font-medium">{d.title as string}</p>
                      <p className="text-xs text-muted-foreground">
                        {d.agreementRevisionId ? `${d.agreementRevisionId as string} · ` : ""}{d.documentId as string} · {d.typeLabel as string} · template v{d.templateVersion as string} · {new Date(d.generatedAt as string).toLocaleDateString()}
                        {d.acknowledgedAt ? ` · acknowledged ${new Date(d.acknowledgedAt as string).toLocaleDateString()}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`text-[10px] uppercase px-1.5 py-0.5 rounded-full ${d.status === "ACCEPTED" || d.status === "SIGNED" ? "bg-green-50 text-green-700" : "bg-blue-50 text-blue-700"}`}>{enumLabel(d.status as string)}</span>
                      {!!d.signedUrl && (
                        <a href={d.signedUrl as string} target="_blank" rel="noopener noreferrer">
                          <Button size="sm" variant="outline"><Download className="w-3.5 h-3.5" /></Button>
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
        </div>
      )}

      {tab === "leads" && (
        <div className="space-y-6">
        <Card>
          <CardHeader><CardTitle className="text-sm font-medium flex items-center gap-2"><Target className="w-4 h-4" /> Leads</CardTitle></CardHeader>
          <CardContent>
            {loading360 ? <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /> : ((d360?.leads as Record<string, unknown>[]) || []).length === 0 ? (
              <p className="text-sm text-muted-foreground">No leads registered.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-border text-xs text-muted-foreground">
                    {th("Business")}{th("Contact")}{th("Location")}{th("Status")}{th("Protection")}{th("Est. Value", true)}{th("Submitted")}
                  </tr></thead>
                  <tbody>
                    {((d360?.leads as Record<string, unknown>[]) || []).map((l) => (
                      <tr key={l.id as string} className="border-b border-border last:border-0">
                        <td className="px-3 py-2 font-medium">{l.business_name as string}</td>
                        <td className="px-3 py-2">{l.contact_name as string}</td>
                        <td className="px-3 py-2 text-muted-foreground">{[l.city, l.state, l.country].filter(Boolean).join(", ") || "—"}</td>
                        <td className="px-3 py-2"><span className={`text-[10px] uppercase px-1.5 py-0.5 rounded-full ${l.status === "WON" ? "bg-green-100 text-green-800" : l.status === "LOST" ? "bg-red-50 text-red-700" : "bg-blue-50 text-blue-700"}`}>{enumLabel(l.status as string)}</span></td>
                        <td className="px-3 py-2"><span className={`text-[10px] uppercase px-1.5 py-0.5 rounded-full ${l.protection_status === "PROTECTED" ? "bg-green-50 text-green-700" : "bg-gray-50 text-gray-600"}`}>{l.protection_status as string}</span></td>
                        <td className="px-3 py-2 text-right">{l.estimated_deal_value ? money(l.estimated_deal_value) : "—"}</td>
                        <td className="px-3 py-2 text-muted-foreground text-xs">{l.created_at ? new Date(l.created_at as string).toLocaleDateString() : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-sm font-medium flex items-center gap-2"><FileText className="w-4 h-4" /> Quote Requests</CardTitle></CardHeader>
          <CardContent>
            {quoteRequests.length === 0 ? (
              <p className="text-sm text-muted-foreground">No quote requests from this partner.</p>
            ) : (
              <div className="space-y-3">
                {quoteRequests.map((qr) => {
                  const lead = qr.partner_leads as Record<string, unknown> | null
                  const open = ["SUBMITTED", "UNDER_REVIEW"].includes(qr.status as string)
                  const requestId = qr.id as string
                  const decision = quoteDecisions[requestId] || { ref: (qr.issued_quote_ref as string) || "", reason: "" }
                  const matchingPlan = quotePlans.find((p) => p.name === qr.plan_name)
                  const repair = quoteRepairs[requestId] || { planId: (qr.plan_id as string) || matchingPlan?.id || "", quoteRef: (qr.issued_quote_ref as string) || "" }
                  const needsRepair = !qr.plan_id || !qr.issued_quote_ref
                  return (
                    <div key={requestId} className="p-3 rounded-lg border border-border">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-medium">{(lead?.business_name as string) || "Opportunity"}</p>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {[qr.plan_name, qr.locations, qr.users_estimate ? `${qr.users_estimate} users` : null].filter(Boolean).join(" · ") || "General quote"}
                            {qr.services_requested ? ` · ${qr.services_requested as string}` : ""}
                          </p>
                          {!!qr.notes && <p className="text-xs text-muted-foreground mt-1">{qr.notes as string}</p>}
                          {!!qr.issued_quote_ref && <p className="text-xs mt-1">Quote ref: <span className="font-mono">{qr.issued_quote_ref as string}</span></p>}
                        </div>
                        <span className={`text-[10px] uppercase px-1.5 py-0.5 rounded-full ${qr.status === "ISSUED" ? "bg-green-100 text-green-800" : qr.status === "DECLINED" || qr.status === "EXPIRED" ? "bg-red-50 text-red-700" : "bg-blue-50 text-blue-700"}`}>{enumLabel(qr.status as string)}</span>
                      </div>
                      {needsRepair && (
                        <div className="mt-3 rounded-md border border-amber-200 bg-amber-50/50 p-3 space-y-2">
                          <p className="text-xs text-amber-900">This request predates the plan/quote link. Repair it here — no customer or business record is created.</p>
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              className="rounded-md border border-input bg-background px-3 py-1.5 text-xs min-w-52"
                              value={repair.planId}
                              onChange={(e) => setQuoteRepairs({ ...quoteRepairs, [requestId]: { ...repair, planId: e.target.value } })}
                            >
                              <option value="">Select active plan…</option>
                              {quotePlans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name}{plan.code ? ` (${plan.code})` : ""}</option>)}
                            </select>
                            <input
                              className="rounded-md border border-input bg-background px-3 py-1.5 text-xs w-52"
                              placeholder="Existing Finance quote number"
                              value={repair.quoteRef}
                              onChange={(e) => setQuoteRepairs({ ...quoteRepairs, [requestId]: { ...repair, quoteRef: e.target.value } })}
                            />
                            <Button size="sm" variant="outline" onClick={() => repairQuoteRequest(requestId)}>Repair quote record</Button>
                          </div>
                        </div>
                      )}
                      {open && (
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <input
                            className="rounded-md border border-input bg-background px-3 py-1.5 text-xs w-40"
                            placeholder="Finance quote number (e.g. MPQ-2026-00001)"
                            value={decision.ref}
                            onChange={(e) => setQuoteDecisions({ ...quoteDecisions, [qr.id as string]: { ...decision, ref: e.target.value } })}
                          />
                          <input
                            className="rounded-md border border-input bg-background px-3 py-1.5 text-xs flex-1 min-w-40"
                            placeholder="Reason / notes"
                            value={decision.reason}
                            onChange={(e) => setQuoteDecisions({ ...quoteDecisions, [qr.id as string]: { ...decision, reason: e.target.value } })}
                          />
                          <Button size="sm" variant="outline" onClick={() => decideQuoteRequest(qr.id as string, "UNDER_REVIEW")}>Reviewing</Button>
                          <Button size="sm" variant="outline" onClick={() => decideQuoteRequest(qr.id as string, "ISSUED")}>Issue linked quote</Button>
                          <Button size="sm" variant="outline" onClick={() => decideQuoteRequest(qr.id as string, "DECLINED")}>Decline</Button>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>
        </div>
      )}

      {tab === "onboarding" && (
        <Card>
          <CardHeader><CardTitle className="text-sm font-medium flex items-center gap-2"><Wrench className="w-4 h-4" /> Onboarding</CardTitle></CardHeader>
          <CardContent>
            {loading360 ? <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /> : ((d360?.onboardingTasks as Record<string, unknown>[]) || []).length === 0 ? (
              <p className="text-sm text-muted-foreground">No onboarding tasks assigned.</p>
            ) : (
              <div className="space-y-2">
                {((d360?.onboardingTasks as Record<string, unknown>[]) || []).map((t) => (
                  <div key={t.id as string} className="flex items-center justify-between text-sm p-2 border-b border-border last:border-0">
                    <span>{t.title as string} · <span className="text-muted-foreground">{(t.businesses as Record<string, unknown>)?.business_name as string} · {t.category as string}{t.required ? " · required" : ""}</span></span>
                    <span className={`text-[10px] uppercase px-1.5 py-0.5 rounded-full ${t.status === "COMPLETED" || t.status === "VERIFIED" ? "bg-green-100 text-green-800" : t.status === "BLOCKED" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700"}`}>{enumLabel(t.status as string)}</span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {tab === "workorders" && (
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle className="text-sm font-medium flex items-center gap-2"><Wrench className="w-4 h-4" /> Create Work Order</CardTitle></CardHeader>
            <CardContent>
              <form onSubmit={submitWorkOrder} className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <input className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" placeholder="Title" required value={woForm.title} onChange={(e) => setWoForm({ ...woForm, title: e.target.value })} />
                  <select className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={woForm.assignmentId} onChange={(e) => setWoForm({ ...woForm, assignmentId: e.target.value })}>
                    <option value="">No linked customer assignment</option>
                    {assignments.map((a) => (
                      <option key={a.id as string} value={a.id as string}>
                        {((a.businesses as Record<string, unknown>)?.business_name as string) || "Customer"} · {enumLabel(a.relationship_type as string)}
                      </option>
                    ))}
                  </select>
                </div>
                <textarea className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" rows={3} placeholder="Scope of work (required)" required value={woForm.scope} onChange={(e) => setWoForm({ ...woForm, scope: e.target.value })} />
                <textarea className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" rows={2} placeholder="Acceptance criteria (required)" required value={woForm.acceptanceCriteria} onChange={(e) => setWoForm({ ...woForm, acceptanceCriteria: e.target.value })} />
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <input className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" type="number" min="1" step="1" placeholder="Acceptance review period (business days; default 5)" required value={woForm.acceptanceReviewBusinessDays} onChange={(e) => setWoForm({ ...woForm, acceptanceReviewBusinessDays: e.target.value })} />
                  <textarea className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" rows={2} placeholder="Payment conditions (required)" required value={woForm.paymentConditions} onChange={(e) => setWoForm({ ...woForm, paymentConditions: e.target.value })} />
                  <textarea className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" rows={2} placeholder="Completion evidence (required)" required value={woForm.completionEvidence} onChange={(e) => setWoForm({ ...woForm, completionEvidence: e.target.value })} />
                  <textarea className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" rows={2} placeholder="Approved access permissions (required)" required value={woForm.approvedAccessPermissions} onChange={(e) => setWoForm({ ...woForm, approvedAccessPermissions: e.target.value })} />
                  <textarea className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" rows={2} placeholder="MartPoint responsibilities" value={woForm.martpointResponsibilities} onChange={(e) => setWoForm({ ...woForm, martpointResponsibilities: e.target.value })} />
                  <textarea className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" rows={2} placeholder="Partner responsibilities" value={woForm.partnerResponsibilities} onChange={(e) => setWoForm({ ...woForm, partnerResponsibilities: e.target.value })} />
                  <textarea className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" rows={2} placeholder="Defect correction period" value={woForm.defectCorrectionPeriod} onChange={(e) => setWoForm({ ...woForm, defectCorrectionPeriod: e.target.value })} />
                  <textarea className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" rows={2} placeholder="Approved expenses (or 'None')" value={woForm.approvedExpenses} onChange={(e) => setWoForm({ ...woForm, approvedExpenses: e.target.value })} />
                  <textarea className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" rows={2} placeholder="Tax treatment, agreed by both parties (do not assume tax-exclusive/inclusive)" value={woForm.taxTreatment} onChange={(e) => setWoForm({ ...woForm, taxTreatment: e.target.value })} />
                  <textarea className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" rows={2} placeholder="Data protection requirements / applicable DPA" value={woForm.dataProtectionRequirements} onChange={(e) => setWoForm({ ...woForm, dataProtectionRequirements: e.target.value })} />
                  <textarea className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" rows={2} placeholder="Project-specific insurance (or 'None')" value={woForm.insuranceRequirement} onChange={(e) => setWoForm({ ...woForm, insuranceRequirement: e.target.value })} />
                  <textarea className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" rows={2} placeholder="Change request procedure" value={woForm.changeRequestProcedure} onChange={(e) => setWoForm({ ...woForm, changeRequestProcedure: e.target.value })} />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <input className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" placeholder="Fee total (optional)" value={woForm.feeTotal} onChange={(e) => setWoForm({ ...woForm, feeTotal: e.target.value })} />
                  <input className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" type="date" placeholder="Due date" value={woForm.dueAt} onChange={(e) => setWoForm({ ...woForm, dueAt: e.target.value })} />
                </div>
                <textarea className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm font-mono" rows={3} placeholder={"Milestones — one per line:\nTitle | YYYY-MM-DD | fee amount"} value={woForm.milestones} onChange={(e) => setWoForm({ ...woForm, milestones: e.target.value })} />
                <Button size="sm" type="submit" disabled={woBusy}>{woBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : <Plus className="w-3.5 h-3.5 mr-1" />} Create draft</Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-sm font-medium">Work Orders</CardTitle></CardHeader>
            <CardContent>
              {workOrders.length === 0 ? (
                <p className="text-sm text-muted-foreground">No work orders for this partner.</p>
              ) : (
                <div className="space-y-3">
                  {workOrders.map((wo) => {
                    const business = wo.businesses as Record<string, unknown> | null
                    const milestones = ((wo.partner_work_order_milestones as Record<string, unknown>[]) || []).slice().sort((a, b) => (a.order_index as number) - (b.order_index as number))
                    const pendingChanges = ((wo.partner_change_orders as Record<string, unknown>[]) || []).filter((c) => c.status === "PENDING")
                    return (
                      <div key={wo.id as string} className="p-4 rounded-xl border border-border">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="text-sm font-semibold font-mono">{wo.work_order_ref as string}</p>
                            <p className="text-sm">{wo.title as string}</p>
                            <p className="text-xs text-muted-foreground mt-0.5">
                              {(business?.business_name as string) || "No customer"} · Due {wo.due_at ? new Date(wo.due_at as string).toLocaleDateString() : "—"}
                              {wo.fee_total != null ? ` · Fee ${money(wo.fee_total)}` : ""}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className={`text-[10px] uppercase px-2 py-0.5 rounded-full font-medium ${wo.status === "COMPLETED" || wo.status === "CLOSED" ? "bg-green-100 text-green-800" : wo.status === "CANCELLED" ? "bg-red-50 text-red-700" : "bg-blue-50 text-blue-700"}`}>{enumLabel(wo.status as string)}</span>
                            {wo.status === "DRAFT" && <Button size="sm" variant="outline" disabled={woBusy} onClick={() => workOrderAction({ action: "issue", workOrderId: wo.id })}>Issue</Button>}
                            {["ACCEPTED", "IN_PROGRESS", "COMPLETED"].includes(wo.status as string) && <Button size="sm" variant="outline" disabled={woBusy} onClick={() => workOrderAction({ action: "close", workOrderId: wo.id })}>Close</Button>}
                          </div>
                        </div>
                        {milestones.length > 0 && (
                          <div className="mt-3 space-y-2">
                            {milestones.map((m) => (
                              <div key={m.id as string} className="flex items-center justify-between text-sm p-2 rounded-lg bg-muted/40">
                                <span>
                                  {m.title as string}
                                  <span className="text-muted-foreground"> · due {m.due_date ? new Date(m.due_date as string).toLocaleDateString() : "—"}{m.fee_amount != null ? ` · ${money(m.fee_amount)}` : ""}</span>
                                  {m.status === "SUBMITTED" && !!m.evidence_text && <span className="block text-xs text-muted-foreground mt-1">Evidence: {m.evidence_text as string}{m.evidence_url ? ` — ${m.evidence_url as string}` : ""}</span>}
                                </span>
                                <span className="flex items-center gap-2">
                                  <span className={`text-[10px] uppercase px-1.5 py-0.5 rounded-full ${m.status === "ACCEPTED" ? "bg-green-100 text-green-800" : m.status === "REJECTED" ? "bg-red-50 text-red-700" : m.status === "SUBMITTED" ? "bg-blue-50 text-blue-700" : "bg-gray-50 text-gray-600"}`}>{enumLabel(m.status as string)}</span>
                                  {m.status === "SUBMITTED" && (
                                    <>
                                      <Button size="sm" variant="outline" disabled={woBusy} onClick={() => workOrderAction({ action: "review-milestone", milestoneId: m.id, decision: "ACCEPTED" })}>Accept</Button>
                                      <Button size="sm" variant="outline" disabled={woBusy} onClick={() => { const notes = window.prompt("Rejection reason (required):"); if (notes) workOrderAction({ action: "review-milestone", milestoneId: m.id, decision: "REJECTED", notes }) }}>Reject</Button>
                                    </>
                                  )}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                        {pendingChanges.length > 0 && (
                          <div className="mt-3 space-y-2">
                            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Pending change orders</p>
                            {pendingChanges.map((co) => (
                              <div key={co.id as string} className="flex items-center justify-between text-sm p-2 rounded-lg border border-amber-200 bg-amber-50/50">
                                <span>
                                  {co.description as string}
                                  <span className="text-muted-foreground">
                                    {" "}· by {co.requested_by_type === "PARTNER" ? "partner" : "MartPoint"}
                                    {co.impact_fee != null ? ` · fee impact ${money(co.impact_fee)}` : ""}
                                    {co.impact_schedule ? ` · ${co.impact_schedule as string}` : ""}
                                  </span>
                                </span>
                                <span className="flex items-center gap-2">
                                  <Button size="sm" variant="outline" disabled={woBusy} onClick={() => workOrderAction({ action: "decide-change", changeOrderId: co.id, decision: "APPROVED" })}>Approve</Button>
                                  <Button size="sm" variant="outline" disabled={woBusy} onClick={() => { const reason = window.prompt("Reason:"); workOrderAction({ action: "decide-change", changeOrderId: co.id, decision: "REJECTED", reason }) }}>Reject</Button>
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "support" && (
        <div className="space-y-4">
          <SupportTicketsPanel type="partner" id={partnerId}/>
          <details className="rounded-xl border p-4"><summary className="cursor-pointer text-sm font-medium">Customer tickets assigned to this partner</summary><div className="mt-3 space-y-2">{((d360?.supportTickets as Record<string,unknown>[])||[]).filter(t=>t.requester_partner_id!==partnerId).map(t=><Link key={String(t.id)} href={`/admin/support/${t.id}`} className="block rounded-lg border p-3 text-sm">{String(t.ticket_number)} · {String(t.subject)} <span className="ml-2 text-xs text-muted-foreground">{enumLabel(String(t.status))}</span></Link>)}</div></details>
        </div>
      )}

      {tab === "commissions" && (
        <Card>
          <CardHeader><CardTitle className="text-sm font-medium flex items-center gap-2"><Coins className="w-4 h-4" /> Commissions</CardTitle></CardHeader>
          <CardContent>
            {loading360 ? <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /> : ((d360?.commissions as Record<string, unknown>[]) || []).length === 0 ? (
              <p className="text-sm text-muted-foreground">No commissions recorded.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-border text-xs text-muted-foreground">
                    {th("Business")}{th("Type")}{th("Basis", true)}{th("Amount", true)}{th("Status")}{th("Earned")}
                  </tr></thead>
                  <tbody>
                    {((d360?.commissions as Record<string, unknown>[]) || []).map((c) => (
                      <tr key={c.id as string} className="border-b border-border last:border-0">
                        <td className="px-3 py-2">{(c.businesses as Record<string, unknown>)?.business_name as string || "—"}</td>
                        <td className="px-3 py-2 text-muted-foreground">{c.attribution_type as string}</td>
                        <td className="px-3 py-2 text-right">{money(c.basis_amount, c.currency as string)}</td>
                        <td className="px-3 py-2 text-right font-medium">{money(c.commission_amount, c.currency as string)}</td>
                        <td className="px-3 py-2"><span className={`text-[10px] uppercase px-1.5 py-0.5 rounded-full ${c.status === "PAID" ? "bg-green-100 text-green-800" : c.status === "REVERSED" || c.status === "CANCELLED" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700"}`}>{enumLabel(c.status as string)}</span></td>
                        <td className="px-3 py-2 text-muted-foreground text-xs">{c.earned_at ? new Date(c.earned_at as string).toLocaleDateString() : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {tab === "performance" && (
        <Card>
          <CardHeader><CardTitle className="text-sm font-medium flex items-center gap-2"><BarChart3 className="w-4 h-4" /> Performance</CardTitle></CardHeader>
          <CardContent>
            {loading360 ? <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /> : !perf ? (
              <p className="text-sm text-muted-foreground">No performance data.</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
                {(perf.hasLeadCapability as boolean) && (
                  <>
                    <div><p className="text-xs text-muted-foreground">Leads Registered</p><p className="text-lg font-semibold">{perf.leadsRegistered as number}</p></div>
                    <div><p className="text-xs text-muted-foreground">Protected Leads</p><p className="text-lg font-semibold">{perf.protectedLeads as number}</p></div>
                    <div><p className="text-xs text-muted-foreground">Won Businesses</p><p className="text-lg font-semibold">{perf.wonBusinesses as number}</p></div>
                  </>
                )}
                {(perf.hasCustomerCapability as boolean) && (
                  <div><p className="text-xs text-muted-foreground">Assigned Customers</p><p className="text-lg font-semibold">{perf.assignedCustomers as number}</p></div>
                )}
                {(perf.hasCommercialCapability as boolean) && (
                  <>
                    <div><p className="text-xs text-muted-foreground">Attributed Revenue</p><p className="text-lg font-semibold">{money(perf.attributedRevenue, perf.currency as string)}</p></div>
                    <div><p className="text-xs text-muted-foreground">Commission Earned</p><p className="text-lg font-semibold">{money(perf.commissionEarned, perf.currency as string)}</p></div>
                    <div><p className="text-xs text-muted-foreground">Commission Paid</p><p className="text-lg font-semibold">{money(perf.commissionPaid, perf.currency as string)}</p></div>
                  </>
                )}
                {(perf.hasImplementationCapability as boolean) && (
                  <div><p className="text-xs text-muted-foreground">Onboarding Completed</p><p className="text-lg font-semibold">{perf.onboardingCompleted as number}/{perf.onboardingTotal as number}</p></div>
                )}
                {(perf.hasSupportCapability as boolean) && (
                  <>
                    <div><p className="text-xs text-muted-foreground">Tickets Handled</p><p className="text-lg font-semibold">{perf.supportTicketsHandled as number}</p></div>
                    <div><p className="text-xs text-muted-foreground">Escalations</p><p className="text-lg font-semibold">{perf.escalations as number}</p></div>
                  </>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {tab === "customers" && (
        <Card>
          <CardHeader><CardTitle className="text-sm font-medium flex items-center gap-2"><Network className="w-4 h-4" /> Customer Assignments</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={assignBusiness} className="space-y-2">
              <div className="flex gap-2">
                <input value={businessQuery} onChange={(e) => setBusinessQuery(e.target.value)} placeholder="Search businesses" className="flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm" />
                <Button type="button" variant="outline" onClick={searchBusinesses}>Search</Button>
              </div>
              {businessResults.length > 0 && (
                <div className="rounded-md border border-border p-2 space-y-1 max-h-40 overflow-auto">
                  {businessResults.map((b: Record<string, unknown>) => (
                    <button key={b.id as string} type="button" onClick={() => setSelectedBusiness(b)} className={`w-full text-left text-sm p-2 rounded ${(selectedBusiness?.id as string) === (b.id as string) ? "bg-retail-soft" : "hover:bg-muted"}`}>
                      <span className="font-medium">{(b.businessName || b.business_name || "Business") as string}</span>
                      <span className="text-muted-foreground"> · {(b.primaryEmail || b.primary_email || "No email") as string}</span>
                    </button>
                  ))}
                </div>
              )}
              {selectedBusiness && (
                <p className="rounded-md bg-blue-50 px-3 py-2 text-xs text-blue-800">
                  Selected: <strong>{(selectedBusiness.businessName || selectedBusiness.business_name || "Business") as string}</strong>
                </p>
              )}
              <div className="flex gap-2">
                <select value={relationshipType} onChange={(e) => setRelationshipType(e.target.value)} className="rounded-md border border-input bg-background px-3 py-2 text-sm">
                  {["REFERRED", "SOLD", "IMPLEMENTATION", "SUPPORT", "ACCOUNT_MANAGER"].map((t) => <option key={t} value={t}>{enumLabel(t)}</option>)}
                </select>
                <select value={accessLevel} onChange={(e) => setAccessLevel(e.target.value)} className="rounded-md border border-input bg-background px-3 py-2 text-sm">
                  {["VIEW_ONLY", "SALES", "ONBOARDING_MANAGER", "SUPPORT"].map((l) => <option key={l} value={l}>{enumLabel(l)}</option>)}
                </select>
              </div>
              <Button type="submit" disabled={!selectedBusiness}>Create Assignment</Button>
            </form>
            <div className="space-y-2">
              {assignments.length === 0 ? <p className="text-sm text-muted-foreground">No assignments.</p> : assignments.map((a: Record<string, unknown>) => {
                const business = a.businesses as Record<string, unknown> | undefined
                const businessName = (business?.business_name || business?.businessName || "Customer") as string
                return (
                <div key={a.id as string} className="space-y-2 rounded-md border border-border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span><strong>{businessName}</strong> · {enumLabel(a.relationship_type as string)} · {enumLabel(a.access_level as string)} · <span className={a.status === "ACTIVE" ? "text-emerald-600" : "text-amber-600"}>{enumLabel(a.status as string)}</span></span>
                    <div className="flex flex-wrap gap-2">
                      {a.status === "ACTIVE" && <Button size="sm" variant="outline" onClick={() => changeAssignmentStatus(a.id as string, "suspend")}>Suspend</Button>}
                      {a.status === "SUSPENDED" && <Button size="sm" variant="outline" onClick={() => changeAssignmentStatus(a.id as string, "restore")}>Restore</Button>}
                      {a.status === "ACTIVE" && <Button size="sm" variant="outline" onClick={() => revokeAssignment(a.id as string)}>Revoke</Button>}
                    </div>
                  </div>
                  {a.status === "ACTIVE" && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-border pt-2">
                      <span className="text-xs text-muted-foreground">Move customer:</span>
                      <select
                        value={moveTarget[a.id as string] || ""}
                        onChange={(e) => setMoveTarget({ ...moveTarget, [a.id as string]: e.target.value })}
                        className="rounded-md border border-input bg-background px-2 py-1.5 text-xs"
                      >
                        <option value="">Back to MartPoint / no partner</option>
                        {movePartners.map((p) => <option key={p.id as string} value={p.id as string}>{(p.display_name || p.business_name || p.partner_id) as string}</option>)}
                      </select>
                      <Button size="sm" variant="outline" onClick={() => moveAssignment(a.id as string)}>Move</Button>
                    </div>
                  )}
                </div>
                )
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {tab === "activity" && (
        <Card>
          <CardHeader><CardTitle className="text-sm font-medium flex items-center gap-2"><Activity className="w-4 h-4" /> Activity</CardTitle></CardHeader>
          <CardContent>
            {activity.length === 0 ? <p className="text-sm text-muted-foreground">No activity.</p> : (
              <div className="space-y-2">
                {activity.map((a: Record<string, unknown>, i: number) => (
                  <div key={i} className="flex items-center justify-between text-sm border-b border-border last:border-0 pb-2">
                    <span className="font-medium">{enumLabel(a.action as string)}</span>
                    <span className="text-xs text-muted-foreground">{a.created_at ? new Date(a.created_at as string).toLocaleString() : "—"}</span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  )
}
