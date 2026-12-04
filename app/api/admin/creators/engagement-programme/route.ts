import { NextResponse } from "next/server"
import { z } from "zod"
import { authorizeAdmin } from "@/lib/admin-auth"
import { supabase, isSupabaseConfigured } from "@/lib/supabase"
import { recordAudit, auditContextFromSession } from "@/lib/audit"

export const dynamic = "force-dynamic"

const programmeSchema = z.object({
  name: z.string().trim().min(3).max(120),
  description: z.string().trim().max(4000),
  status: z.enum(["DRAFT", "ACTIVE", "PAUSED", "CLOSED"]),
  defaultTermMonths: z.number().int().min(1).max(60),
  approvalRequired: z.boolean(),
  renewalReviewDays: z.number().int().min(0).max(365),
  budgetLimitNaira: z.number().finite().min(0).nullable(),
  notificationSettings: z.object({
    emailEnabled: z.boolean().default(true),
    invitationReminderDays: z.array(z.number().int().min(1).max(30)).max(5).default([7, 3, 1]),
    deliverableReminderDays: z.array(z.number().int().min(1).max(30)).max(5).default([3, 1]),
    engagementExpiryDays: z.array(z.number().int().min(1).max(90)).max(5).default([30, 14, 7]),
  }).default({ emailEnabled: true, invitationReminderDays: [7, 3, 1], deliverableReminderDays: [3, 1], engagementExpiryDays: [30, 14, 7] }),
  defaultAgreementTemplateKey: z.string().trim().min(3).max(80),
  effectiveFrom: z.string().date().nullable(),
  effectiveUntil: z.string().date().nullable(),
})

export async function GET() {
  const { denied } = await authorizeAdmin("creator.settings.manage")
  if (denied) return denied
  if (!isSupabaseConfigured()) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 })

  const { data: programme, error } = await supabase
    .from("creator_engagement_programmes")
    .select("*")
    .eq("programme_key", "MARTPOINT_CEP")
    .single()
  if (error || !programme) return NextResponse.json({ error: "Programme configuration is unavailable. Apply the Creator Engagement Programme migration first." }, { status: 503 })

  const [types, tiers, templates] = await Promise.all([
    supabase.from("creator_engagement_types").select("id,type_key,name,description,industries,regions,languages,audiences,objectives,is_active,sort_order").eq("programme_id", programme.id).order("sort_order"),
    supabase.from("creator_engagement_tiers").select("id,tier_key,name,description,monthly_min_minor,monthly_max_minor,default_deliverables,is_active,sort_order").eq("programme_id", programme.id).order("sort_order"),
    supabase.from("creator_engagement_templates").select("id,template_key,name,version,status,required_variables,approved_at").eq("programme_id", programme.id).order("template_key"),
  ])
  if (types.error || tiers.error || templates.error) return NextResponse.json({ error: "Could not load programme configuration" }, { status: 500 })

  return NextResponse.json({
    programme: {
      id: programme.id,
      name: programme.name,
      description: programme.description,
      status: programme.status,
      invitationOnly: programme.invitation_only,
      defaultTermMonths: programme.default_term_months,
      approvalRequired: programme.approval_required,
      renewalReviewDays: programme.renewal_review_days,
      budgetLimitNaira: programme.budget_limit_minor == null ? null : Number(programme.budget_limit_minor) / 100,
      notificationSettings: { emailEnabled: true, invitationReminderDays: [7, 3, 1], deliverableReminderDays: [3, 1], engagementExpiryDays: [30, 14, 7], ...(programme.notification_settings || {}) },
      currency: programme.currency,
      defaultAgreementTemplateKey: programme.default_agreement_template_key,
      effectiveFrom: programme.effective_from,
      effectiveUntil: programme.effective_until,
    },
    types: types.data || [],
    tiers: (tiers.data || []).map((tier) => ({
      ...tier,
      monthly_min_naira: tier.monthly_min_minor == null ? null : Number(tier.monthly_min_minor) / 100,
      monthly_max_naira: tier.monthly_max_minor == null ? null : Number(tier.monthly_max_minor) / 100,
    })),
    templates: templates.data || [],
  })
}

export async function PUT(request: Request) {
  const { session, denied } = await authorizeAdmin("creator.settings.manage")
  if (denied) return denied
  if (!isSupabaseConfigured()) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 })

  let body: z.infer<typeof programmeSchema>
  try {
    body = programmeSchema.parse(await request.json())
  } catch (error) {
    return NextResponse.json({ error: error instanceof z.ZodError ? error.issues[0]?.message || "Invalid input" : "Invalid request" }, { status: 400 })
  }

  if (body.effectiveFrom && body.effectiveUntil && body.effectiveUntil < body.effectiveFrom) {
    return NextResponse.json({ error: "The effective end date must be on or after the start date." }, { status: 400 })
  }
  const { data: current, error: loadError } = await supabase.from("creator_engagement_programmes")
    .select("id,status").eq("programme_key", "MARTPOINT_CEP").single()
  if (loadError || !current) return NextResponse.json({ error: "Programme configuration is unavailable" }, { status: 503 })

  if (body.status === "ACTIVE") {
    const { data: template } = await supabase.from("creator_engagement_templates").select("id")
      .eq("programme_id", current.id).eq("template_key", body.defaultAgreementTemplateKey).eq("status", "APPROVED").maybeSingle()
    if (!template) return NextResponse.json({ error: "An approved agreement template is required before activating the programme." }, { status: 409 })
  }

  const { error } = await supabase.from("creator_engagement_programmes").update({
    name: body.name,
    description: body.description,
    status: body.status,
    default_term_months: body.defaultTermMonths,
    approval_required: body.approvalRequired,
    renewal_review_days: body.renewalReviewDays,
    budget_limit_minor: body.budgetLimitNaira == null ? null : Math.round(body.budgetLimitNaira * 100),
    notification_settings: body.notificationSettings,
    default_agreement_template_key: body.defaultAgreementTemplateKey,
    effective_from: body.effectiveFrom,
    effective_until: body.effectiveUntil,
    updated_by: session.userId,
    updated_at: new Date().toISOString(),
  }).eq("id", current.id)
  if (error) return NextResponse.json({ error: "Could not save programme configuration" }, { status: 500 })

  await recordAudit(auditContextFromSession(session, request), {
    action: "CREATOR_ENGAGEMENT_PROGRAMME_UPDATED",
    entityType: "creator_engagement_programme",
    entityId: current.id,
    metadata: { ...body, budgetLimitMinor: body.budgetLimitNaira == null ? null : Math.round(body.budgetLimitNaira * 100) },
  })
  return NextResponse.json({ success: true })
}
