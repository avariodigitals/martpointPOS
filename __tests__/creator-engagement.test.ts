import { describe, expect, it } from "vitest"
import { proposalHash, proposalMaximumExposureMinor, proposalSchema } from "@/lib/creator-engagement"
import { calculateCreatorEngagementScore, defaultCreatorEngagementScorecardKey, selectCreatorEngagementScorecardTemplate } from "@/lib/creator-engagement-scorecard"
import { EMAIL_TEMPLATES } from "@/lib/email-templates"
import { parseNairaToMinor } from "@/lib/creator-engagement-money"

const validProposal = {
  objective: "Educate Nigerian retailers about MartPoint POS.", industries: [], regions: [], audience: "Retailers", languages: ["en"],
  startsOn: "2026-01-01", endsOn: "2026-03-31",
  deliverables: [{ title: "Product video", type: "VIDEO", originalAssetQuantity: 1, publicationQuantity: 3, platform: ["Instagram", "TikTok"], dueOn: null, feeMinor: 2500000 }],
  kpis: [{ metric: "Qualified leads", target: 10, period: "term", affectsPayment: false }],
  compensation: { model: "PER_DELIVERABLE", fixedAmountMinor: null, paymentSchedule: [], maximumIncentiveMinor: 0, usageRightsFeeMinor: 0, vatBasisPoints: 0, withholdingBasisPoints: 0, reimbursementsAllowed: false },
  contentRights: { organic: true, paidAdvertising: false, platforms: ["Instagram"], territory: "Nigeria", durationMonths: 3, editingAllowed: false, rawFootageAllowed: false, exclusivity: "" }, additionalTerms: "",
}

describe("Creator Engagement proposal integrity", () => {
  it("accepts complete NGN minor-unit proposals and distinguishes original assets from placements", () => {
    expect(proposalSchema.safeParse(validProposal).success).toBe(true)
  })

  it("rejects fractional minor currency units and invalid term dates", () => {
    expect(proposalSchema.safeParse({ ...validProposal, compensation: { ...validProposal.compensation, fixedAmountMinor: 100.5 } }).success).toBe(false)
    expect(proposalSchema.safeParse({ ...validProposal, endsOn: "2025-12-31" }).success).toBe(false)
  })

  it("blocks payment terms without a matching schedule and tax or incentive terms without finance workflows", () => {
    expect(proposalSchema.safeParse({ ...validProposal, compensation: { ...validProposal.compensation, model: "BONUS", maximumIncentiveMinor: 10000 } }).success).toBe(false)
    expect(proposalSchema.safeParse({ ...validProposal, compensation: { ...validProposal.compensation, model: "ACQUISITION_COMMISSION" } }).success).toBe(false)
    expect(proposalSchema.safeParse({ ...validProposal, compensation: { ...validProposal.compensation, vatBasisPoints: 750 } }).success).toBe(false)
    expect(proposalSchema.safeParse({ ...validProposal, compensation: { ...validProposal.compensation, usageRightsFeeMinor: 5000 } }).success).toBe(false)
    expect(proposalSchema.safeParse({ ...validProposal, compensation: { ...validProposal.compensation, model: "FIXED", fixedAmountMinor: 1 } }).success).toBe(false)
  })

  it("hashes equivalent proposals deterministically regardless of object key order", () => {
    expect(proposalHash({ a: 1, b: { x: 2, y: 3 } })).toBe(proposalHash({ b: { y: 3, x: 2 }, a: 1 }))
  })

  it("calculates monthly fixed exposure using whole calendar months without floating point", () => {
    const parsed = proposalSchema.parse({ ...validProposal, deliverables: [{ ...validProposal.deliverables[0], feeMinor: null }], compensation: { ...validProposal.compensation, model: "MONTHLY_FIXED", fixedAmountMinor: 5000000 } })
    expect(proposalMaximumExposureMinor(parsed)).toBe(BigInt(15000000))
  })
})

describe("Creator Engagement monetary input", () => {
  it("parses decimal naira strings exactly into safe integer minor units", () => {
    expect(parseNairaToMinor("0.01")).toBe(1)
    expect(parseNairaToMinor("12.30")).toBe(1230)
    expect(parseNairaToMinor("90071992547409.91")).toBe(Number.MAX_SAFE_INTEGER)
  })

  it("rejects ambiguous precision, signs, separators and unsafe magnitudes", () => {
    for (const input of ["1.005", "1e3", "-1", "1,000", "90071992547409.92", ""]) {
      expect(parseNairaToMinor(input), input).toBeNull()
    }
  })
})

describe("Creator Engagement scorecard calculations", () => {
  const rubric = [{ key: "delivery", weight: 60 }, { key: "quality", weight: 40 }]
  it("classifies weighted scores at the specified thresholds", () => {
    expect(calculateCreatorEngagementScore(rubric, { delivery: 100, quality: 75 })).toEqual({ score: 90, classification: "EXCEPTIONAL" })
    expect(calculateCreatorEngagementScore(rubric, { delivery: 70, quality: 82.5 })).toEqual({ score: 75, classification: "STRONG" })
    expect(calculateCreatorEngagementScore(rubric, { delivery: 50, quality: 75 })).toEqual({ score: 60, classification: "SATISFACTORY" })
    expect(calculateCreatorEngagementScore(rubric, { delivery: 30, quality: 55 })).toEqual({ score: 40, classification: "BELOW_EXPECTATIONS" })
    expect(calculateCreatorEngagementScore(rubric, { delivery: 0, quality: 0 })).toEqual({ score: 0, classification: "UNSATISFACTORY" })
  })

  it("does not turn missing metrics into zero or accept incorrect weights", () => {
    expect(calculateCreatorEngagementScore(rubric, { delivery: 90 })).toBeNull()
    expect(calculateCreatorEngagementScore([{ key: "delivery", weight: 99 }], { delivery: 90 })).toBeNull()
  })
})

describe("Creator Engagement email coverage", () => {
  it("registers the private invitation, delivery, performance, payment and closeout notices", () => {
    const keys = new Set(EMAIL_TEMPLATES.map((template) => template.key))
    for (const key of [
      "creator_engagement_invitation", "creator_engagement_invitation_reminder", "creator_engagement_invitation_expired",
      "creator_engagement_proposal_updated", "creator_engagement_agreement_issued", "creator_engagement_agreement_accepted",
      "creator_engagement_activated", "creator_engagement_deliverable_assigned", "creator_engagement_deliverable_reminder",
      "creator_engagement_deliverable_overdue", "creator_engagement_deliverable_reviewed", "creator_engagement_performance_report",
      "creator_engagement_payment_approved", "creator_engagement_payment_completed", "creator_engagement_rights_expiry",
      "creator_engagement_expiry", "creator_engagement_completed", "creator_engagement_suspended",
      "creator_engagement_resumed", "creator_engagement_terminated",
    ]) expect(keys.has(key), `missing template ${key}`).toBe(true)
    const cep = EMAIL_TEMPLATES.filter((template) => template.key.startsWith("creator_engagement_"))
    expect(new Set(cep.map((template) => template.key)).size).toBe(cep.length)
    expect(cep.every((template) => template.variables.includes("fullName") && template.variables.includes("portalUrl"))).toBe(true)
  })
})

describe("Creator Engagement scorecard template selection", () => {
  const defaults = [
    { id: "hybrid", engagement_type_id: null, template_key: "HYBRID" },
    { id: "ugc", engagement_type_id: null, template_key: "UGC_ONLY" },
  ]
  it("never applies audience-reach hybrid rubrics to UGC-only engagements", () => {
    expect(defaultCreatorEngagementScorecardKey("UGC_PRODUCTION")).toBe("UGC_ONLY")
    expect(selectCreatorEngagementScorecardTemplate(defaults, null, "UGC_PRODUCTION")?.id).toBe("ugc")
  })
  it("prefers an approved rubric tied to the engagement type", () => {
    const templates = [...defaults, { id: "regional", engagement_type_id: "type-regional", template_key: "HYBRID" }]
    expect(selectCreatorEngagementScorecardTemplate(templates, "type-regional", "REGIONAL_AWARENESS")?.id).toBe("regional")
  })
})
