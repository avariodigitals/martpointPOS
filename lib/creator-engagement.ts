import crypto from "crypto"
import { z } from "zod"
import { stableJsonStringify } from "@/lib/stable-json"

const moneyMinor = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)

export const proposalSchema = z.object({
  objective: z.string().trim().min(10).max(4000),
  industries: z.array(z.string().trim().min(1).max(100)).max(30),
  regions: z.array(z.string().trim().min(1).max(100)).max(30),
  audience: z.string().trim().max(2000),
  languages: z.array(z.string().trim().min(1).max(60)).max(20),
  startsOn: z.string().date(),
  endsOn: z.string().date(),
  deliverables: z.array(z.object({
    title: z.string().trim().min(1).max(180),
    type: z.string().trim().min(1).max(80),
    requiredFormat: z.record(z.string(), z.unknown()).default({}),
    originalAssetQuantity: z.number().int().min(1).max(500),
    publicationQuantity: z.number().int().min(1).max(1000),
    revisionLimit: z.number().int().min(0).max(20).default(1),
    platform: z.array(z.string().trim().max(60)).max(20),
    acceptanceCriteria: z.array(z.string().trim().min(3).max(500)).max(30).default([]),
    dueOn: z.string().date().nullable(),
    feeMinor: moneyMinor.nullable(),
    rights: z.record(z.string(), z.unknown()).default({}),
  })).min(1).max(100),
  kpis: z.array(z.object({
    metric: z.string().trim().min(1).max(120),
    target: z.number().finite().nonnegative().nullable(),
    period: z.string().trim().min(1).max(60),
    affectsPayment: z.boolean(),
  })).max(100),
  compensation: z.object({
    model: z.enum(["FIXED","MONTHLY_FIXED","PER_DELIVERABLE","MILESTONE","BONUS","ACQUISITION_COMMISSION","HYBRID"]),
    fixedAmountMinor: moneyMinor.nullable(),
    paymentSchedule: z.array(z.object({ label: z.string().trim().min(1).max(120), amountMinor: moneyMinor, dueOn: z.string().date().nullable() })).max(100),
    maximumIncentiveMinor: moneyMinor,
    usageRightsFeeMinor: moneyMinor,
    vatBasisPoints: z.number().int().min(0).max(10000),
    withholdingBasisPoints: z.number().int().min(0).max(10000),
    reimbursementsAllowed: z.boolean(),
  }),
  contentRights: z.object({
    organic: z.boolean(), paidAdvertising: z.boolean(), platforms: z.array(z.string().trim().max(60)).max(30),
    territory: z.string().trim().max(150), durationMonths: z.number().int().min(0).max(120),
    editingAllowed: z.boolean(), rawFootageAllowed: z.boolean(), exclusivity: z.string().trim().max(1000),
  }),
  additionalTerms: z.string().trim().max(8000),
}).superRefine((value, ctx) => {
  if (value.endsOn < value.startsOn) ctx.addIssue({ code: "custom", path: ["endsOn"], message: "End date must be on or after the start date." })
  const hasDeliverableFees = value.deliverables.some((deliverable) => deliverable.feeMinor != null)
  const allDeliverablesPriced = value.deliverables.every((deliverable) => deliverable.feeMinor != null && deliverable.feeMinor > 0)
  const hasMilestones = value.compensation.paymentSchedule.length > 0
  const hasFixedAmount = value.compensation.fixedAmountMinor != null && value.compensation.fixedAmountMinor > 0
  const compensationIsConsistent = (() => {
    switch (value.compensation.model) {
      case "FIXED": return hasFixedAmount && !hasMilestones && !hasDeliverableFees
      case "MONTHLY_FIXED": return hasFixedAmount && !hasMilestones && !hasDeliverableFees
      case "PER_DELIVERABLE": return allDeliverablesPriced && !hasMilestones && !hasFixedAmount
      case "MILESTONE": return hasMilestones && !hasDeliverableFees && !hasFixedAmount
      default: return false
    }
  })()
  if (!compensationIsConsistent) {
    ctx.addIssue({ code: "custom", path: ["compensation"], message: "Use one supported payment model with a matching fixed amount, priced deliverables, or payment schedule. Bonus, acquisition commission, hybrid, and ambiguous fee combinations are not enabled." })
  }
  if (value.compensation.maximumIncentiveMinor !== 0 || value.compensation.usageRightsFeeMinor !== 0) {
    ctx.addIssue({ code: "custom", path: ["compensation"], message: "Performance incentives and separately priced usage rights are not enabled until their payment eligibility workflow is configured." })
  }
  if (value.compensation.vatBasisPoints !== 0 || value.compensation.withholdingBasisPoints !== 0) {
    ctx.addIssue({ code: "custom", path: ["compensation"], message: "VAT and withholding treatment must remain zero until Finance configures and validates the applicable tax rules." })
  }
  if (value.compensation.reimbursementsAllowed) {
    ctx.addIssue({ code: "custom", path: ["compensation", "reimbursementsAllowed"], message: "Expense reimbursements are not enabled until their approval and payment workflow is configured." })
  }
})

export type CreatorEngagementProposal = z.infer<typeof proposalSchema>

export function proposalHash(value: unknown): string {
  return crypto.createHash("sha256").update(stableJsonStringify(value)).digest("hex")
}

export function proposalMaximumExposureMinor(value: CreatorEngagementProposal): bigint {
  const delivered = value.deliverables.reduce((sum, deliverable) => sum + BigInt(deliverable.feeMinor || 0), BigInt(0))
  const scheduled = value.compensation.paymentSchedule.reduce((sum, milestone) => sum + BigInt(milestone.amountMinor), BigInt(0))
  const fixed = BigInt(value.compensation.fixedAmountMinor || 0)
  let base = delivered > scheduled ? delivered : scheduled
  if (fixed > base) base = fixed
  if (value.compensation.model === "MONTHLY_FIXED" && fixed > BigInt(0)) {
    const [startYear, startMonth] = value.startsOn.split("-").map(Number)
    const [endYear, endMonth] = value.endsOn.split("-").map(Number)
    const months = (endYear - startYear) * 12 + endMonth - startMonth + 1
    const monthlyTotal = fixed * BigInt(months)
    if (monthlyTotal > base) base = monthlyTotal
  }
  return base + BigInt(value.compensation.maximumIncentiveMinor) + BigInt(value.compensation.usageRightsFeeMinor)
}
