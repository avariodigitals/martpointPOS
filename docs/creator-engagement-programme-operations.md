# Creator Engagement Programme operations

## Current release state

The feature is behind the programme's database status. The seeded status is `DRAFT`; keep it there for development and synthetic review. No production migration has been applied and no live invitations or agreements have been sent.

## Database rollout

1. Back up the target database and review the SQL diffs.
2. Apply migrations `228_creator_guides_and_readiness_assessment.sql`, `229_creator_engagement_programme_foundation.sql`, `230_creator_engagement_lifecycle.sql`, `231_creator_challenge_vetting_gate.sql`, and `232_creator_engagement_notifications.sql` in ascending order, using the existing migration runner/process.
3. Confirm the private storage bucket is not public and that CEP tables have RLS enabled with no browser-role policies.
4. Confirm the central chart of accounts has at least one active `payment_accounts` row mapped to an active GL account before reconciliation is exercised.
5. Keep programme status `DRAFT`. Do not use production creator records for acceptance tests.

Migration `230` adds profile fields and private CEP tables, lifecycle RPCs, an immutable agreement/scorecard guard, and a private file bucket. Its rollback after data exists must be a reviewed forward repair; do not delete executed agreements, acceptances, payment or audit evidence.

## Application configuration

- Set `CREATOR_ENGAGEMENT_PII_KEY` to a unique 32-byte AES key encoded as 64 hexadecimal characters. Generate and store it in the deployment secret manager (for example `openssl rand -hex 32`). Never commit the key. Changing it without a planned re-encryption migration makes existing encrypted creator data unreadable.
- Configure the verified MartPoint email sender and `creators@martpoint.com.ng` reply-to in the existing email settings.
- Configure complete MartPoint legal entity and authorised signatory details before agreement preview generation.
- Configure `NEXT_PUBLIC_APP_URL` (or `APP_URL`) to the canonical HTTPS application origin for campaign links.
- Set `CRON_SECRET`. The `/api/cron/creator-engagement-lifecycle` job is scheduled daily at 23:45 UTC in `vercel.json` and requires the deployed production migration. If using another host, configure the same authenticated schedule there and disable the Vercel schedule to avoid duplicate invocations.
- Grant creator engagement manage, review and approval permissions deliberately. Finance payment viewing, recording and confirmation use the existing finance action permissions. Review audit logs for private profile access and all approval/reconciliation actions.

## Enablement gates

Before changing the programme to `ACTIVE`, complete all of the following:

- Legal review and approval of the standard agreement, schedules and signature process.
- Finance review of payment milestones, VAT/withholding handling, payment accounts, ledger categories, invoice requirements and partial payment rules.
- Security review of creator isolation, private document access, PII key retention, upload validation and role assignments.
- Configure an approved agreement template and an approved applicable scorecard template.
- Run the acceptance and regression suites against a disposable database with synthetic creators and payment data.
- Confirm the daily cron job, sender domain, email reply-to, storage policies and central ledger reconciliation in staging.

## Checks available in this branch

Run the focused checks:

```sh
npx eslint 'app/api/admin/creators/engagements/**/*.ts' 'app/api/creator/engagements/**/*.ts' 'app/api/cron/creator-engagement-lifecycle/route.ts' 'app/admin/(protected)/creators/engagements/**/*.tsx' 'app/creator/(portal)/engagements/**/*.tsx' 'lib/creator-engagement*.ts' '__tests__/creator-engagement.test.ts'
npx vitest run --config vitest.config.ts __tests__/creator-engagement.test.ts
npx tsc --noEmit --pretty false
```

The repository currently has pre-existing unrelated TypeScript test errors. This focused feature test covers proposal validation and hashing plus scorecard calculation; it does not replace end-to-end Supabase, email, storage, ledger or regression tests.

## Rollback

Before any real records exist, disabling the programme in its admin configuration stops new invitations. For emergency containment, pause the lifecycle cron and set programme status to `PAUSED`. Preserve signed agreements, payment evidence, ledger entries, creator submissions and audit logs. Roll back code only after the database is left in a compatible state; prefer a forward fix over dropping CEP tables.
