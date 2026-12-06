ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS merchant_business_activities JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS public.business_verification_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  onboarding_id UUID NOT NULL REFERENCES public.onboarding(id) ON DELETE CASCADE,
  document_key TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes BIGINT NOT NULL CHECK (size_bytes > 0),
  drive_file_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','under_review','verified','rejected')),
  review_note TEXT,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at TIMESTAMPTZ,
  reviewed_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  UNIQUE (onboarding_id, document_key)
);

CREATE INDEX IF NOT EXISTS business_verification_documents_business_idx
  ON public.business_verification_documents (business_id, submitted_at DESC);

ALTER TABLE public.business_verification_documents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.business_verification_documents FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.business_verification_documents TO service_role;
DROP POLICY IF EXISTS business_verification_documents_service_all ON public.business_verification_documents;
CREATE POLICY business_verification_documents_service_all ON public.business_verification_documents
  FOR ALL TO service_role USING (true) WITH CHECK (true);
