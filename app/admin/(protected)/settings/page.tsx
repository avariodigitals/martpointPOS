"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Loader2, Save, Settings, Wand2, MousePointerClick, ShieldCheck, MessageCircle } from "lucide-react"
import { GoogleMeetSettingsCard } from "@/components/admin/google-meet-settings-card"
import { VerifyMeSettingsCard } from "@/components/admin/verifyme-settings-card"
import { DriveSettingsCard } from "@/components/admin/drive-settings-card"

interface GeneralSettings {
  supportPhone: string
  contactEmail: string
  whatsappNumber: string
  phone: string
  companyName: string
  accountNumber: string
}

interface MartpointEntitySettings {
  legalName: string
  registrationNo: string
  registeredAddress: string
  noticeEmail: string
  signatoryName: string
  signatoryTitle: string
  signatoryEmail: string
  ownerName: string
  ownerEmail: string
  liabilityFloor: string
}

type AiProviderId = "openai" | "xiaomi" | "xai" | "groq" | "openrouter" | "mistral" | "gemini" | "custom"

interface AiProviderSettings {
  apiKey: string
  baseUrl: string
  model: string
  enabled: boolean
}

interface AiSettings {
  activeProvider: AiProviderId
  fallbackEnabled: boolean
  providers: Record<AiProviderId, AiProviderSettings>
}

const AI_PROVIDER_DEFAULTS: Record<AiProviderId, Omit<AiProviderSettings, "apiKey" | "enabled"> & { label: string }> = {
  openai: { label: "OpenAI", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini" },
  xiaomi: { label: "Xiaomi MiMo", baseUrl: "https://api.xiaomimimo.com/v1", model: "mimo-v2.6-pro" },
  xai: { label: "xAI / Grok", baseUrl: "https://api.x.ai/v1", model: "grok-4-fast-latest" },
  groq: { label: "Groq", baseUrl: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile" },
  openrouter: { label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", model: "openai/gpt-4o-mini" },
  mistral: { label: "Mistral", baseUrl: "https://api.mistral.ai/v1", model: "mistral-small-latest" },
  gemini: { label: "Google Gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", model: "gemini-3.8-flash" },
  custom: { label: "Custom OpenAI-compatible", baseUrl: "", model: "" },
}

function defaultAiSettings(): AiSettings {
  return {
    activeProvider: "openai",
    fallbackEnabled: true,
    providers: Object.fromEntries(Object.entries(AI_PROVIDER_DEFAULTS).map(([id, provider]) => [id, {
      apiKey: "", baseUrl: provider.baseUrl, model: provider.model, enabled: false,
    }])) as AiSettings["providers"],
  }
}

interface SecuritySettings {
  captchaProvider: "turnstile" | "recaptcha"
  turnstileSiteKey: string
  turnstileSecretKey: string
  recaptchaSiteKey: string
  recaptchaSecretKey: string
}

interface SocialSettings {
  facebook: string
  instagram: string
  twitter: string
  linkedin: string
  youtube: string
  tiktok: string
}

interface SearchConsoleSettings {
  verificationCode: string
}

interface PopupSettings {
  enabled: boolean
  trigger: "mouseleave" | "timer" | "both"
  delaySeconds: number
  maxShowsPerSession: number
  title: string
  priceText: string
  priceSubtext: string
  ctaText: string
  ctaLink: string
}

interface HeaderSettings {
  logo: string
  favicon: string
  ctaText: string
  ctaLink: string
  secondaryCtaText: string
  secondaryCtaLink: string
}

interface FooterSettings {
  logo: string
  description: string
  copyrightText: string
  tagline: string
}

interface PricingPlan {
  name: string
  price: string
  period: string
  badge: string
  description: string
  features: string
  branchesIncluded: number
  usersIncluded: number
  branchAddonPrice: string
  supportRenewal?: string
  ctaText: string
  ctaLink: string
}

interface CloudPlanForm {
  id: string
  name: string
  price: string
  badge: string
  description: string
  ctaText: string
  ctaLink: string
}

interface PricingSettings {
  cloud: PricingPlan
  cloudPlans: CloudPlanForm[]
  offline: PricingPlan
  erp: PricingPlan[]
}

interface OmnichannelSettings {
  whatsappPhoneId: string
  whatsappAccessToken: string
  messengerPageId: string
  instagramAccountId: string
  googlePlaceId: string
  googleReviewEnabled: boolean
  googleReviewMessage: string
}

export default function AdminSettingsPage() {
  const [settings, setSettings] = useState<GeneralSettings>({
    supportPhone: "",
    contactEmail: "",
    whatsappNumber: "",
    phone: "",
    companyName: "",
    accountNumber: "",
  })
  const [social, setSocial] = useState<SocialSettings>({
    facebook: "",
    instagram: "",
    twitter: "",
    linkedin: "",
    youtube: "",
    tiktok: "",
  })
  const [searchConsole, setSearchConsole] = useState<SearchConsoleSettings>({
    verificationCode: "",
  })
  const [ai, setAi] = useState<AiSettings>(defaultAiSettings)
  const [martpointEntity, setMartpointEntity] = useState<MartpointEntitySettings>({
    legalName: "MartPoint",
    registrationNo: "",
    registeredAddress: "",
    noticeEmail: "partners@martpoint.com.ng",
    signatoryName: "",
    signatoryTitle: "",
    signatoryEmail: "",
    ownerName: "",
    ownerEmail: "",
    liabilityFloor: "NGN 5,000,000",
  })
  const [security, setSecurity] = useState<SecuritySettings>({
    captchaProvider: "recaptcha",
    turnstileSiteKey: "",
    turnstileSecretKey: "",
    recaptchaSiteKey: "",
    recaptchaSecretKey: "",
  })
  const [popup, setPopup] = useState<PopupSettings>({
    enabled: true,
    trigger: "mouseleave",
    delaySeconds: 0,
    maxShowsPerSession: 1,
    title: "Start With MartPoint Retail Cloud",
    priceText: "₦99,999 / Year",
    priceSubtext: "1 branch · 5 users · Standard Online Store included.",
    ctaText: "Get Started on WhatsApp",
    ctaLink: "https://wa.me/+2348037978230",
  })
  const [omnichannel, setOmnichannel] = useState<OmnichannelSettings>({
    whatsappPhoneId: "",
    whatsappAccessToken: "",
    messengerPageId: "",
    instagramAccountId: "",
    googlePlaceId: "",
    googleReviewEnabled: false,
    googleReviewMessage: "",
  })
  const [header, setHeader] = useState<HeaderSettings>({
    logo: "/logo.webp",
    favicon: "/icon.webp",
    ctaText: "Book Demo",
    ctaLink: "https://wa.me/+2348037978230",
    secondaryCtaText: "Request Quote",
    secondaryCtaLink: "https://wa.me/+2348037978230",
  })
  const [footer, setFooter] = useState<FooterSettings>({
    logo: "/logo.webp",
    description: "MartPoint helps businesses track sales, manage inventory, monitor staff and make better decisions with real-time insights.",
    copyrightText: "MartPoint. All rights reserved.",
    tagline: "Built for African businesses.",
  })
  const [pricing, setPricing] = useState<PricingSettings>({
    cloud: {
      name: "MartPoint Retail Cloud",
      price: "₦99,999",
      period: "/ Year",
      badge: "Popular",
      description: "1 branch · 5 users · Standard Online Store included.",
      features: "POS Sales & Checkout\nInventory & Stock Control\nOnline Store\nWhatsApp Ordering & Invoice\nQR Menu Ordering\nPayment Links\nPayPlan™ Installment Plans\nLoyalty & Rewards\nCustomer Verification\nCollections Tracking\nAttendance (Face Capture)\nDaily Report\nMartpoint Assist\nActivation & Store Setup\nMobile & Desktop Access",
      branchesIncluded: 1,
      usersIncluded: 5,
      branchAddonPrice: "₦50,000 / Year",
      ctaText: "Get Started",
      ctaLink: "https://wa.me/+2348037978230",
    },
    cloudPlans: [
      { id: "basic", name: "Basic", price: "₦99,999", badge: "", description: "For a single store getting started.", ctaText: "Get Started", ctaLink: "https://wa.me/+2348037978230" },
      { id: "standard", name: "Standard", price: "₦249,999", badge: "Popular", description: "For growing businesses with a few branches.", ctaText: "Get Started", ctaLink: "https://wa.me/+2348037978230" },
      { id: "premium", name: "Premium", price: "₦499,999", badge: "", description: "For established multi-branch retailers.", ctaText: "Get Started", ctaLink: "https://wa.me/+2348037978230" },
      { id: "enterprise-retail", name: "Enterprise Retail", price: "₦999,999", badge: "", description: "Our largest Retail Cloud capacity tier.", ctaText: "Get Started", ctaLink: "https://wa.me/+2348037978230" },
    ],
    offline: {
      name: "MartPoint Retail Offline",
      price: "₦250,000",
      period: "one-time",
      badge: "Offline",
      description: "One-time licence for one branch and five users, installed locally. Works without internet. Includes the first 12 months of eligible updates and standard remote support.",
      features: "POS Sales & Checkout\nInventory & Stock Control\nReceipt Printing\nBarcode & SKU Management\nCustomer & Supplier Records\nStaff Attendance (Face Capture)\nDaily Sales Report\nMulti-Branch (LAN Connected)\nWorks Without Internet\nLocal Installation\nFirst 12 Months Updates & Support",
      branchesIncluded: 1,
      usersIncluded: 5,
      branchAddonPrice: "₦100,000 one-time",
      supportRenewal: "₦150,000 / Year",
      ctaText: "Request Offline Setup",
      ctaLink: "https://wa.me/+2348037978230",
    },
    erp: [
      {
        name: "Growth",
        price: "₦85,000",
        period: "/ month",
        badge: "",
        description: "For SMEs ready to systematize operations",
        features: "Up to 20 employees\nAccounting module\nProcurement module\nBasic HR & CRM\nStandard reports\nEmail support",
        branchesIncluded: 1,
        usersIncluded: 5,
        branchAddonPrice: "",
        ctaText: "Get Started",
        ctaLink: "https://wa.me/+2348037978230",
      },
      {
        name: "Scale",
        price: "₦180,000",
        period: "/ month",
        badge: "Most Popular",
        description: "For multi-department businesses",
        features: "Up to 100 employees\nFull accounting suite\nAdvanced procurement\nManufacturing module\nHR, CRM & approvals\nCustom reports\nPriority support",
        branchesIncluded: 1,
        usersIncluded: 10,
        branchAddonPrice: "",
        ctaText: "Get Started",
        ctaLink: "https://wa.me/+2348037978230",
      },
      {
        name: "Corporate",
        price: "Custom",
        period: "",
        badge: "Enterprise",
        description: "For enterprises with complex needs",
        features: "Unlimited employees\nAll modules included\nCustom workflows\nAPI access\nWhite-label options\nDedicated support team",
        branchesIncluded: 0,
        usersIncluded: 0,
        branchAddonPrice: "",
        ctaText: "Request Quote",
        ctaLink: "/request-quote",
      },
    ],
  })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState<Record<string, boolean>>({})
  const [uploading, setUploading] = useState<{ header: boolean; footer: boolean }>({ header: false, footer: false })
  const [message, setMessage] = useState<Record<string, string>>({})
  const [activeTab, setActiveTab] = useState<"configuration" | "content">("configuration")

  useEffect(() => {
    fetch("/api/admin/settings", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (data.general) setSettings(data.general)
        if (data.social) setSocial(data.social)
        if (data.searchConsole) setSearchConsole(data.searchConsole)
        const aiDefaults = defaultAiSettings()
        const storedAi = (data.ai || {}) as Partial<AiSettings>
        const providers = Object.fromEntries(Object.entries(aiDefaults.providers).map(([id, provider]) => {
          const configured = storedAi.providers?.[id as AiProviderId]
          const legacy = id === "openai" ? data.openai : id === "xai" ? data.xai : undefined
          const merged = { ...provider, ...(legacy || {}), ...(configured || {}) }
          // Keep the editor aligned with the runtime migration for the retired
          // Gemini 2.0 Flash model so saving settings won't restore it.
          if (id === "gemini" && merged.model === "gemini-2.0-flash") merged.model = provider.model
          return [id, merged]
        })) as AiSettings["providers"]
        setAi({
          ...aiDefaults,
          ...storedAi,
          providers,
        })
        if (data.martpointEntity) setMartpointEntity((prev) => ({ ...prev, ...data.martpointEntity }))
        if (data.security) setSecurity((prev) => ({ ...prev, ...data.security }))
        if (data.popup) setPopup(data.popup)
        if (data.header) setHeader(data.header)
        if (data.footer) setFooter(data.footer)
        if (data.pricing) {
          setPricing((prev) => ({
            cloud: {
              ...prev.cloud,
              ...data.pricing.cloud,
              features: Array.isArray(data.pricing.cloud.features)
                ? data.pricing.cloud.features.join("\n")
                : data.pricing.cloud.features || prev.cloud.features,
            },
            offline: {
              ...prev.offline,
              ...data.pricing.offline,
              features: Array.isArray(data.pricing.offline.features)
                ? data.pricing.offline.features.join("\n")
                : data.pricing.offline.features || prev.offline.features,
            },
            cloudPlans: Array.isArray(data.pricing.cloudPlans)
              ? data.pricing.cloudPlans.map((plan: CloudPlanForm, i: number) => ({
                  ...(prev.cloudPlans.find((p) => p.id === plan.id) || prev.cloudPlans[i] || plan),
                  ...plan,
                }))
              : prev.cloudPlans,
            erp: Array.isArray(data.pricing.erp)
              ? data.pricing.erp.map((plan: PricingPlan, i: number) => ({
                  ...(prev.erp[i] || plan),
                  ...plan,
                  features: Array.isArray(plan.features)
                    ? plan.features.join("\n")
                    : plan.features || (prev.erp[i]?.features ?? ""),
                }))
              : prev.erp,
          }))
        }
      })
      .finally(() => setLoading(false))
  }, [])

  async function doSave(section: string, body: Record<string, unknown>) {
    setSaving((prev) => ({ ...prev, [section]: true }))
    setMessage((prev) => ({ ...prev, [section]: "" }))

    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 15000)

    try {
      console.log("[doSave] Sending POST to /api/admin/settings", Object.keys(body))
      const res = await fetch("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      })
      clearTimeout(timeoutId)

      let data: Record<string, unknown> = {}
      const text = await res.text()
      try {
        data = JSON.parse(text)
      } catch {
        console.error("Non-JSON response:", text.slice(0, 500))
        const errMsg = `Server error (${res.status}). Check console for details.`
        setMessage((prev) => ({ ...prev, [section]: errMsg }))
        window.alert(errMsg)
        setSaving((prev) => ({ ...prev, [section]: false }))
        return
      }

      if (res.ok && data.success) {
        setMessage((prev) => ({ ...prev, [section]: "Settings saved successfully." }))
      } else {
        const errorMsg = (data.error as string) || `Failed to save (${res.status}).`
        console.error("Save error:", errorMsg, data)
        setMessage((prev) => ({ ...prev, [section]: errorMsg }))
        window.alert(errorMsg)
      }
    } catch (err) {
      clearTimeout(timeoutId)
      const errMsg = err instanceof Error ? err.message : String(err)
      console.error("Network or unexpected error:", err)
      const displayMsg = errMsg.includes("abort") || errMsg.includes("Abort")
        ? "Request timed out. The server took too long to respond."
        : "Network error. Check your connection and try again."
      setMessage((prev) => ({ ...prev, [section]: displayMsg }))
      window.alert(displayMsg)
    } finally {
      setSaving((prev) => ({ ...prev, [section]: false }))
    }
  }

  async function doSaveOmnichannel() {
    setSaving((prev) => ({ ...prev, omnichannel: true }))
    setMessage((prev) => ({ ...prev, omnichannel: "" }))

    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 15000)

    try {
      const res = await fetch("/api/azera/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          business_id: 1,
          messenger_page_id: omnichannel.messengerPageId || null,
          instagram_account_id: omnichannel.instagramAccountId || null,
          google_place_id: omnichannel.googlePlaceId || null,
          google_review_enabled: omnichannel.googleReviewEnabled,
          google_review_message: omnichannel.googleReviewMessage || null,
        }),
        signal: controller.signal,
      })
      clearTimeout(timeoutId)

      let data: Record<string, unknown> = {}
      const text = await res.text()
      try {
        data = JSON.parse(text)
      } catch {
        console.error("Non-JSON response:", text.slice(0, 500))
        const errMsg = `Server error (${res.status}). Check console for details.`
        setMessage((prev) => ({ ...prev, omnichannel: errMsg }))
        window.alert(errMsg)
        setSaving((prev) => ({ ...prev, omnichannel: false }))
        return
      }

      if (res.ok && data.success) {
        setMessage((prev) => ({ ...prev, omnichannel: "Omnichannel settings saved successfully." }))
        window.alert("Omnichannel settings saved successfully.")
      } else {
        const errorMsg = (data.error as string) || `Failed to save (${res.status}).`
        console.error("Save error:", errorMsg, data)
        setMessage((prev) => ({ ...prev, omnichannel: errorMsg }))
        window.alert(errorMsg)
      }
    } catch (err) {
      clearTimeout(timeoutId)
      const errMsg = err instanceof Error ? err.message : String(err)
      console.error("Network or unexpected error:", err)
      const displayMsg = errMsg.includes("abort") || errMsg.includes("Abort")
        ? "Request timed out. The server took too long to respond."
        : "Network error. Check your connection and try again."
      setMessage((prev) => ({ ...prev, omnichannel: displayMsg }))
      window.alert(displayMsg)
    } finally {
      setSaving((prev) => ({ ...prev, omnichannel: false }))
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    console.log("[handleSubmit] Save All clicked")
    await doSave("all", {
      general: settings,
      social,
      searchConsole,
      ai,
      security,
      martpointEntity,
      popup,
      header,
      footer,
      pricing: {
        cloud: { ...pricing.cloud, features: pricing.cloud.features.split("\n").map((f) => f.trim()).filter(Boolean) },
        offline: { ...pricing.offline, features: pricing.offline.features.split("\n").map((f) => f.trim()).filter(Boolean) },
        erp: pricing.erp.map((plan) => ({ ...plan, features: plan.features.split("\n").map((f) => f.trim()).filter(Boolean) })),
      },
    })
  }

  const uploadLogo = async (file: File, type: "header" | "footer", field: "logo" | "favicon" = "logo") => {
    if (!file) return
    setUploading((prev) => ({ ...prev, [type]: true }))
    setMessage((prev) => ({ ...prev, [type]: "" }))

    try {
      const formData = new FormData()
      formData.append("file", file)
      formData.append("folder", "branding")

      const res = await fetch("/api/admin/upload", {
        method: "POST",
        body: formData,
      })
      const data = await res.json()

      if (data.success) {
        if (type === "header") {
          setHeader((prev) => ({ ...prev, [field]: data.url }))
        } else {
          setFooter((prev) => ({ ...prev, logo: data.url }))
        }
        setMessage((prev) => ({ ...prev, [type]: `${field === "favicon" ? "Favicon" : "Logo"} uploaded successfully.` }))
      } else {
        setMessage((prev) => ({ ...prev, [type]: data.error || `Failed to upload ${field === "favicon" ? "favicon" : "logo"}.` }))
      }
    } catch {
      setMessage((prev) => ({ ...prev, [type]: `Failed to upload ${field === "favicon" ? "favicon" : "logo"}.` }))
    } finally {
      setUploading((prev) => ({ ...prev, [type]: false }))
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <Settings className="w-5 h-5" />
          General Settings
        </h2>
        <p className="text-muted-foreground">Update contact details and site identity. Chat, calls, Google Reviews, Facebook, and Instagram are configured in <a href="/admin/azera/settings" className="text-retail underline">Azera Settings</a>.</p>
      </div>

      {!loading && (
        <div className="flex gap-2 border-b border-border">
          <button
            type="button"
            onClick={() => setActiveTab("configuration")}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
              activeTab === "configuration"
                ? "border-retail text-retail"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            Configuration
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("content")}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
              activeTab === "content"
                ? "border-retail text-retail"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            Content Edit
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card className={activeTab === "content" ? "hidden" : ""}>
            <CardHeader>
              <CardTitle id="contact-settings" className="scroll-mt-6">Contact Information</CardTitle>
              <CardDescription>Used across forms and CTAs on the site.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">Company Name</label>
                <input
                  type="text"
                  value={settings.companyName}
                  onChange={(e) => setSettings({ ...settings, companyName: e.target.value })}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  placeholder="MartPoint"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Contact Email</label>
                <input
                  type="email"
                  value={settings.contactEmail}
                  onChange={(e) => setSettings({ ...settings, contactEmail: e.target.value })}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  placeholder="hello@martpoint.com.ng"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">WhatsApp Number</label>
                <input
                  type="text"
                  value={settings.whatsappNumber}
                  onChange={(e) => setSettings({ ...settings, whatsappNumber: e.target.value })}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  placeholder="+2348037978230"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Phone Number</label>
                <input
                  type="text"
                  value={settings.phone || ""}
                  onChange={(e) => setSettings({ ...settings, phone: e.target.value })}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  placeholder="+2342017001229"
                />
              </div>
              <div>
                <label htmlFor="support-phone" className="block text-sm font-medium mb-1">Support Phone Number</label>
                <input id="support-phone" type="tel" value={settings.supportPhone || ""}
                  onChange={(e) => setSettings({ ...settings, supportPhone: e.target.value })}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" />
                <p className="mt-1 text-xs text-muted-foreground">Used in Customer Care and Tech email signatures. Falls back to Phone Number when empty.</p>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Bank Details</label>
                <textarea
                  rows={3}
                  value={settings.accountNumber}
                  onChange={(e) => setSettings({ ...settings, accountNumber: e.target.value })}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  placeholder={"Bank Name: Access Bank\nAccount Number: 0123456789\nAccount Name: Company Ltd\n(shown on quotations)"}
                />
              </div>
            </CardContent>
            <CardFooter className="border-t pt-4 flex items-center justify-end gap-3 flex-wrap">
              {message.general && (
                <span className={`text-sm px-2 py-1 rounded ${message.general.includes("success") ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}>
                  {message.general}
                </span>
              )}
              <Button type="button" onClick={() => doSave("general", { general: settings })} disabled={saving["general"]}>
                {saving["general"] ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Save Contact
              </Button>
            </CardFooter>
          </Card>

          <Card className={activeTab === "content" ? "hidden" : ""}>
            <CardHeader>
              <CardTitle>MartPoint Legal Entity</CardTitle>
              <CardDescription>
                Used as the contracting party on generated partner agreements — entity details, signatory, the MartPoint
                owner (partner manager) and the default liability floor. Values can still be adjusted per agreement at
                generation time.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1">Registered legal name</label>
                  <input type="text" value={martpointEntity.legalName} onChange={(e) => setMartpointEntity({ ...martpointEntity, legalName: e.target.value })} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" placeholder="MartPoint" />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Registration number (RC)</label>
                  <input type="text" value={martpointEntity.registrationNo} onChange={(e) => setMartpointEntity({ ...martpointEntity, registrationNo: e.target.value })} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" placeholder="RC 1234567" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Registered address</label>
                <input type="text" value={martpointEntity.registeredAddress} onChange={(e) => setMartpointEntity({ ...martpointEntity, registeredAddress: e.target.value })} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" placeholder="Registered office address" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1">Notice email</label>
                  <input type="email" value={martpointEntity.noticeEmail} onChange={(e) => setMartpointEntity({ ...martpointEntity, noticeEmail: e.target.value })} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" placeholder="partners@martpoint.com.ng" />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Default liability floor</label>
                  <input type="text" value={martpointEntity.liabilityFloor} onChange={(e) => setMartpointEntity({ ...martpointEntity, liabilityFloor: e.target.value })} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" placeholder="NGN 5,000,000" />
                  <p className="text-xs text-muted-foreground mt-1">Minimum liability cap — liability is capped at the greater of trailing 12-month fees or this amount.</p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1">Signatory name</label>
                  <input type="text" value={martpointEntity.signatoryName} onChange={(e) => setMartpointEntity({ ...martpointEntity, signatoryName: e.target.value })} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Signatory title</label>
                  <input type="text" value={martpointEntity.signatoryTitle} onChange={(e) => setMartpointEntity({ ...martpointEntity, signatoryTitle: e.target.value })} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" placeholder="e.g. Director" />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Signatory email</label>
                  <input type="email" value={martpointEntity.signatoryEmail} onChange={(e) => setMartpointEntity({ ...martpointEntity, signatoryEmail: e.target.value })} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1">Partner owner name</label>
                  <input type="text" value={martpointEntity.ownerName} onChange={(e) => setMartpointEntity({ ...martpointEntity, ownerName: e.target.value })} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" placeholder="Partner manager / owner" />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Partner owner email</label>
                  <input type="email" value={martpointEntity.ownerEmail} onChange={(e) => setMartpointEntity({ ...martpointEntity, ownerEmail: e.target.value })} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" />
                </div>
              </div>
            </CardContent>
            <CardFooter className="border-t pt-4 flex items-center justify-end gap-3 flex-wrap">
              {message.martpointEntity && (
                <span className={`text-sm px-2 py-1 rounded ${message.martpointEntity.includes("success") ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}>
                  {message.martpointEntity}
                </span>
              )}
              <Button type="button" onClick={() => doSave("martpointEntity", { martpointEntity })} disabled={saving["martpointEntity"]}>
                {saving["martpointEntity"] ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Save Entity
              </Button>
            </CardFooter>
          </Card>

          <Card className={activeTab === "content" ? "hidden" : ""}>
            <CardHeader>
              <CardTitle>Social Media Links</CardTitle>
              <CardDescription>Links to your social media profiles displayed in the footer.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">Facebook URL</label>
                <input
                  type="url"
                  value={social.facebook}
                  onChange={(e) => setSocial({ ...social, facebook: e.target.value })}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  placeholder="https://facebook.com/martpoint.ng"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Instagram URL</label>
                <input
                  type="url"
                  value={social.instagram}
                  onChange={(e) => setSocial({ ...social, instagram: e.target.value })}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  placeholder="https://instagram.com/martpoint.ng"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Twitter / X URL</label>
                <input
                  type="url"
                  value={social.twitter}
                  onChange={(e) => setSocial({ ...social, twitter: e.target.value })}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  placeholder="https://x.com/martpointng"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">LinkedIn URL</label>
                <input
                  type="url"
                  value={social.linkedin}
                  onChange={(e) => setSocial({ ...social, linkedin: e.target.value })}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  placeholder="https://linkedin.com/company/martpoint"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">YouTube URL</label>
                <input
                  type="url"
                  value={social.youtube}
                  onChange={(e) => setSocial({ ...social, youtube: e.target.value })}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  placeholder="https://youtube.com/@martpoint"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">TikTok URL</label>
                <input
                  type="url"
                  value={social.tiktok}
                  onChange={(e) => setSocial({ ...social, tiktok: e.target.value })}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  placeholder="https://tiktok.com/@martpoint"
                />
              </div>
            </CardContent>
            <CardFooter className="border-t pt-4 flex items-center justify-end gap-3 flex-wrap">
              {message.social && (
                <span className={`text-sm px-2 py-1 rounded ${message.social.includes("success") ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}>
                  {message.social}
                </span>
              )}
              <Button type="button" onClick={() => doSave("social", { social })} disabled={saving["social"]}>
                {saving["social"] ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Save Social
              </Button>
            </CardFooter>
          </Card>

          <Card className={activeTab === "content" ? "hidden" : ""}>
            <CardHeader>
              <CardTitle>Search Console</CardTitle>
              <CardDescription>Google Search Console site verification code.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">Verification Code</label>
                <input
                  type="text"
                  value={searchConsole.verificationCode}
                  onChange={(e) => setSearchConsole({ verificationCode: e.target.value })}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  placeholder="google-site-verification=abc123..."
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Paste the full verification meta tag content from Google Search Console.
                </p>
                <div className="mt-3 flex flex-col gap-2">
                  <a
                    href="https://search.google.com/search-console"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-retail hover:underline inline-flex items-center gap-1"
                  >
                    Open Google Search Console →
                  </a>
                  <p className="text-xs text-muted-foreground">
                    After saving, verify by visiting your homepage and checking the page source for the <code>google-site-verification</code> meta tag. Then click &quot;Verify&quot; in Search Console.
                  </p>
                </div>
              </div>
            </CardContent>
            <CardFooter className="border-t pt-4 flex items-center justify-end gap-3 flex-wrap">
              {message.searchConsole && (
                <span className={`text-sm px-2 py-1 rounded ${message.searchConsole.includes("success") ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}>
                  {message.searchConsole}
                </span>
              )}
              <Button type="button" onClick={() => doSave("searchConsole", { searchConsole })} disabled={saving["searchConsole"]}>
                {saving["searchConsole"] ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Save Search Console
              </Button>
            </CardFooter>
          </Card>

          <Card id="openai-configuration" className={activeTab === "content" ? "hidden" : ""}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Wand2 className="w-5 h-5 text-retail" />
                AI Provider Configuration
              </CardTitle>
              <CardDescription>Configure providers once, choose which one runs first, and optionally enable automatic fallback. Credentials stay in admin settings.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-sm font-medium">Active AI provider</label>
                  <select value={ai.activeProvider} onChange={(e) => setAi({ ...ai, activeProvider: e.target.value as AiProviderId })} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
                    {(Object.keys(AI_PROVIDER_DEFAULTS) as AiProviderId[]).map((id) => <option key={id} value={id}>{AI_PROVIDER_DEFAULTS[id].label}</option>)}
                  </select>
                  <p className="mt-1 text-xs text-muted-foreground">The selected provider is tried first for AI requests.</p>
                </div>
                <label className="flex items-center gap-2 self-end rounded-md border p-3 text-sm">
                  <input type="checkbox" checked={ai.fallbackEnabled} onChange={(e) => setAi({ ...ai, fallbackEnabled: e.target.checked })} />
                  Automatically try enabled providers if the active provider fails
                </label>
              </div>
              <div className="space-y-4">
                {(Object.keys(AI_PROVIDER_DEFAULTS) as AiProviderId[]).map((id) => {
                  const provider = ai.providers[id]
                  const defaults = AI_PROVIDER_DEFAULTS[id]
                  return (
                    <section key={id} className="rounded-xl border p-4">
                      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h3 className="font-semibold">{defaults.label}{ai.activeProvider === id ? " · Active" : ""}</h3>
                          <p className="text-xs text-muted-foreground">Configure a key, endpoint and model for this provider.</p>
                        </div>
                        <label className="flex items-center gap-2 text-sm">
                          <input type="checkbox" checked={provider.enabled} onChange={(e) => setAi({ ...ai, providers: { ...ai.providers, [id]: { ...provider, enabled: e.target.checked } } })} />
                          Enable as fallback
                        </label>
                      </div>
                      <div className="grid gap-3 md:grid-cols-3">
                        <div>
                          <label className="mb-1 block text-xs font-medium">API key</label>
                          <input type="password" autoComplete="new-password" value={provider.apiKey} onChange={(e) => setAi({ ...ai, providers: { ...ai.providers, [id]: { ...provider, apiKey: e.target.value } } })} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" placeholder="Paste provider API key" />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-medium">Base URL</label>
                          <input type="url" value={provider.baseUrl} onChange={(e) => setAi({ ...ai, providers: { ...ai.providers, [id]: { ...provider, baseUrl: e.target.value } } })} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" placeholder={defaults.baseUrl || "https://your-provider.example/v1"} />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-medium">Model ID</label>
                          <input type="text" value={provider.model} onChange={(e) => setAi({ ...ai, providers: { ...ai.providers, [id]: { ...provider, model: e.target.value } } })} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" placeholder={defaults.model || "provider-model-name"} />
                        </div>
                      </div>
                      {id === "xiaomi" && <p className="mt-2 text-xs text-muted-foreground">MiMo pay-as-you-go uses <code>https://api.xiaomimimo.com/v1</code> and a model such as <code>mimo-v2.6-pro</code>. For Token Plan keys (tp-/ttp-), use the exact OpenAI-compatible Base URL shown on your MiMo Token Plan page.</p>}
                    </section>
                  )
                })}
              </div>
            </CardContent>
            <CardFooter className="flex flex-wrap items-center justify-end gap-3 border-t pt-4">
              {message.ai && <span className={`rounded px-2 py-1 text-sm ${message.ai.includes("success") ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}>{message.ai}</span>}
              <Button type="button" onClick={() => doSave("ai", { ai })} disabled={saving.ai}>
                {saving.ai ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Save AI Settings
              </Button>
            </CardFooter>
          </Card>

          <VerifyMeSettingsCard className={activeTab === "content" ? "hidden" : ""} />

          <GoogleMeetSettingsCard className={activeTab === "content" ? "hidden" : ""} />

          <DriveSettingsCard className={activeTab === "content" ? "hidden" : ""} />

          <Card className={activeTab === "content" ? "hidden" : ""}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-retail" />
                Security — Bot Protection (Captcha)
              </CardTitle>
              <CardDescription>
                Protects all public forms (contact, demo, quote, brochure, careers, estimate, partner application) from spam and bots.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">Captcha Provider</label>
                <select
                  value={security.captchaProvider}
                  onChange={(e) => setSecurity({ ...security, captchaProvider: e.target.value as SecuritySettings["captchaProvider"] })}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="recaptcha">Google reCAPTCHA v2 Invisible (recommended)</option>
                  <option value="turnstile">Cloudflare Turnstile</option>
                </select>
                <p className="text-xs text-muted-foreground mt-1">
                  reCAPTCHA works on all domains including .com.ng. Environment variables (NEXT_PUBLIC_RECAPTCHA_SITE_KEY / RECAPTCHA_SECRET_KEY or NEXT_PUBLIC_TURNSTILE_SITE_KEY / TURNSTILE_SECRET_KEY) take precedence when set.
                </p>
              </div>

              {security.captchaProvider === "recaptcha" ? (
                <>
                  <div>
                    <label className="block text-sm font-medium mb-1">reCAPTCHA Site Key</label>
                    <input
                      type="text"
                      value={security.recaptchaSiteKey}
                      onChange={(e) => setSecurity({ ...security, recaptchaSiteKey: e.target.value })}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      placeholder="6Lc..."
                    />
                    <p className="text-xs text-muted-foreground mt-1">
                      Public key rendered by the invisible widget. Register a <strong>reCAPTCHA v2 → Invisible reCAPTCHA badge</strong> site.
                    </p>
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">reCAPTCHA Secret Key</label>
                    <input
                      type="password"
                      value={security.recaptchaSecretKey}
                      onChange={(e) => setSecurity({ ...security, recaptchaSecretKey: e.target.value })}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      placeholder="6Lc..."
                    />
                    <p className="text-xs text-muted-foreground mt-1">
                      Server-side verification key. Get both keys from the{" "}
                      <a href="https://www.google.com/recaptcha/admin/create" target="_blank" rel="noopener noreferrer" className="text-retail underline">Google reCAPTCHA admin console</a>.
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="block text-sm font-medium mb-1">Turnstile Site Key</label>
                    <input
                      type="text"
                      value={security.turnstileSiteKey}
                      onChange={(e) => setSecurity({ ...security, turnstileSiteKey: e.target.value })}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      placeholder="0x4AAAAAAA..."
                    />
                    <p className="text-xs text-muted-foreground mt-1">
                      Public key rendered in the form widget. Note: Turnstile may not accept some regional domains (e.g. .com.ng).
                    </p>
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Turnstile Secret Key</label>
                    <input
                      type="password"
                      value={security.turnstileSecretKey}
                      onChange={(e) => setSecurity({ ...security, turnstileSecretKey: e.target.value })}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      placeholder="0x4AAAAAAA..."
                    />
                    <p className="text-xs text-muted-foreground mt-1">
                      Server-side verification key. Get both keys from the{" "}
                      <a href="https://dash.cloudflare.com/?to=/:account/turnstile" target="_blank" rel="noopener noreferrer" className="text-retail underline">Cloudflare dashboard → Turnstile</a>.
                    </p>
                  </div>
                </>
              )}
            </CardContent>
            <CardFooter className="border-t pt-4 flex items-center justify-end gap-3 flex-wrap">
              {message.security && (
                <span className={`text-sm px-2 py-1 rounded ${message.security.includes("success") ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}>
                  {message.security}
                </span>
              )}
              <Button type="button" onClick={() => doSave("security", { security })} disabled={saving["security"]}>
                {saving["security"] ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Save Security
              </Button>
            </CardFooter>
          </Card>

          <Card className={activeTab === "configuration" ? "hidden" : "lg:col-span-2"}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MousePointerClick className="w-5 h-5 text-retail" />
                Pop Up
              </CardTitle>
              <CardDescription>Control the exit-intent popup behaviour and content.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-3">
                <input
                  type="checkbox"
                  id="popup-enabled"
                  checked={popup.enabled}
                  onChange={(e) => setPopup({ ...popup, enabled: e.target.checked })}
                  className="h-4 w-4 rounded border-border"
                />
                <label htmlFor="popup-enabled" className="text-sm font-medium">Enable Pop Up</label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1">Trigger</label>
                  <select
                    value={popup.trigger}
                    onChange={(e) => setPopup({ ...popup, trigger: e.target.value as PopupSettings["trigger"] })}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  >
                    <option value="mouseleave">Mouse Leave</option>
                    <option value="timer">Timer</option>
                    <option value="both">Both</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Delay (seconds)</label>
                  <input
                    type="number"
                    min={0}
                    max={300}
                    value={popup.delaySeconds}
                    onChange={(e) => setPopup({ ...popup, delaySeconds: Number(e.target.value) || 0 })}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    placeholder="0"
                  />
                  <p className="text-xs text-muted-foreground mt-1">Delay before popup appears (0 = immediate).</p>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Max Shows Per Session</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={popup.maxShowsPerSession}
                  onChange={(e) => setPopup({ ...popup, maxShowsPerSession: Number(e.target.value) || 1 })}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Pop Up Title</label>
                <input
                  type="text"
                  value={popup.title}
                  onChange={(e) => setPopup({ ...popup, title: e.target.value })}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1">Price Text</label>
                  <input
                    type="text"
                    value={popup.priceText}
                    onChange={(e) => setPopup({ ...popup, priceText: e.target.value })}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Price Subtext</label>
                  <input
                    type="text"
                    value={popup.priceSubtext}
                    onChange={(e) => setPopup({ ...popup, priceSubtext: e.target.value })}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1">CTA Button Text</label>
                  <input
                    type="text"
                    value={popup.ctaText}
                    onChange={(e) => setPopup({ ...popup, ctaText: e.target.value })}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">CTA Link</label>
                  <input
                    type="url"
                    value={popup.ctaLink}
                    onChange={(e) => setPopup({ ...popup, ctaLink: e.target.value })}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
              </div>
            </CardContent>
            <CardFooter className="border-t pt-4 flex items-center justify-end gap-3 flex-wrap">
              {message.popup && (
                <span className={`text-sm px-2 py-1 rounded ${message.popup.includes("success") ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}>
                  {message.popup}
                </span>
              )}
              <Button type="button" onClick={() => doSave("popup", { popup })} disabled={saving["popup"]}>
                {saving["popup"] ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Save Pop Up
              </Button>
            </CardFooter>
          </Card>

          <Card className={activeTab === "configuration" ? "hidden" : ""}>
            <CardHeader>
              <CardTitle>Header Branding</CardTitle>
              <CardDescription>Logo and top navigation call-to-action buttons.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">Logo</label>
                <div className="flex items-center gap-4">
                  {header.logo && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={header.logo} alt="Header logo preview" className="h-12 w-auto rounded border border-border" />
                  )}
                  <label className="inline-flex items-center gap-2 px-3 py-2 rounded-md border border-input bg-background text-sm font-medium cursor-pointer hover:bg-muted transition-colors">
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0]
                        if (file) uploadLogo(file, "header")
                      }}
                    />
                    {uploading.header ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      "Upload Logo"
                    )}
                  </label>
                </div>
                <input
                  type="text"
                  value={header.logo}
                  onChange={(e) => setHeader({ ...header, logo: e.target.value })}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-2"
                  placeholder="/logo.webp"
                />
                <p className="text-xs text-muted-foreground mt-1">Path to logo image (e.g., /logo.webp or /uploads/logo.webp)</p>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Favicon</label>
                <div className="flex items-center gap-4">
                  {header.favicon && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={header.favicon} alt="Favicon preview" className="w-8 h-8 rounded border border-border" />
                  )}
                  <label className="inline-flex items-center gap-2 px-3 py-2 rounded-md border border-input bg-background text-sm font-medium cursor-pointer hover:bg-muted transition-colors">
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0]
                        if (file) uploadLogo(file, "header", "favicon")
                      }}
                    />
                    {uploading.header ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      "Upload Favicon"
                    )}
                  </label>
                </div>
                <input
                  type="text"
                  value={header.favicon}
                  onChange={(e) => setHeader({ ...header, favicon: e.target.value })}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-2"
                  placeholder="/icon.webp"
                />
                <p className="text-xs text-muted-foreground mt-1">Path to favicon (e.g., /icon.webp or /uploads/favicon.webp)</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1">Primary CTA Text</label>
                  <input
                    type="text"
                    value={header.ctaText}
                    onChange={(e) => setHeader({ ...header, ctaText: e.target.value })}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    placeholder="Book Demo"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Primary CTA Link</label>
                  <input
                    type="url"
                    value={header.ctaLink}
                    onChange={(e) => setHeader({ ...header, ctaLink: e.target.value })}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    placeholder="https://wa.me/..."
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1">Secondary CTA Text</label>
                  <input
                    type="text"
                    value={header.secondaryCtaText}
                    onChange={(e) => setHeader({ ...header, secondaryCtaText: e.target.value })}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    placeholder="Request Quote"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Secondary CTA Link</label>
                  <input
                    type="url"
                    value={header.secondaryCtaLink}
                    onChange={(e) => setHeader({ ...header, secondaryCtaLink: e.target.value })}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    placeholder="https://wa.me/..."
                  />
                </div>
              </div>
            </CardContent>
            <CardFooter className="border-t pt-4 flex items-center justify-end gap-3 flex-wrap">
              {message.header && (
                <span className={`text-sm px-2 py-1 rounded ${message.header.includes("success") ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}>
                  {message.header}
                </span>
              )}
              <Button type="button" onClick={() => doSave("header", { header })} disabled={saving["header"]}>
                {saving["header"] ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Save Header
              </Button>
            </CardFooter>
          </Card>

          <Card className={activeTab === "configuration" ? "hidden" : ""}>
            <CardHeader>
              <CardTitle>Footer Branding</CardTitle>
              <CardDescription>Logo, description, and bottom bar text shown in the site footer.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">Footer Logo</label>
                <div className="flex items-center gap-4">
                  {footer.logo && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={footer.logo} alt="Footer logo preview" className="h-12 w-auto rounded border border-border" />
                  )}
                  <label className="inline-flex items-center gap-2 px-3 py-2 rounded-md border border-input bg-background text-sm font-medium cursor-pointer hover:bg-muted transition-colors">
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0]
                        if (file) uploadLogo(file, "footer")
                      }}
                    />
                    {uploading.footer ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      "Upload Logo"
                    )}
                  </label>
                </div>
                <input
                  type="text"
                  value={footer.logo}
                  onChange={(e) => setFooter({ ...footer, logo: e.target.value })}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-2"
                  placeholder="/logo.webp"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Description</label>
                <textarea
                  value={footer.description}
                  onChange={(e) => setFooter({ ...footer, description: e.target.value })}
                  rows={3}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm resize-none"
                  placeholder="Short paragraph describing your business..."
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1">Copyright Text</label>
                  <input
                    type="text"
                    value={footer.copyrightText}
                    onChange={(e) => setFooter({ ...footer, copyrightText: e.target.value })}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    placeholder="MartPoint. All rights reserved."
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Tagline</label>
                  <input
                    type="text"
                    value={footer.tagline}
                    onChange={(e) => setFooter({ ...footer, tagline: e.target.value })}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    placeholder="Built for African businesses."
                  />
                </div>
              </div>
            </CardContent>
            <CardFooter className="border-t pt-4 flex items-center justify-end gap-3 flex-wrap">
              {message.footer && (
                <span className={`text-sm px-2 py-1 rounded ${message.footer.includes("success") ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}>
                  {message.footer}
                </span>
              )}
              <Button type="button" onClick={() => doSave("footer", { footer })} disabled={saving["footer"]}>
                {saving["footer"] ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Save Footer
              </Button>
            </CardFooter>
          </Card>

          <Card className={activeTab === "configuration" ? "hidden" : "lg:col-span-2"}>
            <CardHeader>
              <CardTitle>Pricing Plans</CardTitle>
              <CardDescription>Edit Retail Cloud plan tiers, Retail Offline, and ERP plan details. Cloud plan capacity limits are set by the approved pricing baseline and are not editable here.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* Cloud Plan */}
              <div className="border border-border rounded-lg p-4 space-y-4">
                <h3 className="text-sm font-semibold text-foreground">Cloud Plan</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium mb-1">Plan Name</label>
                    <input
                      type="text"
                      value={pricing.cloud.name}
                      onChange={(e) => setPricing((prev) => ({ ...prev, cloud: { ...prev.cloud, name: e.target.value } }))}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Badge</label>
                    <input
                      type="text"
                      value={pricing.cloud.badge}
                      onChange={(e) => setPricing((prev) => ({ ...prev, cloud: { ...prev.cloud, badge: e.target.value } }))}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Price</label>
                    <input
                      type="text"
                      value={pricing.cloud.price}
                      onChange={(e) => setPricing((prev) => ({ ...prev, cloud: { ...prev.cloud, price: e.target.value } }))}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Period</label>
                    <input
                      type="text"
                      value={pricing.cloud.period}
                      onChange={(e) => setPricing((prev) => ({ ...prev, cloud: { ...prev.cloud, period: e.target.value } }))}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Branches Included</label>
                    <input
                      type="number"
                      value={pricing.cloud.branchesIncluded}
                      onChange={(e) => setPricing((prev) => ({ ...prev, cloud: { ...prev.cloud, branchesIncluded: Number(e.target.value) } }))}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Users Included</label>
                    <input
                      type="number"
                      value={pricing.cloud.usersIncluded}
                      onChange={(e) => setPricing((prev) => ({ ...prev, cloud: { ...prev.cloud, usersIncluded: Number(e.target.value) } }))}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Branch Addon Price</label>
                    <input
                      type="text"
                      value={pricing.cloud.branchAddonPrice}
                      onChange={(e) => setPricing((prev) => ({ ...prev, cloud: { ...prev.cloud, branchAddonPrice: e.target.value } }))}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">CTA Text</label>
                    <input
                      type="text"
                      value={pricing.cloud.ctaText}
                      onChange={(e) => setPricing((prev) => ({ ...prev, cloud: { ...prev.cloud, ctaText: e.target.value } }))}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Description</label>
                  <input
                    type="text"
                    value={pricing.cloud.description}
                    onChange={(e) => setPricing((prev) => ({ ...prev, cloud: { ...prev.cloud, description: e.target.value } }))}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Features (one per line)</label>
                  <textarea
                    value={pricing.cloud.features}
                    onChange={(e) => setPricing((prev) => ({ ...prev, cloud: { ...prev.cloud, features: e.target.value } }))}
                    rows={8}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm resize-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">CTA Link</label>
                  <input
                    type="url"
                    value={pricing.cloud.ctaLink}
                    onChange={(e) => setPricing((prev) => ({ ...prev, cloud: { ...prev.cloud, ctaLink: e.target.value } }))}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {/* Retail Cloud Plan Tiers */}
              {pricing.cloudPlans.map((plan, index) => (
                <div key={plan.id} className="border border-border rounded-lg p-4 space-y-4">
                  <h3 className="text-sm font-semibold text-foreground">Retail Cloud — {plan.name}</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium mb-1">Plan Name</label>
                      <input
                        type="text"
                        value={plan.name}
                        onChange={(e) => setPricing((prev) => {
                          const next = [...prev.cloudPlans]
                          next[index] = { ...next[index], name: e.target.value }
                          return { ...prev, cloudPlans: next }
                        })}
                        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium mb-1">Badge</label>
                      <input
                        type="text"
                        value={plan.badge}
                        onChange={(e) => setPricing((prev) => {
                          const next = [...prev.cloudPlans]
                          next[index] = { ...next[index], badge: e.target.value }
                          return { ...prev, cloudPlans: next }
                        })}
                        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium mb-1">Annual Price</label>
                      <input
                        type="text"
                        value={plan.price}
                        onChange={(e) => setPricing((prev) => {
                          const next = [...prev.cloudPlans]
                          next[index] = { ...next[index], price: e.target.value }
                          return { ...prev, cloudPlans: next }
                        })}
                        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium mb-1">CTA Text</label>
                      <input
                        type="text"
                        value={plan.ctaText}
                        onChange={(e) => setPricing((prev) => {
                          const next = [...prev.cloudPlans]
                          next[index] = { ...next[index], ctaText: e.target.value }
                          return { ...prev, cloudPlans: next }
                        })}
                        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Description</label>
                    <input
                      type="text"
                      value={plan.description}
                      onChange={(e) => setPricing((prev) => {
                        const next = [...prev.cloudPlans]
                        next[index] = { ...next[index], description: e.target.value }
                        return { ...prev, cloudPlans: next }
                      })}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">CTA Link</label>
                    <input
                      type="text"
                      value={plan.ctaLink}
                      onChange={(e) => setPricing((prev) => {
                        const next = [...prev.cloudPlans]
                        next[index] = { ...next[index], ctaLink: e.target.value }
                        return { ...prev, cloudPlans: next }
                      })}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              ))}

              {/* Offline Plan */}
              <div className="border border-border rounded-lg p-4 space-y-4">
                <h3 className="text-sm font-semibold text-foreground">Offline Plan</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium mb-1">Plan Name</label>
                    <input
                      type="text"
                      value={pricing.offline.name}
                      onChange={(e) => setPricing((prev) => ({ ...prev, offline: { ...prev.offline, name: e.target.value } }))}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Badge</label>
                    <input
                      type="text"
                      value={pricing.offline.badge}
                      onChange={(e) => setPricing((prev) => ({ ...prev, offline: { ...prev.offline, badge: e.target.value } }))}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Price</label>
                    <input
                      type="text"
                      value={pricing.offline.price}
                      onChange={(e) => setPricing((prev) => ({ ...prev, offline: { ...prev.offline, price: e.target.value } }))}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Period</label>
                    <input
                      type="text"
                      value={pricing.offline.period}
                      onChange={(e) => setPricing((prev) => ({ ...prev, offline: { ...prev.offline, period: e.target.value } }))}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Branch Addon Price</label>
                    <input
                      type="text"
                      value={pricing.offline.branchAddonPrice}
                      onChange={(e) => setPricing((prev) => ({ ...prev, offline: { ...prev.offline, branchAddonPrice: e.target.value } }))}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Support Renewal</label>
                    <input
                      type="text"
                      value={pricing.offline.supportRenewal || ""}
                      onChange={(e) => setPricing((prev) => ({ ...prev, offline: { ...prev.offline, supportRenewal: e.target.value } }))}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">CTA Text</label>
                    <input
                      type="text"
                      value={pricing.offline.ctaText}
                      onChange={(e) => setPricing((prev) => ({ ...prev, offline: { ...prev.offline, ctaText: e.target.value } }))}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Description</label>
                  <input
                    type="text"
                    value={pricing.offline.description}
                    onChange={(e) => setPricing((prev) => ({ ...prev, offline: { ...prev.offline, description: e.target.value } }))}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Features (one per line)</label>
                  <textarea
                    value={pricing.offline.features}
                    onChange={(e) => setPricing((prev) => ({ ...prev, offline: { ...prev.offline, features: e.target.value } }))}
                    rows={6}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm resize-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">CTA Link</label>
                  <input
                    type="url"
                    value={pricing.offline.ctaLink}
                    onChange={(e) => setPricing((prev) => ({ ...prev, offline: { ...prev.offline, ctaLink: e.target.value } }))}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {/* ERP Plans */}
              {pricing.erp.map((plan, index) => (
                <div key={plan.name} className="border border-border rounded-lg p-4 space-y-4">
                  <h3 className="text-sm font-semibold text-foreground">ERP Plan — {plan.name} (internal, not shown on the public pricing page)</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium mb-1">Plan Name</label>
                      <input
                        type="text"
                        value={plan.name}
                        onChange={(e) => setPricing((prev) => {
                          const next = [...prev.erp]
                          next[index] = { ...next[index], name: e.target.value }
                          return { ...prev, erp: next }
                        })}
                        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium mb-1">Badge</label>
                      <input
                        type="text"
                        value={plan.badge}
                        onChange={(e) => setPricing((prev) => {
                          const next = [...prev.erp]
                          next[index] = { ...next[index], badge: e.target.value }
                          return { ...prev, erp: next }
                        })}
                        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium mb-1">Price</label>
                      <input
                        type="text"
                        value={plan.price}
                        onChange={(e) => setPricing((prev) => {
                          const next = [...prev.erp]
                          next[index] = { ...next[index], price: e.target.value }
                          return { ...prev, erp: next }
                        })}
                        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium mb-1">Period</label>
                      <input
                        type="text"
                        value={plan.period}
                        onChange={(e) => setPricing((prev) => {
                          const next = [...prev.erp]
                          next[index] = { ...next[index], period: e.target.value }
                          return { ...prev, erp: next }
                        })}
                        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium mb-1">Branches Included</label>
                      <input
                        type="number"
                        value={plan.branchesIncluded}
                        onChange={(e) => setPricing((prev) => {
                          const next = [...prev.erp]
                          next[index] = { ...next[index], branchesIncluded: Number(e.target.value) }
                          return { ...prev, erp: next }
                        })}
                        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium mb-1">Users Included</label>
                      <input
                        type="number"
                        value={plan.usersIncluded}
                        onChange={(e) => setPricing((prev) => {
                          const next = [...prev.erp]
                          next[index] = { ...next[index], usersIncluded: Number(e.target.value) }
                          return { ...prev, erp: next }
                        })}
                        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium mb-1">CTA Text</label>
                      <input
                        type="text"
                        value={plan.ctaText}
                        onChange={(e) => setPricing((prev) => {
                          const next = [...prev.erp]
                          next[index] = { ...next[index], ctaText: e.target.value }
                          return { ...prev, erp: next }
                        })}
                        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium mb-1">CTA Link</label>
                      <input
                        type="text"
                        value={plan.ctaLink}
                        onChange={(e) => setPricing((prev) => {
                          const next = [...prev.erp]
                          next[index] = { ...next[index], ctaLink: e.target.value }
                          return { ...prev, erp: next }
                        })}
                        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Description</label>
                    <input
                      type="text"
                      value={plan.description}
                      onChange={(e) => setPricing((prev) => {
                        const next = [...prev.erp]
                        next[index] = { ...next[index], description: e.target.value }
                        return { ...prev, erp: next }
                      })}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Features (one per line)</label>
                    <textarea
                      value={plan.features}
                      onChange={(e) => setPricing((prev) => {
                        const next = [...prev.erp]
                        next[index] = { ...next[index], features: e.target.value }
                        return { ...prev, erp: next }
                      })}
                      rows={5}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm resize-none"
                    />
                  </div>
                </div>
              ))}
            </CardContent>
            <CardFooter className="border-t pt-4 flex items-center justify-end gap-3 flex-wrap">
              {message.pricing && (
                <span className={`text-sm px-2 py-1 rounded ${message.pricing.includes("success") ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}>
                  {message.pricing}
                </span>
              )}
              <Button type="button" onClick={() => doSave("pricing", {
                pricing: {
                  cloud: { ...pricing.cloud, features: pricing.cloud.features.split("\n").map((f) => f.trim()).filter(Boolean) },
                  cloudPlans: pricing.cloudPlans,
                  offline: { ...pricing.offline, features: pricing.offline.features.split("\n").map((f) => f.trim()).filter(Boolean) },
                  erp: pricing.erp.map((plan) => ({ ...plan, features: plan.features.split("\n").map((f) => f.trim()).filter(Boolean) })),
                },
              })} disabled={saving["pricing"]}>
                {saving["pricing"] ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Save Pricing
              </Button>
            </CardFooter>
          </Card>

          <div className="lg:col-span-2 flex flex-col sm:flex-row items-start sm:items-center gap-3">
            {message.all && (
              <div className={`text-sm px-3 py-2 rounded-md ${message.all.includes("success") ? "bg-green-100 text-green-800 border border-green-200" : "bg-red-100 text-red-800 border border-red-200"}`}>
                {message.all}
              </div>
            )}
            <Button type="submit" disabled={saving["all"]}>
              {saving["all"] ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Save className="mr-2 h-4 w-4" />
                  Save All Changes
                </>
              )}
            </Button>
          </div>

          {/* Omnichannel Settings */}
          <Card className="hidden">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MessageCircle className="w-5 h-5" />
                Omnichannel — Azera Live Chat
              </CardTitle>
              <CardDescription>
                Configure WhatsApp, Messenger, Instagram DM, and Google Reviews for customer chat.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <label className="block text-sm font-medium mb-1">WhatsApp Business API</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium mb-1">Phone ID</label>
                    <input
                      type="text"
                      value={omnichannel.whatsappPhoneId}
                      onChange={(e) => setOmnichannel({ ...omnichannel, whatsappPhoneId: e.target.value })}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      placeholder="123456789012345"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Access Token</label>
                    <input
                      type="password"
                      value={omnichannel.whatsappAccessToken}
                      onChange={(e) => setOmnichannel({ ...omnichannel, whatsappAccessToken: e.target.value })}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      placeholder="EAAxxxxxxxxx"
                    />
                  </div>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  Webhook URL: <code className="bg-muted px-1 py-0.5 rounded">/api/azera/webhook/meta</code>
                </p>
              </div>

              <div className="space-y-2 pt-4 border-t border-border/50">
                <label className="block text-sm font-medium mb-1">Messenger (Facebook)</label>
                <input
                  type="text"
                  value={omnichannel.messengerPageId}
                  onChange={(e) => setOmnichannel({ ...omnichannel, messengerPageId: e.target.value })}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  placeholder="Messenger Page ID"
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Webhook URL: <code className="bg-muted px-1 py-0.5 rounded">/api/azera/webhook/messenger</code>
                </p>
              </div>

              <div className="space-y-2 pt-4 border-t border-border/50">
                <label className="block text-sm font-medium mb-1">Instagram DM</label>
                <input
                  type="text"
                  value={omnichannel.instagramAccountId}
                  onChange={(e) => setOmnichannel({ ...omnichannel, instagramAccountId: e.target.value })}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  placeholder="Instagram Account ID"
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Webhook URL: <code className="bg-muted px-1 py-0.5 rounded">/api/azera/webhook/instagram</code>
                </p>
              </div>

              <div className="space-y-2 pt-4 border-t border-border/50">
                <label className="block text-sm font-medium mb-1">Google Reviews</label>
                <div className="flex items-center gap-2 mb-2">
                  <input
                    type="checkbox"
                    id="google-review-enabled"
                    checked={omnichannel.googleReviewEnabled}
                    onChange={(e) => setOmnichannel({ ...omnichannel, googleReviewEnabled: e.target.checked })}
                    className="h-4 w-4 rounded border-border"
                  />
                  <label htmlFor="google-review-enabled" className="text-sm font-medium">
                    Enable Google review requests
                  </label>
                </div>
                <input
                  type="text"
                  value={omnichannel.googlePlaceId}
                  onChange={(e) => setOmnichannel({ ...omnichannel, googlePlaceId: e.target.value })}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  placeholder="Google Business Place ID"
                />
                <div>
                  <label className="block text-xs font-medium mb-1">Review Message</label>
                  <textarea
                    value={omnichannel.googleReviewMessage}
                    onChange={(e) => setOmnichannel({ ...omnichannel, googleReviewMessage: e.target.value })}
                    rows={2}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    placeholder="Hi {{name}}, how was your experience? Leave us a review: {{link}}"
                  />
                </div>
              </div>
            </CardContent>
            <CardFooter className="border-t pt-4 flex items-center justify-end gap-3 flex-wrap">
              {message.omnichannel && (
                <span className={`text-sm px-2 py-1 rounded ${message.omnichannel.includes("success") ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}>
                  {message.omnichannel}
                </span>
              )}
              <Button type="button" onClick={() => doSaveOmnichannel()} disabled={saving["omnichannel"]}>
                {saving["omnichannel"] ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <Save className="mr-2 h-4 w-4" />
                    Save Omnichannel
                  </>
                )}
              </Button>
            </CardFooter>
          </Card>
        </form>
      )}
    </div>
  )
}
