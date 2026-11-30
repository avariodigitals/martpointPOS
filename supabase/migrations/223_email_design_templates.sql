-- Reusable email layouts for campaign design.
CREATE TABLE IF NOT EXISTS public.marketing_email_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'custom',
  subject TEXT NOT NULL DEFAULT '',
  preheader TEXT NOT NULL DEFAULT '',
  html TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.marketing_email_templates ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "sr_marketing_email_templates_all" ON public.marketing_email_templates;
CREATE POLICY "sr_marketing_email_templates_all" ON public.marketing_email_templates
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE INDEX IF NOT EXISTS marketing_email_templates_updated_idx
  ON public.marketing_email_templates (updated_at DESC);

NOTIFY pgrst, 'reload schema';
