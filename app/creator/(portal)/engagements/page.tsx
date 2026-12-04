import { requireCreatorSession } from "@/lib/creator-auth"
import CreatorEngagements from "./portal"

export default async function CreatorEngagementsPage() {
  await requireCreatorSession()
  return <CreatorEngagements />
}
