import { requireAdminPage } from "@/lib/admin-auth"
import ScorecardTemplates from "./templates"
export default async function ScorecardTemplatesPage() { await requireAdminPage("creator.settings.manage"); return <ScorecardTemplates /> }
