-- Separate bank resolution and tax identity evidence from final payout readiness.
ALTER TABLE public.partner_payout_profiles
  ADD COLUMN IF NOT EXISTS bank_code TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS bank_verification_status TEXT NOT NULL DEFAULT 'PENDING',
  ADD COLUMN IF NOT EXISTS tax_verification_status TEXT NOT NULL DEFAULT 'PENDING',
  ADD COLUMN IF NOT EXISTS verification_evidence JSONB NOT NULL DEFAULT '{}'::jsonb;
-- Preserve existing Finance approvals. No historical account is auto-approved.
UPDATE public.partner_payout_profiles
SET bank_verification_status = 'MANUALLY_VERIFIED',
    tax_verification_status = CASE WHEN tax_details_verified THEN 'MANUALLY_VERIFIED' ELSE 'PENDING' END
WHERE verification_status = 'VERIFIED' AND bank_verification_status = 'PENDING';
NOTIFY pgrst, 'reload schema';
