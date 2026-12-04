# Creator Engagement Programme: architecture audit and release plan

## Audit scope

Reviewed the Next.js App Router application, Supabase migration history, Creator Network and Creator Challenge routes, creator session guard, admin permission system, partner agreement generation/signing, approval workflow, audit logger, central finance surfaces, and storage/email utilities.

## Existing infrastructure to reuse

- **Creator identity and portal:** `creators` is the canonical creator record. The separate `creator-session` cookie and `authorizeCreator()` guard hydrate and validate the creator on every server request. New portal queries must scope by the hydrated creator UUID, never by a client-supplied creator ID.
- **Creator Network and challenges:** Creator applications, profiles, social analytics, learning, submissions, challenges, rewards and referrals already have separate tables and APIs. CEP must link to `creators.id` and must not repurpose challenge participation or reward records as contracts or payments.
- **Admin access:** `authorizeAdmin()` / `requireAdminPage()` and the `creator.settings.manage` permission are established admin controls. CEP configuration uses that permission; issuing an invitation and approving a payment should receive narrower dedicated permissions before those features ship.
- **Approvals and audit:** `approval_policies` / `approval_requests` provide the approval inbox foundation. `recordAudit()` writes actor and request metadata to `audit_logs` and is used for CEP programme configuration changes.
- **Partner agreements:** `lib/partner-agreement.ts`, `partner_agreement_drafts`, `partner_agreement_signing`, `partner_generated_documents`, signing routes, SHA-256 evidence and the immutable-document triggers provide reusable patterns. The Partner Agreement is partner-specific; CEP agreements need their own approved legal template and execution records. Do not issue creator engagements through partner appointment records.
- **Documents and storage:** Existing generated-document registration and Google Drive/Supabase storage utilities can be reused after CEP privacy and access controls are decided. Draft preview and executed-file access must be private and hash verified.
- **Finance:** The platform has a central finance and payout-request infrastructure. CEP should create approved obligations within that system rather than an independent ledger. The initial release must record payment evidence only and must not initiate bank transfers.
- **Notifications:** Existing email template/send infrastructure and creator notification helpers can carry CEP messages. Configure the required `creators@martpoint.com.ng` reply-to and verified sender before live issuance.

## Current implementation in this branch

The implementation is spread across migrations `229_creator_engagement_programme_foundation.sql`, `230_creator_engagement_lifecycle.sql` and `232_creator_engagement_notifications.sql`, CEP admin APIs/screens, creator portal pages, private file storage, audit calls, central finance ledger posting and a daily lifecycle cron. `231_creator_challenge_vetting_gate.sql` is an unrelated parallel change and is preserved.

Implemented in code:

- Disabled, invitation-only programme configuration; seeded engagement types, internal tiers, template versioning, approval, legal entity checks, and a default approved-template gate for activation.
- Creator eligibility and compliance checks; private, expiring invitations; revisioned proposal negotiation; separate proposal approval and issuance; email uses the Creator Network reply-to.
- Atomic agreement references; generated previews; separate approval and issuance; exact PDF hash verification and immutable digital acceptance evidence; scheduled activation after execution; private signed documents.
- Scoped creator portal, assignment of only contracted deliverable indexes, private submission evidence, reviewer decisions, revision limits, and contract fee allocations on verified acceptance.
- Versioned scorecard templates with separation of draft and approval, weighted scoring and explicit missing metric handling; creator acknowledgement; KPI and self-reported metric APIs with separate verification state.
- Creator tracking links using the existing referral cookie, code and UTM attribution path; existing referral event counts are reported without inferred ROI.
- Finance-gated invoice request review, payout evidence, central double-entry journal reconciliation, a reconciliation uniqueness guard and an atomic schedule reconciliation RPC. No transfer is initiated.
- Shared email-template and in-portal notices for invitation, agreement, assignment, review, performance, payment, rights expiry and engagement lifecycle events; configurable invitation, delivery and term reminder intervals; idempotent event keys with bounded email retries.
- Encrypted tax/payment details with finance-gated and audited reads; content rights records, 30/14/7/0-day in-app notices; renewal and termination records; daily expiry, activation, completion and notice jobs.
- Admin operations screens for invitations, agreements, deliveries, scorecards, payments, scorecard templates and reports; controlled engagement/payment CSV exports.
- Synthetic unit tests for proposal validation, deterministic proposal hashes and scorecard calculations.

The public site has no CEP application or rate page. The existing Creator Network, challenges and Partner Agreement paths are not repurposed. Programme state is seeded as `DRAFT`; live invitations and agreement issuance remain gated.

## Phased implementation status

1. **Foundation:** implemented in code; type/tier starter catalogue and notification/reminder preferences can be edited and public access is denied.
2. **Invitation and agreement:** implemented in code, including separate approval, signature evidence and immutable execution. Legal content and MartPoint entity configuration require business/legal review.
3. **Creator workspace and delivery:** portal, submission, review, rights registry and lifecycle notices implemented. Rights screens and notices are present; selecting eligible rights inside external advertising tools remains out of scope until those tools expose an integration point.
4. **Performance, attribution and finance:** versioned scorecards, KPI/report endpoints, existing referral integration and finance evidence/reconciliation implemented. Proposal validation now blocks unsupported commission, bonus, hybrid, tax, reimbursement and separately priced rights terms, and requires a payment model that maps to a deterministic schedule. Verified paying-customer/revenue eligibility, configurable attribution precedence, integrated platform analytics and tax calculations still need business rules and integrations.
5. **Closeout, reports and regression:** renewal, suspension, resumption, termination APIs, daily lifecycle transitions, engagement completion report, management summary, controlled exports and lifecycle notifications implemented. CEP focused tests and lint pass. The full acceptance suite, database-backed staging checks and full legacy Creator/Partner/Finance regression suite remain outstanding.

## Risks and release gates

- The existing partner agreement PDF and signature content is partner-specific. Reusing its signer/document primitives without a CEP-specific legal schedule would create contract and data-integrity risk.
- CEP routes use Creator Network permission keys, distinct review/approval actions and finance action checks for sensitive payment operations. Admin and Super Admin retain their existing full-access behavior. Review role assignments before enabling staff access.
- Enabling Supabase RLS without policies intentionally denies browser-role access; server access depends on the existing service-role Supabase client. Do not add a public read policy for tiers or rates.
- This repository's existing Creator and Partner workflows must remain regression gates. The migration must be applied manually in order; it has not been deployed to a production database. The repository-wide Vitest run currently fails 198 tests across 39 files (1,005 pass); most failures are outside CEP, and need triage before release. The live-schema migration drift checker was not run to completion because it reads the configured Supabase endpoint and no staging database target was supplied.
- The local production build could not finish: Turbopack was blocked from spawning its CSS worker in the sandbox, and the Webpack retry terminated with `ENOSPC`. A clean build in a properly provisioned CI runner is still required.
- CEP is **not production ready**. The code has not been applied to a staging or production database, sender/domain delivery and CRON configuration are not verified, legal terms are not approved, and database-backed acceptance and regression checks have not passed. Keep the programme `DRAFT`; do not issue live agreements or invitations from this branch.

## Apply and rollback

Apply migrations `228`, `229`, `230`, `231` and `232` in lexical order using the project's reviewed Supabase process. Keep the programme in `DRAFT` until legal, finance, security and acceptance gates are signed off. See `creator-engagement-programme-operations.md` for environment configuration and deployment checks.

Rollback before any CEP configuration or dependent records exist: drop, in dependency order, `creator_engagement_templates`, `creator_engagement_tiers`, `creator_engagement_types`, then `creator_engagement_programmes`. Once CEP records exist, use a forward migration to retire or repair them; do not cascade-delete commercial or execution evidence.
