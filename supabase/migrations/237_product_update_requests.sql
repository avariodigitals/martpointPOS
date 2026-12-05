CREATE TABLE IF NOT EXISTS public.product_update_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  business_name TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at TIMESTAMPTZ,
  reviewed_by UUID REFERENCES public.users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS product_update_requests_review_idx
  ON public.product_update_requests (status, created_at DESC);

ALTER TABLE public.product_update_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.product_update_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.product_update_requests TO service_role;
DROP POLICY IF EXISTS product_update_requests_service_all ON public.product_update_requests;
CREATE POLICY product_update_requests_service_all ON public.product_update_requests
  FOR ALL TO service_role USING (true) WITH CHECK (true);

NOTIFY pgrst, 'reload schema';
