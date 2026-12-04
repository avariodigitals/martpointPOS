import { requireAdminPage } from "@/lib/admin-auth"
import EngagementProgrammeSettings from "./settings"

export default async function EngagementProgrammePage() {
  await requireAdminPage("creator.settings.manage")
  return <EngagementProgrammeSettings />
}
