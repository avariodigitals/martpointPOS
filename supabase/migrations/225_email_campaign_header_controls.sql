-- Let each campaign and reusable design control its generated email header.
ALTER TABLE public.marketing_campaigns
  ADD COLUMN IF NOT EXISTS show_header_brand BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS header_text TEXT NOT NULL DEFAULT '';

ALTER TABLE public.marketing_email_templates
  ADD COLUMN IF NOT EXISTS show_header_brand BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS header_text TEXT NOT NULL DEFAULT '';

NOTIFY pgrst, 'reload schema';
