-- Give canonical business records their own meeting history and expose those
-- meetings in the shared Admin calendar.
CREATE TABLE IF NOT EXISTS public.business_meetings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'Business meeting',
  scheduled_at TIMESTAMPTZ NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 30 CHECK (duration_minutes BETWEEN 10 AND 240),
  timezone TEXT NOT NULL DEFAULT 'Africa/Lagos',
  meeting_link TEXT,
  provider TEXT,
  status TEXT NOT NULL DEFAULT 'SCHEDULED'
    CHECK (status IN ('SCHEDULED', 'COMPLETED', 'CANCELLED', 'NO_SHOW')),
  notes TEXT,
  email_sent BOOLEAN NOT NULL DEFAULT FALSE,
  email_sent_at TIMESTAMPTZ,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS business_meetings_business_idx
  ON public.business_meetings (business_id, scheduled_at DESC);
CREATE INDEX IF NOT EXISTS business_meetings_calendar_idx
  ON public.business_meetings (scheduled_at)
  WHERE status <> 'CANCELLED';

ALTER TABLE public.business_meetings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "sr_business_meetings_all" ON public.business_meetings;
CREATE POLICY "sr_business_meetings_all" ON public.business_meetings
  FOR ALL TO service_role USING (true) WITH CHECK (true);

COMMENT ON TABLE public.business_meetings IS
  'Admin-managed meetings linked to canonical customer/business records.';

NOTIFY pgrst, 'reload schema';
