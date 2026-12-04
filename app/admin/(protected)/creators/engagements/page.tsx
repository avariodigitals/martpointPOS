import { requireAdminPage } from "@/lib/admin-auth"
import EngagementInvitations from "./invitations"

export default async function EngagementInvitationsPage() {
  await requireAdminPage("creator.engagement.manage")
  return <EngagementInvitations />
}
