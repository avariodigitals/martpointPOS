import { redirect } from "next/navigation"
import { getSession } from "@/lib/admin-auth"
import { hasFinanceActionForUser } from "@/lib/finance-permissions"
import CreatorEngagementPayments from "./payments"

export default async function CreatorEngagementPaymentsPage() {
  const session = await getSession()
  if (!session) redirect("/admin/login")
  const roles = session.roles?.length ? session.roles : [session.role]
  if (!await hasFinanceActionForUser(session.userId, roles, "finance:payments:view")) redirect("/admin")
  return <CreatorEngagementPayments />
}
