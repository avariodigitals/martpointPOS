-- Retain affirmative merchant policy acceptance for each canonical business.
ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS merchant_policies_accepted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS merchant_policies_accepted_by TEXT,
  ADD COLUMN IF NOT EXISTS merchant_terms_version TEXT,
  ADD COLUMN IF NOT EXISTS merchant_acceptable_use_version TEXT;

COMMENT ON COLUMN public.businesses.merchant_policies_accepted_at IS
  'Server-recorded timestamp when the merchant accepted the Terms of Service and Merchant Acceptable Use Policy.';
COMMENT ON COLUMN public.businesses.merchant_policies_accepted_by IS
  'Name of the business contact who submitted the merchant policy acceptance.';
