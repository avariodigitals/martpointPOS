import { NextResponse } from "next/server"
import { getSession } from "@/lib/admin-auth"
import { hasFinanceActionForUser } from "@/lib/finance-permissions"
import { auditContextFromSession, recordAudit } from "@/lib/audit"
import { postJournalEntry, resolveCategoryAccount } from "@/lib/finance-ledger"
import { fromKobo } from "@/lib/finance-commercial"
import { notifyCreatorEngagement } from "@/lib/creator-engagement-notifications"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const roles = session.roles?.length ? session.roles : [session.role]
  if (!await hasFinanceActionForUser(session.userId, roles, "finance:payments:confirm")) return NextResponse.json({ error: "Finance reconciliation access is required." }, { status: 403 })
  const { id } = await params
  const { data: evidence } = await supabase.from("creator_engagement_payment_evidence").select("*,creator_engagement_payment_schedules(id,amount_minor,paid_amount_minor,status,engagement_id,creator_engagements(creator_id,creator_engagement_invitations(title)))").eq("id", id).maybeSingle()
  if (!evidence) return NextResponse.json({ error: "Payment evidence not found." }, { status: 404 })
  const schedule = Array.isArray(evidence.creator_engagement_payment_schedules) ? evidence.creator_engagement_payment_schedules[0] : evidence.creator_engagement_payment_schedules
  const notifyPaid = async () => {
    const engagement = schedule && (Array.isArray(schedule.creator_engagements) ? schedule.creator_engagements[0] : schedule.creator_engagements)
    const invitation = engagement && (Array.isArray(engagement.creator_engagement_invitations) ? engagement.creator_engagement_invitations[0] : engagement.creator_engagement_invitations)
    if (engagement?.creator_id) {
      const amount = `₦${(Number(evidence.amount_minor) / 100).toLocaleString("en-NG")}`
      await notifyCreatorEngagement({ eventKey: `cep:payment-evidence:${id}:reconciled`, creatorId: engagement.creator_id, template: "creator_engagement_payment_completed", title: "Creator Engagement payment reconciled", body: `A payment of ${amount} has been recorded and reconciled. Reference ${evidence.payment_reference}.`, variables: { title: invitation?.title || "Creator Engagement", amount, paymentReference: evidence.payment_reference } })
    }
  }
  if (evidence.journal_entry_id) { await notifyPaid(); return NextResponse.json({ success: true, alreadyReconciled: true }) }
  if (!schedule || !evidence.payment_account_id) return NextResponse.json({ error: "Payment account or schedule is missing." }, { status: 409 })
  const [{ data: bankAccount }, expenseAccount] = await Promise.all([
    supabase.from("payment_accounts").select("id,name,gl_account_id,active").eq("id", evidence.payment_account_id).maybeSingle(),
    resolveCategoryAccount("expense", "Creator Engagements"),
  ])
  if (!bankAccount?.active || !bankAccount.gl_account_id || !expenseAccount) return NextResponse.json({ error: "Active bank and Creator Engagement expense accounts are required." }, { status: 409 })
  const { data: claim } = await supabase.from("creator_engagement_payment_evidence").update({ reconciliation_claimed_by: session.userId, reconciliation_claimed_at: new Date().toISOString() }).eq("id", id).is("journal_entry_id", null).is("reconciliation_claimed_at", null).select("id").maybeSingle()
  if (!claim && evidence.reconciliation_claimed_by !== session.userId) return NextResponse.json({ error: "Another finance user is reconciling this payout." }, { status: 409 })
  const { data: existing } = await supabase.from("journal_entries").select("id").eq("source_type", "PAYOUT").eq("source_id", id).eq("status", "POSTED").maybeSingle()
  let journalEntryId = existing?.id
  if (!journalEntryId) {
    try {
      const entry = await postJournalEntry({ source_type: "PAYOUT", source_id: id, created_by: session.userId, memo: `Creator engagement payout ${evidence.payment_reference}`, metadata: { creator_engagement_evidence_id: id }, lines: [
        { gl_account_id: expenseAccount.id, debit: fromKobo(Number(evidence.amount_minor)), description: "Creator engagement payout" },
        { gl_account_id: bankAccount.gl_account_id, credit: fromKobo(Number(evidence.amount_minor)), description: evidence.payment_reference },
      ] })
      journalEntryId = entry.id
    } catch (error) {
      const { data: raced } = await supabase.from("journal_entries").select("id").eq("source_type", "PAYOUT").eq("source_id", id).eq("status", "POSTED").maybeSingle()
      if (raced) journalEntryId = raced.id
      else {
        await supabase.from("creator_engagement_payment_evidence").update({ reconciliation_claimed_by: null, reconciliation_claimed_at: null }).eq("id", id).eq("reconciliation_claimed_by", session.userId)
        return NextResponse.json({ error: error instanceof Error ? error.message : "Could not post payout to the ledger." }, { status: 503 })
      }
    }
  }
  if (!journalEntryId) return NextResponse.json({ error: "Ledger reference could not be resolved." }, { status: 503 })
  const { data: status, error } = await supabase.rpc("complete_creator_engagement_payment_reconciliation", { p_evidence_id: id, p_journal_entry_id: journalEntryId, p_actor_id: session.userId })
  if (error) {
    await supabase.from("creator_engagement_payment_evidence").update({ reconciliation_claimed_by: null, reconciliation_claimed_at: null }).eq("id", id).eq("reconciliation_claimed_by", session.userId).is("journal_entry_id", null)
    return NextResponse.json({ error: "Ledger entry posted, but schedule reconciliation needs retry: " + error.message }, { status: 409 })
  }
  await recordAudit(auditContextFromSession(session, request), { action: "CREATOR_ENGAGEMENT_PAYMENT_RECONCILED", entityType: "creator_engagement_payment_evidence", entityId: id, metadata: { journalEntryId, paymentReference: evidence.payment_reference } })
  await notifyPaid()
  return NextResponse.json({ success: true, journalEntryId, status })
}
