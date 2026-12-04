export type UserRole =
  | "Admin"
  | "Super Admin"
  | "Finance"
  | "Digital Marketer"
  | "Sales"
  | "Customer Care"
  | "Tech"
  | "Editor"
  | "HR Manager"
  | "Hiring Manager"
  | "Reviewer"
  | "Deployment Supervisor"
  | "Deployment Manager"
  | "Partner Manager"

export type BusinessUnit =
  | "Sales & Marketing"
  | "Partners"
  | "Customer Engagement"
  | "Admin"
  | "HR"
  | "Digital"
  | "Finance"
  | "Tech & IT"

export interface User {
  id: string
  username: string
  email: string
  name: string
  signatureHtml: string
  avatarPath?: string | null
  phone?: string
  signatureTemplate?: import("./email-signature").SignatureTemplate | null
  passwordHash: string
  role: UserRole
  roles?: UserRole[]
  businessUnit?: BusinessUnit | ""
  status: "ACTIVE" | "DISABLED"
  createdAt: string
}

export interface SessionPayload {
  userId: string
  username: string
  role: UserRole
  roles?: UserRole[]
  businessUnit?: BusinessUnit | ""
  name: string
  /** Issued-at timestamp (ms epoch). Added at login. */
  iat: number
  /** Last-activity timestamp (ms epoch). Sliding on admin activity. */
  lastActive: number
}

/* ───────────────────────────  Permissions  ───────────────────────────
 * Canonical permission map. The UI and backend MUST both use this.
 * Previously the Users UI only listed 4 roles while admin-types listed 6,
 * causing inconsistency. Both now reference ALL_ROLES below.
 */

export const ALL_ROLES: UserRole[] = [
  "Admin",
  "Super Admin",
  "Finance",
  "Digital Marketer",
  "Sales",
  "Customer Care",
  "Tech",
  "Editor",
  "HR Manager",
  "Hiring Manager",
  "Reviewer",
  "Deployment Supervisor",
  "Deployment Manager",
  "Partner Manager",
]

export const BUSINESS_UNITS: BusinessUnit[] = [
  "Sales & Marketing", "Partners", "Customer Engagement", "Admin", "HR", "Digital", "Finance", "Tech & IT",
]

/* Careers module granular permissions. These strings double as the `page`
 * argument to authorize()/authorizeAdmin() — hasPermission() checks them
 * literally against the role's list. */
export const CAREERS_PERMISSIONS = [
  "careers.dashboard.view",
  "careers.vacancies.view",
  "careers.vacancies.create",
  "careers.vacancies.edit",
  "careers.vacancies.publish",
  "careers.vacancies.close",
  "careers.applications.view",
  "careers.applications.review",
  "careers.applications.export",
  "careers.applications.delete",
  "careers.assessments.manage",
  "careers.talent_pool.view",
  "careers.talent_pool.manage",
  "careers.deployments.view",
  "careers.deployments.manage",
  "careers.role_templates.view",
  "careers.role_templates.create",
  "careers.role_templates.edit",
  "careers.role_templates.archive",
  "careers.compensation.view",
  "careers.compensation.manage",
  "careers.commissions.view",
  "careers.commissions.approve",
  "careers.commissions.pay",
  "careers.performance.view",
  "careers.performance.manage",
  "careers.settings.manage",
] as const

/* HR Manager gets the full careers surface except careers settings and
 * commission payout execution — paying out is a Finance/Admin action. */
const CAREERS_HR_PERMISSIONS = CAREERS_PERMISSIONS.filter(
  (p) => p !== "careers.settings.manage" && p !== "careers.commissions.pay"
)

/* Creator Network granular permissions — same pattern as CAREERS_PERMISSIONS:
 * these strings are the `page` argument to authorize()/authorizeAdmin(). */
export const CREATOR_PERMISSIONS = [
  "creator.view",
  "creator.manage",
  "creator.application.review",
  "creator.interview.manage",
  "creator.challenge.manage",
  "creator.submission.review",
  "creator.reward.manage",
  "creator.learning.manage",
  "creator.resource.manage",
  "creator.assessment.manage",
  "creator.report.view",
  "creator.settings.manage",
  "creator.notifications.send",
] as const

export const CREATOR_ENGAGEMENT_PERMISSIONS = [
  "creator.engagement.manage",
  "creator.engagement.review",
  "creator.engagement.approve",
  "creator.engagement.report.view",
] as const

/** Business Growth Programme is restricted to Admin by default. */
export const BUSINESS_GROWTH_PERMISSIONS = [
  "business_growth.manage",
] as const

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  Admin: "Administrative department role; access follows the assigned Admin role permissions",
  "Super Admin": "Full access to all Control Centre features",
  Finance: "Dashboard, finance, partner quotes, tracker, analytics, leads, customers, onboarding",
  "Digital Marketer": "Dashboard, SEO, blog, FAQs, tracker, analytics, leads, customers, onboarding",
  Sales: "Dashboard, leads, calendar, quotations, customers, businesses, onboarding and Azera chats",
  "Customer Care": "Leads, customers, onboarding, support and customer success",
  Tech: "Control Centre, settings, SEO, blog, FAQs, customers",
  Editor: "Blog & FAQs content only",
  "HR Manager": "Full Careers access — vacancies, applicants, talent pool, assessments, deployments",
  "Hiring Manager": "Assigned vacancies and their applicants — review and scoring",
  Reviewer: "Candidate review and scoring only",
  "Deployment Supervisor": "Assigned deployments, attendance and performance",
  "Deployment Manager": "Manage deployment assignments and delivery operations",
  "Partner Manager": "Manage partner applications, appointments and relationships",
}

export const ROLE_PERMISSIONS: Record<UserRole, string[]> = {
  Admin: ["dashboard", "seo", "blog", "faqs", "tracker", "analytics", "settings", "integrations", "users", "leads", "quotations", "customers", "finance", "approvals", "onboarding", "partners", "businesses", "support", "azera", "customer_success", "compliance", "tasks", "marketing", "status", ...CREATOR_ENGAGEMENT_PERMISSIONS],
  "Super Admin": ["dashboard", "seo", "blog", "faqs", "tracker", "analytics", "settings", "integrations", "users", "leads", "quotations", "customers", "finance", "approvals", "onboarding", "partners", "businesses", "support", "azera", "customer_success", "compliance", "tasks", "marketing", "status", ...CREATOR_ENGAGEMENT_PERMISSIONS],
  Finance: ["dashboard", "finance", "finance.invoices.view", "finance.payments.view", "approvals", "partner_quotes", "tracker", "analytics", "leads", "quotations", "customers", "onboarding", "businesses", "compliance"],
  "Digital Marketer": ["dashboard", "seo", "blog", "faqs", "tracker", "analytics", "leads", "quotations", "customers", "onboarding", "businesses", "marketing", ...CREATOR_PERMISSIONS],
  Sales: ["dashboard", "finance.invoices.view", "finance.payments.view", "leads", "quotations", "customers", "onboarding", "businesses", "azera"],
  "Customer Care": ["dashboard", "leads", "quotations", "customers", "onboarding", "businesses", "support", "azera", "customer_success"],
  Tech: ["dashboard", "settings", "integrations", "seo", "blog", "faqs", "customers", "businesses", "support", "azera", "customer_success", "compliance", "tasks", "status"],
  Editor: ["blog", "faqs"],
  "HR Manager": [...CAREERS_HR_PERMISSIONS, "dashboard"],
  "Hiring Manager": [
    "dashboard",
    "careers.dashboard.view",
    "careers.vacancies.view",
    "careers.applications.view",
    "careers.applications.review",
    "careers.talent_pool.view",
  ],
  Reviewer: [
    "dashboard",
    "careers.dashboard.view",
    "careers.applications.view",
    "careers.applications.review",
  ],
  "Deployment Supervisor": [
    "dashboard",
    "careers.dashboard.view",
    "careers.deployments.view",
    "careers.deployments.manage",
  ],
  "Deployment Manager": ["dashboard", "careers.dashboard.view", "careers.deployments.view", "careers.deployments.manage"],
  "Partner Manager": ["dashboard", "partners", "leads", "customers", "onboarding", "businesses", "compliance"],
}

// Finance also sees deployment compensation summaries and owns commission
// payout. Sensitive compensation is limited to Admin, HR and Finance.
ROLE_PERMISSIONS.Finance = [
  ...ROLE_PERMISSIONS.Finance,
  "careers.deployments.view",
  "careers.compensation.view",
  "careers.commissions.view",
  "careers.commissions.approve",
  "careers.commissions.pay",
  "careers.performance.view",
]

export function hasPermission(role: UserRole | UserRole[], page: string): boolean {
  // Mailbox visibility is granted per inbox membership in the API. The page
  // itself is available to every active staff role so department membership
  // stays configurable instead of being tied to role names here.
  if (page === "mailbox") return true
  // Admin has full access — mirrors the bypass in authorize(). The literal
  // ROLE_PERMISSIONS.Admin list doesn't enumerate granular permissions like
  // the careers.* set, so without this an Admin would lose menu items and
  // fail PermissionGuard/API checks that call hasPermission directly.
  const roles = Array.isArray(role) ? role : [role]
  if (roles.includes("Admin") || roles.includes("Super Admin")) return true
  return roles.some((item) => ROLE_PERMISSIONS[item]?.includes(page) ?? false)
}

/* ───────────────────────────  Authorization  ───────────────────────────
 * Server-side authorization helper. This is the security boundary.
 * PermissionGuard (client) may remain for UX only and MUST NOT be relied on
 * for security. All new APIs enforce authorization server-side via this.
 *
 * Granular action/resource permissions are prepared here for future RBAC but
 * currently resolve to page-level permissions.
 */

export type AdminAction =
  | "view"
  | "create"
  | "update"
  | "delete"
  | "manage"
  | "approve"
  | "reject"
  | "activate"
  | "suspend"

export interface AuthorizeResult {
  authorized: boolean
  session: SessionPayload | null
}

export function authorize(
  session: SessionPayload | null,
  page: string,
  action?: AdminAction
): boolean {
  if (!session) return false
  // Admin role bypasses granular checks for now.
  const roles = session.roles?.length ? session.roles : [session.role]
  if (roles.includes("Admin") || roles.includes("Super Admin")) return true

  // Business records: Sales can create/update records for sales handoff, but
  // only Finance/Admin can delete records or manage sensitive sub-resources
  // such as business users, branches and entitlements.
  if (page === "businesses" && action) {
    if (action === "view") return hasPermission(roles, "businesses")
    if (roles.includes("Sales")) return action === "create" || action === "update"
    return roles.includes("Finance")
  }

  return hasPermission(roles, page)
}
