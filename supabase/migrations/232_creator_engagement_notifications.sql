-- Idempotent notification delivery records for the invitation-only CEP.
-- Email remains on MartPoint's configured email provider and creator reply-to.
CREATE TABLE IF NOT EXISTS creator_engagement_notification_events (
  event_key TEXT PRIMARY KEY CHECK (length(event_key) BETWEEN 8 AND 240),
  creator_id UUID NOT NULL REFERENCES creators(id) ON DELETE RESTRICT,
  template_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'CLAIMED' CHECK (status IN ('CLAIMED','SENT','FAILED')),
  attempts INTEGER NOT NULL DEFAULT 1 CHECK (attempts BETWEEN 1 AND 3),
  in_app_sent BOOLEAN NOT NULL DEFAULT false,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);

ALTER TABLE creator_engagement_notification_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON creator_engagement_notification_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON creator_engagement_notification_events TO service_role;

NOTIFY pgrst, 'reload schema';
