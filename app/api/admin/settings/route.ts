import { NextResponse } from "next/server"
import { revalidateTag } from "next/cache"
import { isAdminAuthenticated } from "@/lib/admin-auth"
import { supabase, isSupabaseConfigured } from "@/lib/supabase"
import { getIntegrationDefaults } from "@/lib/integrations"
import { DEFAULT_SCHEDULING } from "@/lib/scheduling"
import { DEFAULT_MEETING_NOTES } from "@/lib/meeting-notes"
import { DEFAULT_DRIVE_SETTINGS } from "@/lib/drive-storage"
import { validateEmailSettings } from "@/lib/email-settings-guard"
import { DEFAULT_PROFILE_SIGNATURE_HTML, DEFAULT_PROFILE_SIGNATURE_SCALE } from "@/lib/email-signature"
import { normalizeMartPointPhone } from "@/lib/contact-info"

async function readSettings(): Promise<Record<string, unknown>> {
  if (!isSupabaseConfigured()) {
    return getDefaultSettings()
  }

  try {
    const { data, error } = await supabase
      .from("settings")
      .select("data")
      .eq("id", 1)
      .single()

    if (error || !data) {
      console.error("[Supabase Settings Read Error]", error)
      return getDefaultSettings()
    }

    const settings = (data.data as Record<string, unknown>) || getDefaultSettings()
    const general = (settings.general as Record<string, unknown> | undefined) || {}
    return { ...settings, general: { ...general, phone: normalizeMartPointPhone(general.phone) } }
  } catch {
    return getDefaultSettings()
  }
}

function getDefaultSettings() {
  return {
    seo: {
      title: "MartPoint — Retail POS & Store Management Software for African Businesses",
      description:
        "Retail management software built for African stores. POS, inventory, online store, WhatsApp ordering and multi-branch control in one platform.",
      keywords: "pos software nigeria, retail software, inventory management, supermarket pos, restaurant pos",
      ogImage: "/og-image.jpg",
    },
    analytics: {
      ga4MeasurementId: "",
      gtmId: "",
      fbPixelId: "",
      tiktokPixelId: "",
      clarityId: "",
      hotjarId: "",
    },
    general: {
      supportPhone: "",
      contactEmail: "hello@martpoint.com.ng",
      whatsappNumber: "+2348037978230",
      phone: "+2342017001229",
      companyName: "MartPoint",
      accountNumber: "",
      googleReviewUrl: "https://g.page/r/Cb5Gukc0lQW8EBM/review",
    },
    email: {
      provider: "resend",
      resendApiKey: "",
      brevoApiKey: "",
      fromEmail: "MartPoint <hello@martpoint.com.ng>",
      notifyEmail: "",
      signature: "",
      signatureHtml: "",
      profileSignatureHtmlTemplate: DEFAULT_PROFILE_SIGNATURE_HTML,
      profileSignatureScale: DEFAULT_PROFILE_SIGNATURE_SCALE,
      smtp: { host: "", port: 465, secure: true, user: "", pass: "", fromEmail: "" },
      imap: { host: "", port: 993, secure: true, user: "", pass: "", mailbox: "INBOX" },
      routes: {
        lead_submission: "sales@martpoint.com.ng",
        career_application: "careers@martpoint.com.ng",
        creator_application: "creators@martpoint.com.ng",
        partner_application: "partners@martpoint.com.ng",
        business_growth_application: "sales@martpoint.com.ng",
        partner_quote_request: "sales@martpoint.com.ng",
        partner_lead_registration: "sales@martpoint.com.ng",
        partner_payout_request: "sales@martpoint.com.ng",
        partner_compliance_document: "sales@martpoint.com.ng",
        partner_assessment_review: "sales@martpoint.com.ng",
        onboarding_welcome: "",
        onboarding_invoice: "",
        onboarding_access: "",
        marketing: "",
        support_ticket: "support@martpoint.com.ng",
        quotation: "",
        customer_feedback: "support@martpoint.com.ng",
      },
    },
    social: {
      facebook: "",
      instagram: "",
      twitter: "",
      linkedin: "",
      youtube: "",
      tiktok: "",
    },
    searchConsole: {
      verificationCode: "",
    },
    openai: {
      apiKey: "",
    },
    xai: {
      apiKey: "",
      baseUrl: "",
      model: "",
    },
    security: {
      captchaProvider: "recaptcha",
      turnstileSiteKey: "",
      turnstileSecretKey: "",
      recaptchaSiteKey: "",
      recaptchaSecretKey: "",
    },
    popup: {
      enabled: true,
      trigger: "mouseleave",
      delaySeconds: 0,
      maxShowsPerSession: 1,
      title: "Start With MartPoint Retail Cloud",
      priceText: "₦99,999 / Year",
      priceSubtext: "Everything you need to run a modern retail business.",
      ctaText: "Get Started on WhatsApp",
      ctaLink: "https://wa.me/+2348037978230?text=Hi%2C%20I%20came%20across%20your%20website%20and%20I%27m%20interested%20in%20the%20MartPoint%20Retail%20Cloud%20plan.%20Can%20we%20talk%3F",
    },
    clientCheckins: {
      welcomeEnabled: true,
      dormantEnabled: false,
      founderName: "Ralph",
      founderEmail: "ralph@martpoint.com.ng",
      signatureImageUrl: "",
    },
    header: {
      logo: "/logo.webp",
      favicon: "/icon.webp",
      ctaText: "Book a Call",
      ctaLink: "https://wa.me/+2348037978230?text=Hi%2C%20I%20came%20across%20your%20website%20and%20I%27m%20interested%20in%20learning%20more%20about%20MartPoint%20Retail.%20Can%20we%20talk%3F",
      secondaryCtaText: "See Plans",
      secondaryCtaLink: "/pricing",
    },
    footer: {
      logo: "/logo.webp",
      description: "MartPoint helps businesses track sales, manage inventory, monitor staff and make better decisions with real-time insights.",
      copyrightText: "MartPoint. All rights reserved.",
      tagline: "Built for African businesses.",
    },
    martpointEntity: {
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
    },
    pricing: {
      cloud: {
        name: "MartPoint Retail Cloud",
        price: "₦99,999",
        period: "/ Year",
        badge: "Popular",
        description: "1 branch · 5 users · Standard Online Store included.",
        implementationNote: "Implementation is assessed and quoted according to your requirements, unless expressly included in your selected offer.",
        features: [
          "POS Sales & Checkout",
          "Inventory & Stock Control",
          "Online Store",
          "WhatsApp Ordering & Invoice",
          "QR Menu Ordering",
          "Payment Links",
          "PayPlan™ Installment Plans",
          "Loyalty & Rewards",
          "Customer Verification",
          "Collections Tracking",
          "Attendance (Face Capture)",
          "Daily Report",
          "Martpoint Assist",
          "Activation & Store Setup",
          "Mobile & Desktop Access",
        ],
        branchesIncluded: 1,
        usersIncluded: 5,
        branchAddonPrice: "₦50,000 / Year",
        ctaText: "Get Started",
        ctaLink: "https://wa.me/+2348037978230?text=Hi%2C%20I%20came%20across%20your%20website%20and%20I%27m%20interested%20in%20the%20MartPoint%20Retail%20Cloud%20plan.%20Can%20we%20talk%3F",
      },
      offline: {
        name: "MartPoint Retail Offline",
        price: "₦250,000",
        period: "one-time",
        badge: "Offline",
        description: "One-time licence for one branch and five users, installed locally. Works without internet. Includes the first 12 months of eligible updates and standard remote support.",
        features: [
          "POS Sales & Checkout",
          "Inventory & Stock Control",
          "Receipt Printing",
          "Barcode & SKU Management",
          "Customer & Supplier Records",
          "Staff Attendance (Face Capture)",
          "Daily Sales Report",
          "Multi-Branch (LAN Connected)",
          "Works Without Internet",
          "Local Installation",
          "First 12 Months Updates & Support",
        ],
        branchAddonPrice: "₦100,000 one-time",
        supportRenewal: "₦150,000 / Year",
        ctaText: "Request Offline Setup",
        ctaLink: "https://wa.me/+2348037978230?text=Hi%2C%20I%20came%20across%20your%20website%20and%20I%27m%20interested%20in%20the%20MartPoint%20Retail%20Offline%20setup.%20Can%20we%20talk%3F",
      },
      erp: [
        {
          name: "Growth",
          price: "₦85,000",
          period: "/ month",
          badge: "",
          description: "For SMEs ready to systematize operations",
          features: [
            "Up to 20 employees",
            "Accounting module",
            "Procurement module",
            "Basic HR & CRM",
            "Standard reports",
            "Email support",
          ],
          branchesIncluded: 1,
          usersIncluded: 5,
          ctaText: "Get Started",
          ctaLink: "https://wa.me/+2348037978230?text=Hi%2C%20I%27m%20interested%20in%20the%20MartPoint%20ERP%20Growth%20plan.%20Can%20we%20talk%3F",
        },
        {
          name: "Scale",
          price: "₦180,000",
          period: "/ month",
          badge: "Most Popular",
          description: "For multi-department businesses",
          features: [
            "Up to 100 employees",
            "Full accounting suite",
            "Advanced procurement",
            "Manufacturing module",
            "HR, CRM & approvals",
            "Custom reports",
            "Priority support",
          ],
          branchesIncluded: 1,
          usersIncluded: 10,
          ctaText: "Get Started",
          ctaLink: "https://wa.me/+2348037978230?text=Hi%2C%20I%27m%20interested%20in%20the%20MartPoint%20ERP%20Scale%20plan.%20Can%20we%20talk%3F",
        },
        {
          name: "Corporate",
          price: "Custom",
          period: "",
          badge: "Enterprise",
          description: "For enterprises with complex needs",
          features: [
            "Unlimited employees",
            "All modules included",
            "Custom workflows",
            "API access",
            "White-label options",
            "Dedicated support team",
          ],
          branchesIncluded: 0,
          usersIncluded: 0,
          ctaText: "Request Quote",
          ctaLink: "/request-quote",
        },
      ],
    },
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID || "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
      calendarId: "primary",
      email: "",
      connectedAt: "",
    },
    drive: DEFAULT_DRIVE_SETTINGS,
    scheduling: DEFAULT_SCHEDULING,
    meetingNotes: DEFAULT_MEETING_NOTES,
    ...getIntegrationDefaults(),
  }
}

async function writeSettings(settings: unknown): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: "Supabase not configured" }
  }

  try {
    const { error } = await supabase
      .from("settings")
      .upsert({ id: 1, data: settings, updated_at: new Date().toISOString() })

    if (error) {
      console.error("[Supabase Settings Write Error]", error)
      return { success: false, error: error.message }
    }

    return { success: true }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    console.error("[Settings Save Error]", message)
    return { success: false, error: message }
  }
}

export async function GET() {
  const authenticated = await isAdminAuthenticated()
  if (!authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const settings = await readSettings()
  // Never ship the Google refresh token to the browser; the UI only needs to know it exists.
  const google = (settings.google as Record<string, unknown> | undefined) || {}
  const adLeads = { ...((settings.adLeads as Record<string, unknown> | undefined) || {}) }
  // Meta App Secret now lives in the encrypted Meta credential store. Never return
  // the legacy plaintext value from the generic settings document to the browser.
  delete adLeads.metaAppSecret
  return NextResponse.json({
    ...settings,
    adLeads,
    communications: settings.communications ? {
      ...(settings.communications as Record<string, unknown>),
      sms: { ...((settings.communications as { sms?: Record<string, unknown> }).sms || {}), apiKey: undefined },
    } : undefined,
    google: { ...google, refreshToken: undefined, connected: Boolean(google.refreshToken) },
  })
}

export async function POST(request: Request) {
  const authenticated = await isAdminAuthenticated()
  if (!authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  try {
    const body = await request.json()
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 })
    }
    if (body.email && typeof body.email === "object" && !Array.isArray(body.email)) {
      const emailError = validateEmailSettings(body.email as Record<string, unknown>)
      if (emailError) {
        return NextResponse.json({ error: emailError }, { status: 400 })
      }
    }
    const current = await readSettings()
    const updated = { ...current }
    if (body.adLeads && typeof body.adLeads === "object" && !Array.isArray(body.adLeads)) {
      const safeAdLeads = { ...(body.adLeads as Record<string, unknown>) }
      // Credentials must be written through /api/admin/integrations/meta-ads.
      delete safeAdLeads.metaAppSecret
      body.adLeads = safeAdLeads
    }
    if (body.google && typeof body.google === "object") {
      // Refresh token is only ever written by the OAuth callback.
      const { refreshToken: _rt, connected: _c, ...rest } = body.google as Record<string, unknown>
      void _rt; void _c
      body.google = rest
    }
    if (body.drive && typeof body.drive === "object") {
      // Only accept known Drive keys so the browser cannot inject arbitrary config.
      const raw = body.drive as Record<string, unknown>
      body.drive = {
        rootFolderName: String(raw.rootFolderName ?? DEFAULT_DRIVE_SETTINGS.rootFolderName).slice(0, 120),
        rootFolderId: String(raw.rootFolderId || "").slice(0, 200),
        sharedDriveId: String(raw.sharedDriveId || "").slice(0, 200),
        mirrorToSupabase: Boolean(raw.mirrorToSupabase),
      }
    }
    for (const [key, value] of Object.entries(body)) {
      const existing = updated[key]
      updated[key] =
        existing && typeof existing === "object" && !Array.isArray(existing) &&
        value && typeof value === "object" && !Array.isArray(value)
          ? { ...(existing as Record<string, unknown>), ...(value as Record<string, unknown>) }
          : value
    }
    if (updated.adLeads && typeof updated.adLeads === "object") {
      updated.adLeads = { ...(updated.adLeads as Record<string, unknown>) }
      delete (updated.adLeads as Record<string, unknown>).metaAppSecret
    }

    const result = await writeSettings(updated)
    if (!result.success) {
      return NextResponse.json({ error: result.error || "Failed to save settings", details: result.error }, { status: 500 })
    }

    revalidateTag("settings", { expire: 0 })

    return NextResponse.json({ success: true, settings: updated })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error("[Settings POST Error]", message)
    return NextResponse.json({ error: message || "Invalid request body" }, { status: 400 })
  }
}
