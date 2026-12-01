-- Reconcile the campaign columns used by the current composer. This keeps
-- draft persistence healthy on installs where an earlier marketing migration
-- was skipped or only partly applied.
ALTER TABLE public.marketing_campaigns
  ADD COLUMN IF NOT EXISTS preheader TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS audience_id UUID,
  ADD COLUMN IF NOT EXISTS audience_sources JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS recipients_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS scheduled_for TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS from_address TEXT,
  ADD COLUMN IF NOT EXISTS reply_to TEXT,
  ADD COLUMN IF NOT EXISTS audience_name TEXT;

ALTER TABLE public.marketing_campaigns
  DROP CONSTRAINT IF EXISTS marketing_campaigns_status_check;
ALTER TABLE public.marketing_campaigns
  ADD CONSTRAINT marketing_campaigns_status_check
  CHECK (status IN ('draft','scheduled','sending','sent','partial','failed'));

ALTER TABLE public.marketing_campaigns
  ALTER COLUMN sent_at DROP NOT NULL,
  ALTER COLUMN sent_at DROP DEFAULT;

CREATE INDEX IF NOT EXISTS marketing_campaigns_scheduled_for_idx
  ON public.marketing_campaigns (scheduled_for) WHERE status = 'scheduled';

NOTIFY pgrst, 'reload schema';
