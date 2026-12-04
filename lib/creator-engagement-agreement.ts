import crypto from "crypto"
import { jsPDF } from "jspdf"
import autoTable from "jspdf-autotable"

type Proposal = {
  objective: string; startsOn: string; endsOn: string
  deliverables: { title: string; type: string; originalAssetQuantity: number; publicationQuantity: number; platform: string[]; acceptanceCriteria?: string[]; dueOn: string | null; feeMinor: number | null }[]
  kpis: { metric: string; target: number | null; period: string; affectsPayment: boolean }[]
  compensation: { model: string; fixedAmountMinor: number | null; paymentSchedule: { label: string; amountMinor: number; dueOn: string | null }[]; maximumIncentiveMinor: number; usageRightsFeeMinor: number; vatBasisPoints: number; withholdingBasisPoints: number; reimbursementsAllowed: boolean }
  contentRights: { organic: boolean; paidAdvertising: boolean; platforms: string[]; territory: string; durationMonths: number; editingAllowed: boolean; rawFootageAllowed: boolean; exclusivity: string }
  additionalTerms: string
}

export interface CreatorAgreementDocumentInput {
  reference: string
  version: number
  proposalRevision?: number
  title: string
  creatorName: string
  creatorLegalName: string
  creatorEmail: string
  martpointLegalEntity: string
  martpointRegistrationNumber: string
  martpointAddress: string
  signatoryName: string
  signatoryTitle: string
  signatoryEmail: string
  proposal: Proposal
  templateContent: { clauses: { key: string; title: string; body: string }[]; schedules: Record<string, string> }
}

const money = (minor: number | null | undefined) => minor == null ? "As agreed in the payment schedule" : `NGN ${(minor / 100).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

function templateValues(input: CreatorAgreementDocumentInput): Record<string, string> {
  return {
    martpoint_legal_entity: input.martpointLegalEntity,
    martpoint_registration_number: input.martpointRegistrationNumber,
    martpoint_address: input.martpointAddress,
    martpoint_signatory_name: input.signatoryName,
    martpoint_signatory_title: input.signatoryTitle,
    martpoint_signatory_email: input.signatoryEmail,
    creator_legal_name: input.creatorLegalName,
    creator_name: input.creatorName,
    creator_email: input.creatorEmail,
    engagement_title: input.title,
    start_date: input.proposal.startsOn,
    end_date: input.proposal.endsOn,
    proposal_revision: String(input.proposalRevision ?? input.version),
    schedule_a: input.proposal.deliverables.map((d) => `${d.title} (${d.originalAssetQuantity} original assets; ${d.publicationQuantity} placements)`).join("; "),
    schedule_b: input.proposal.kpis.map((k) => `${k.metric}: ${k.target ?? "not set"} per ${k.period}`).join("; ") || "No performance KPI is agreed.",
    schedule_c: `${input.proposal.compensation.model}; fixed ${money(input.proposal.compensation.fixedAmountMinor)}; maximum incentive ${money(input.proposal.compensation.maximumIncentiveMinor)}`,
    schedule_d: `${input.proposal.contentRights.organic ? "organic" : "no organic"}; ${input.proposal.contentRights.paidAdvertising ? "paid ads" : "no paid ads"}; ${input.proposal.contentRights.territory}; ${input.proposal.contentRights.durationMonths} months`,
    schedule_e: `Campaign period ${input.proposal.startsOn} to ${input.proposal.endsOn}`,
    schedule_f: "Follow MartPoint brand, disclosure, privacy and approved-claims requirements.",
  }
}

function substituteTemplateTokens(text: string, values: Record<string, string>): string {
  return text.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (token, key: string) => values[key] ?? token)
}

export function renderCreatorEngagementAgreementPdf(input: CreatorAgreementDocumentInput): Buffer {
  const values = templateValues(input)
  const doc = new jsPDF({ unit: "mm", format: "a4" })
  const left = 18; const right = 192; const width = right - left
  let y = 20
  const heading = (text: string, size = 15) => { doc.setFont("helvetica", "bold"); doc.setFontSize(size); doc.text(text, left, y); y += size * 0.55 + 3 }
  const para = (text: string, size = 9.5) => {
    doc.setFont("helvetica", "normal"); doc.setFontSize(size)
    const lines = doc.splitTextToSize(text || "—", width)
    for (const line of lines) {
      if (y > 275) { doc.addPage(); y = 20 }
      doc.text(line, left, y); y += size * 0.48
    }
    y += 3
  }
  const table = (head: string[][], body: string[][]) => {
    autoTable(doc, { startY: y, head, body, margin: { left, right: 18 }, styles: { fontSize: 8, cellPadding: 2.4, overflow: "linebreak" }, headStyles: { fillColor: [0, 87, 255] }, theme: "grid" })
    y = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ? (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8 : y + 20
  }

  doc.setTextColor(0, 87, 255); heading("MARTPOINT CREATOR ENGAGEMENT AGREEMENT", 16); doc.setTextColor(25, 25, 25)
  para(`Agreement reference: ${input.reference} · Version ${input.version}`)
  para(`This Agreement is made between ${input.martpointLegalEntity} (registration number ${input.martpointRegistrationNumber}), of ${input.martpointAddress} (“MartPoint”), and ${input.creatorLegalName} (“Creator”), email ${input.creatorEmail}. The Creator’s professional name is ${input.creatorName}.`)
  para(`Term: ${input.proposal.startsOn} through ${input.proposal.endsOn}. Engagement: ${input.title}. The Creator’s acceptance of this exact document is recorded electronically in the authenticated MartPoint Creator Portal.`)
  heading("Commercial scope", 12)
  para(input.proposal.objective)
  for (const clause of input.templateContent.clauses) { heading(substituteTemplateTokens(clause.title, values), 11); para(substituteTemplateTokens(clause.body, values)) }

  heading(`Schedule A — ${substituteTemplateTokens(input.templateContent.schedules.A || "Scope and deliverables", values)}`, 12)
  table([["Deliverable", "Original assets", "Publication placements", "Platforms", "Due", "Fee"]], input.proposal.deliverables.map((d) => [d.title, String(d.originalAssetQuantity), String(d.publicationQuantity), d.platform.join(", ") || "To agree", d.dueOn || "To agree", money(d.feeMinor)]))
  for (const deliverable of input.proposal.deliverables) if (deliverable.acceptanceCriteria?.length) para(`${deliverable.title} acceptance criteria: ${deliverable.acceptanceCriteria.join("; ")}`)
  para("Original asset quantity and publication placements are tracked separately. Cross-posting one original asset does not increase the original asset count.")
  heading(`Schedule B — ${substituteTemplateTokens(input.templateContent.schedules.B || "Performance indicators", values)}`, 12)
  table([["Metric", "Target", "Period", "Affects payment"]], input.proposal.kpis.map((k) => [k.metric, k.target == null ? "Not set" : String(k.target), k.period, k.affectsPayment ? "Only as expressly agreed" : "No"]))
  if (!input.proposal.kpis.length) para("No reach or conversion KPI is agreed in this schedule. UGC-only work is not scored on audience reach unless a later signed amendment adds it.")
  heading(`Schedule C — ${substituteTemplateTokens(input.templateContent.schedules.C || "Compensation and payment terms", values)}`, 12)
  para(`Payment model: ${input.proposal.compensation.model.replaceAll("_", " ")}. Fixed amount: ${money(input.proposal.compensation.fixedAmountMinor)}. Maximum performance incentive exposure: ${money(input.proposal.compensation.maximumIncentiveMinor)}. Separately priced usage rights: ${money(input.proposal.compensation.usageRightsFeeMinor)}.`)
  para(`VAT treatment: ${input.proposal.compensation.vatBasisPoints / 100}% where applicable. Withholding tax treatment: ${input.proposal.compensation.withholdingBasisPoints / 100}% where applicable. Reimbursements ${input.proposal.compensation.reimbursementsAllowed ? "require prior written approval and evidence" : "are not included"}. Payment is due within seven business days after the accepted milestone and receipt of required invoice or documentation, subject to finance approval and reconciliation.`)
  if (input.proposal.compensation.paymentSchedule.length) table([["Milestone", "Amount", "Due"]], input.proposal.compensation.paymentSchedule.map((m) => [m.label, money(m.amountMinor), m.dueOn || "Upon milestone acceptance"]))
  heading(`Schedule D — ${substituteTemplateTokens(input.templateContent.schedules.D || "Content usage rights", values)}`, 12)
  para(`Organic use: ${input.proposal.contentRights.organic ? "permitted" : "not permitted"}. Paid advertising: ${input.proposal.contentRights.paidAdvertising ? "permitted" : "not permitted"}. Platforms: ${input.proposal.contentRights.platforms.join(", ") || "none specified"}. Territory: ${input.proposal.contentRights.territory || "not specified"}. Licence term: ${input.proposal.contentRights.durationMonths} months. Editing: ${input.proposal.contentRights.editingAllowed ? "permitted" : "not permitted"}. Raw footage: ${input.proposal.contentRights.rawFootageAllowed ? "included" : "not included"}. Exclusivity: ${input.proposal.contentRights.exclusivity || "none"}.`)
  heading(`Schedule E — ${substituteTemplateTokens(input.templateContent.schedules.E || "Campaign calendar and reporting", values)}`, 12)
  para(`Campaign term ${input.proposal.startsOn} to ${input.proposal.endsOn}. Submit work and evidence by the deliverable dates above. Report paid and organic metrics separately and label self-reported, verified and disputed data accurately. Do not describe summed platform reach as deduplicated unique reach.`)
  heading(`Schedule F — ${substituteTemplateTokens(input.templateContent.schedules.F || "Brand and creator compliance", values)}`, 12)
  para("Use approved brand materials and tracking links. Clearly disclose the commercial relationship. Protect customer information and private business data. Do not make unapproved feature, financial, sales or earnings claims. Preserve evidence of publication and comply with the agreed review and revision process.")
  if (input.proposal.additionalTerms) { heading("Additional agreed terms", 12); para(input.proposal.additionalTerms) }

  if (y > 250) { doc.addPage(); y = 20 }
  heading("MartPoint authorised signatory", 12)
  para(`${input.signatoryName}, ${input.signatoryTitle} · ${input.signatoryEmail}`)
  heading("Creator acknowledgement", 12)
  para("By selecting “Accept agreement” in the authenticated Creator Portal, the Creator confirms authority to contract, confirms they reviewed this exact version and document hash, agrees to the complete terms and schedules, and acknowledges the independent commercial relationship and content rights stated above.")
  doc.setFontSize(8); doc.setTextColor(100, 100, 100)
  const pageCount = doc.getNumberOfPages()
  for (let page = 1; page <= pageCount; page++) {
    doc.setPage(page); doc.text(`${input.reference} · Version ${input.version} · Page ${page} of ${pageCount}`, left, 288)
  }
  return Buffer.from(doc.output("arraybuffer"))
}

export function sha256Document(bytes: Buffer): string { return crypto.createHash("sha256").update(bytes).digest("hex") }
