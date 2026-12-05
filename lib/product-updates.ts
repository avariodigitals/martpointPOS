export type ProductUpdateCategory = "feature" | "improvement" | "fix" | "roadmap"

export interface ProductUpdate {
  id: string
  title: string
  description: string
  category: ProductUpdateCategory
  publishedAt: string
  status: "published" | "draft"
  imageUrl: string
  imageAlt: string
  videoUrl: string
  sortOrder: number
}

export interface ProductUpdatesSettings {
  metaTitle: string
  metaDescription: string
  eyebrow: string
  title: string
  description: string
  featuredVideoTitle: string
  featuredVideoUrl: string
  featuredVideoDescription: string
  feedEyebrow: string
  feedTitle: string
  ctaEyebrow: string
  ctaTitle: string
  ctaDescription: string
  ctaLabel: string
}

export interface ProductUpdateRequest {
  id: string
  name: string
  email: string
  businessName: string
  title: string
  description: string
  status: "pending" | "approved" | "rejected"
  createdAt: string
  reviewedAt: string | null
}

export const defaultProductUpdatesSettings: ProductUpdatesSettings = {
  metaTitle: "Product Updates | MartPoint",
  metaDescription: "New features, improvements and fixes from the team building MartPoint.",
  eyebrow: "The latest from MartPoint",
  title: "Your business keeps moving forward.",
  description: "New features, thoughtful improvements and fixes from the team building MartPoint. Here’s what’s changed and how it helps your business.",
  featuredVideoTitle: "See what we shipped",
  featuredVideoUrl: "",
  featuredVideoDescription: "A short walkthrough from the MartPoint team.",
  feedEyebrow: "The release log",
  feedTitle: "Browse updates",
  ctaEyebrow: "Built with your feedback",
  ctaTitle: "Have an idea for MartPoint?",
  ctaDescription: "Tell us what would make your day easier. Your feedback helps shape what we build next.",
  ctaLabel: "Talk to our team",
}

export const defaultProductUpdates: ProductUpdate[] = [
  { id: "ai-ads-nov-2026", title: "AI Ads — Turn Product Knowledge Into Campaigns", description: "Plan Meta campaigns from the products you already manage in MartPoint. AI helps prepare ad copy and creative, while drafts, publishing and results stay alongside your retail operation. Your advertising spend is charged by Meta to your own advertising account.", category: "feature", publishedAt: "2026-11-20", status: "published", imageUrl: "", imageAlt: "", videoUrl: "", sortOrder: 1 },
  { id: "martpoint-pay-nov-2026", title: "MartPoint Pay — Online Invoice Payments", description: "Send customers an invoice with a secure online card-payment option. When an invoice is paid, the payment is verified and the invoice balance updates in MartPoint. Checkout is processed by our integrated payment provider.", category: "feature", publishedAt: "2026-11-10", status: "published", imageUrl: "", imageAlt: "", videoUrl: "", sortOrder: 2 },
  { id: "campaigns-oct-2026", title: "SMS & Email Campaigns", description: "Prepare and send SMS or email campaigns to selected audiences from the same workspace where you manage sales and customer records. Review delivery and engagement activity in one place.", category: "feature", publishedAt: "2026-10-22", status: "published", imageUrl: "", imageAlt: "", videoUrl: "", sortOrder: 3 },
  { id: "followups-oct-2026", title: "Customer Follow-up Automation", description: "Schedule follow-ups for supported customer and sales events, including new leads, meetings, questionnaires, estimates and quotes. Email workflows can also help follow up on unpaid invoices.", category: "feature", publishedAt: "2026-10-08", status: "published", imageUrl: "", imageAlt: "", videoUrl: "", sortOrder: 4 },
  { id: "creators-sep-2026", title: "Digital Creator Support", description: "Sell courses, ebooks, templates and downloads with payments, access control and customer tracking built in.", category: "feature", publishedAt: "2026-09-24", status: "published", imageUrl: "", imageAlt: "", videoUrl: "", sortOrder: 5 },
  { id: "automobile-sep-2026", title: "Automobile & Car Sales", description: "Track vehicles by make, model, year, colour and VIN, alongside test drives, customer deposits and trade-ins.", category: "feature", publishedAt: "2026-09-18", status: "published", imageUrl: "", imageAlt: "", videoUrl: "", sortOrder: 6 },
  { id: "perfume-sep-2026", title: "Tools for Perfume Shops", description: "Bottle-level stock tracking, tester bottle management and low-stock alerts designed for high-value fragrance inventory.", category: "feature", publishedAt: "2026-09-12", status: "published", imageUrl: "", imageAlt: "", videoUrl: "", sortOrder: 7 },
  { id: "food-sep-2026", title: "Frozen Foods & Local Restaurants", description: "Expiry and batch tracking for frozen stock, paired with fast counter-service workflows for restaurants.", category: "feature", publishedAt: "2026-09-05", status: "published", imageUrl: "", imageAlt: "", videoUrl: "", sortOrder: 8 },
  { id: "intelligence-jul-2026", title: "MartPoint Intelligence — General Availability", description: "Daily summaries of sales trends, low stock, expiring products and staff performance across every branch help owners see what needs attention.", category: "feature", publishedAt: "2026-07-15", status: "published", imageUrl: "", imageAlt: "", videoUrl: "", sortOrder: 9 },
  { id: "intelligence-jun-2026", title: "Proactive Business Insights", description: "See sales trends, low stock, expiring products and staff performance in timely summaries across your branches.", category: "feature", publishedAt: "2026-06-24", status: "published", imageUrl: "", imageAlt: "", videoUrl: "", sortOrder: 10 },
  { id: "whatsapp-jun-2026", title: "WhatsApp Ordering", description: "Customers can browse products and place orders directly through WhatsApp. Orders flow into MartPoint automatically.", category: "feature", publishedAt: "2026-06-16", status: "published", imageUrl: "", imageAlt: "", videoUrl: "", sortOrder: 11 },
  { id: "loyalty-jun-2026", title: "Customer Loyalty Program", description: "Reward repeat visits with built-in loyalty points, tiered rewards and birthday discounts across branches.", category: "feature", publishedAt: "2026-06-05", status: "published", imageUrl: "", imageAlt: "", videoUrl: "", sortOrder: 12 },
  { id: "online-store-may-2026", title: "Online Store Integration", description: "Sync inventory between physical locations and your online storefront so stock levels stay current across channels.", category: "feature", publishedAt: "2026-05-22", status: "published", imageUrl: "", imageAlt: "", videoUrl: "", sortOrder: 13 },
  { id: "payplan-may-2026", title: "PayPlan Installment Dashboard", description: "Track customer deposits, outstanding balances and payment schedules for high-value purchases in one dedicated view.", category: "feature", publishedAt: "2026-05-14", status: "published", imageUrl: "", imageAlt: "", videoUrl: "", sortOrder: 14 },
  { id: "qr-may-2026", title: "QR Menu for Restaurants", description: "Let diners scan a QR code, browse the menu and place orders that route directly to the kitchen.", category: "feature", publishedAt: "2026-05-06", status: "published", imageUrl: "", imageAlt: "", videoUrl: "", sortOrder: 15 },
  { id: "attendance-apr-2026", title: "Attendance & Staff Management", description: "Track clock-ins, clock-outs and shifts alongside sales performance across your business.", category: "feature", publishedAt: "2026-04-25", status: "published", imageUrl: "", imageAlt: "", videoUrl: "", sortOrder: 16 },
  { id: "stock-transfer-apr-2026", title: "Multi-Branch Stock Transfer", description: "Move inventory between locations with tracking that updates stock at both the sending and receiving branch.", category: "feature", publishedAt: "2026-04-17", status: "published", imageUrl: "", imageAlt: "", videoUrl: "", sortOrder: 17 },
  { id: "barcode-apr-2026", title: "Faster Barcode Scanning", description: "Scan more barcode formats, check out faster and handle damaged labels with fewer manual overrides.", category: "improvement", publishedAt: "2026-04-08", status: "published", imageUrl: "", imageAlt: "", videoUrl: "", sortOrder: 18 },
  { id: "enterprise-mar-2026", title: "MartPoint Enterprise Launch", description: "Accounting, procurement, HR, CRM and multi-level approvals come together for distributors, wholesalers and growing enterprises.", category: "feature", publishedAt: "2026-03-21", status: "published", imageUrl: "", imageAlt: "", videoUrl: "", sortOrder: 19 },
  { id: "offline-mar-2026", title: "More Reliable Offline Selling", description: "Continue selling and recording stock without internet. Your data syncs automatically when connectivity returns.", category: "improvement", publishedAt: "2026-03-10", status: "published", imageUrl: "", imageAlt: "", videoUrl: "", sortOrder: 20 },
  { id: "dashboard-speed", title: "Faster Branch Dashboards", description: "Branch dashboards now load more quickly, including for businesses tracking hundreds of products across locations.", category: "improvement", publishedAt: "2026-02-20", status: "published", imageUrl: "", imageAlt: "", videoUrl: "", sortOrder: 21 },
  { id: "report-speed", title: "Quicker Report Generation", description: "Daily sales, profit and inventory reports generate faster for high-transaction businesses.", category: "improvement", publishedAt: "2026-02-12", status: "published", imageUrl: "", imageAlt: "", videoUrl: "", sortOrder: 22 },
  { id: "mobile-optimisation", title: "Improved Mobile Experience", description: "Key dashboard views and inventory checks are easier to use on smartphones and tablets.", category: "improvement", publishedAt: "2026-02-05", status: "published", imageUrl: "", imageAlt: "", videoUrl: "", sortOrder: 23 },
  { id: "export-flexibility", title: "More Flexible Exports", description: "Export sales and inventory data to Excel and PDF for accounting and audit workflows.", category: "improvement", publishedAt: "2026-01-28", status: "published", imageUrl: "", imageAlt: "", videoUrl: "", sortOrder: 24 },
  { id: "manager-app-roadmap", title: "Mobile Manager App", description: "Approve purchases, view live sales and monitor branch performance from your phone.", category: "roadmap", publishedAt: "2026-12-05", status: "published", imageUrl: "", imageAlt: "", videoUrl: "", sortOrder: 25 },
  { id: "supplier-portal-roadmap", title: "Supplier Portal", description: "Give suppliers direct access to purchase orders, delivery schedules and payment status.", category: "roadmap", publishedAt: "2026-12-05", status: "published", imageUrl: "", imageAlt: "", videoUrl: "", sortOrder: 26 },
  { id: "api-roadmap", title: "Public API", description: "Connect MartPoint securely to your website, accounting software and third-party tools.", category: "roadmap", publishedAt: "2026-12-05", status: "published", imageUrl: "", imageAlt: "", videoUrl: "", sortOrder: 27 },
  { id: "analytics-roadmap", title: "Advanced Analytics", description: "Explore seasonal trends, customer behaviour and long-term business patterns.", category: "roadmap", publishedAt: "2026-12-05", status: "published", imageUrl: "", imageAlt: "", videoUrl: "", sortOrder: 28 },
  { id: "accounting-roadmap", title: "Accounting Integrations", description: "Reduce manual reconciliation with direct sync to popular accounting packages.", category: "roadmap", publishedAt: "2026-12-05", status: "published", imageUrl: "", imageAlt: "", videoUrl: "", sortOrder: 29 },
]
