"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Loader2, Save, Route, ArrowLeft } from "lucide-react"

interface RouteDef {
  key: string
  label: string
  description: string
}

const ROUTES: RouteDef[] = [
  {
    key: "lead_submission",
    label: "Lead / Quote Request",
    description: "Lead notifications, including LeadsRite imports; applicant replies go to the Sales mailbox",
  },
  {
    key: "career_application",
    label: "Careers / CV",
    description: "Career applications with CV attachments",
  },
  {
    key: "creator_application",
    label: "Creator Applications",
    description: "Internal notices for creator applications; applicant replies go to the Creators mailbox",
  },
  {
    key: "partner_application",
    label: "Partner Application",
    description: "Admin copy of partner applications",
  },
  {
    key: "business_growth_application",
    label: "Business Growth Programme Application",
    description: "Bell notification for active admins and email alert for new programme applications",
  },
  {
    key: "partner_quote_request",
    label: "Partner Quote Request",
    description: "Internal alert when a partner submits a quote request",
  },
  {
    key: "partner_lead_registration",
    label: "Partner Lead Registration",
    description: "Internal alert when a partner registers a new opportunity",
  },
  {
    key: "partner_payout_request",
    label: "Partner Payout Request",
    description: "Internal alert when a partner requests a commission payout",
  },
  {
    key: "partner_compliance_document",
    label: "Partner Compliance Document",
    description: "Internal alert when a partner uploads requested compliance evidence",
  },
  {
    key: "partner_assessment_review",
    label: "Partner Assessment Review",
    description: "Internal alert when an assessment needs manual review",
  },
  {
    key: "support_ticket",
    label: "Support Ticket",
    description: "New customer support ticket notifications",
  },
  {
    key: "customer_feedback",
    label: "Customer Feedback",
    description: "Customer rating submissions from the feedback page",
  },
]

export default function EmailRoutesPage() {
  const [routes, setRoutes] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState("")

  useEffect(() => {
    fetch("/api/admin/settings", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        const loaded = (data.email?.routes as Record<string, string> | undefined) || {}
        const defaults = Object.fromEntries(ROUTES.map((r) => [r.key, ""]))
        setRoutes({ ...defaults, ...loaded })
      })
      .finally(() => setLoading(false))
  }, [])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setMessage("")

    try {
      const res = await fetch("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: { routes } }),
      })
      const data = await res.json()
      if (res.ok && data.success) {
        setMessage("Email routes saved successfully.")
      } else {
        setMessage(data.error || "Failed to save email routes.")
      }
    } catch {
      setMessage("Network error. Please try again.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/settings" className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="w-4 h-4 mr-1" /> Back to Settings
        </Link>
        <h2 className="text-2xl font-bold tracking-tight mt-2 flex items-center gap-2">
          <Route className="w-5 h-5" />
          Email Routes
        </h2>
        <p className="text-muted-foreground">Control where each form/notification email is sent.</p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <form onSubmit={handleSave}>
          <Card>
            <CardHeader>
              <CardTitle>Recipient Routing</CardTitle>
              <CardDescription>
                Each field shows its current recipient. Clear a route to use the general Notify Email in Email Settings. Separate multiple addresses with commas.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {ROUTES.map((route) => (
                <div key={route.key}>
                  <label className="block text-sm font-medium mb-1">{route.label}</label>
                  <input
                    type="text"
                    value={routes[route.key] || ""}
                    onChange={(e) => setRoutes((prev) => ({ ...prev, [route.key]: e.target.value }))}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    placeholder={route.key === "lead_submission" || route.key === "business_growth_application" ? "sales@martpoint.com.ng" : route.key === "creator_application" ? "creators@martpoint.com.ng" : "admin@martpoint.com.ng"}
                  />
                  <p className="text-xs text-muted-foreground mt-1">{route.description}</p>
                </div>
              ))}

              {message && (
                <p className={`text-sm ${message.includes("success") ? "text-green-600" : "text-red-600"}`}>
                  {message}
                </p>
              )}
            </CardContent>
            <CardFooter className="border-t pt-4 flex items-center justify-end">
              <Button type="submit" disabled={saving}>
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Save Email Routes
              </Button>
            </CardFooter>
          </Card>
        </form>
      )}
    </div>
  )
}
