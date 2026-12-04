import { requireAdminPage } from "@/lib/admin-auth"
import EngagementDelivery from "./delivery"

export default async function EngagementDeliveryPage({ params }: { params: Promise<{ engagementId: string }> }) {
  await requireAdminPage("creator.engagement.manage")
  const { engagementId } = await params
  return <EngagementDelivery engagementId={engagementId} />
}
