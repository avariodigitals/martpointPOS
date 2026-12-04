import { requireAdminPage } from "@/lib/admin-auth"
import EngagementReports from "./reports"
export default async function EngagementReportsPage() { await requireAdminPage("creator.engagement.report.view"); return <EngagementReports /> }
